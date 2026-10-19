/* =====================================================================
   SubSub · สถานะ/การกระทำของสมาชิก · members.service.ts
   ตรรกะพอร์ตจาก frontend api/local.ts (สัญญา endpoint = api/http.ts)
   ===================================================================== */
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { User as PrismaUser } from '@prisma/client';
import { BillingService } from '../billing/billing.service';
import { StoreService } from '../data/store.service';
import * as msg from '../notifications/messages';
import { NotificationsService } from '../notifications/notifications.service';
import {
  RENEW_CLOSE_BEFORE_DAYS,
  isYearly,
  leaveCancellable,
  memberBillStatus,
  nextCycleStart,
  planLeave,
  renewNeeded,
  shareAt,
} from '../common/billing/billing.engine';
import { addDays, nowStamp, todayTH } from '../common/billing/date.util';
import type { CancelLeaveResult, ISODate, MyMembershipView } from '../common/billing/types';

@Injectable()
export class MembersService {
  constructor(
    private readonly store: StoreService,
    private readonly billing: BillingService,
    private readonly notifications: NotificationsService,
  ) {}

  /** GET /groups/:id/me — ข้อมูลทั้งหมดของหน้า "กลุ่มที่ฉันเข้าร่วม" ในคำขอเดียว */
  async myMembership(uid: string, groupId: string): Promise<MyMembershipView> {
    await this.billing.ensureFresh();
    const today = todayTH();
    const rows = (await this.store.membersOfGroup(groupId)).filter((x) => x.user_id === uid);
    const cur = rows.find((r) => !r.left_date) ?? null;
    const g = await this.store.group(groupId);
    const payments = await this.store.payments(groupId, uid);

    let ended: MyMembershipView['ended'] = null;
    if (!cur) {
      const last = rows
        .filter((r) => r.left_date)
        .sort((a, b) => ((a.left_date ?? '') < (b.left_date ?? '') ? 1 : -1))[0];
      if (last?.left_date) {
        ended = {
          reason: last._removed_reason ?? 'left',
          date: last.left_date,
          depositForfeited: last.deposit_status === 'FORFEITED',
        };
      }
    }
    const latest = payments[0];
    // [Y1] รายปี: ยืนยันต่ออายุ
    const rn = cur && g ? renewNeeded(g, cur, today) : null;
    const yearly = !!g && isYearly(g._billing_cycle);
    const nextRenewal = cur && g && yearly ? nextCycleStart(g, today) : null;
    return {
      group: cur && g ? await this.store.groupDetail(g, today) : null,
      bill: cur && g ? memberBillStatus(g, cur, payments, today) : null,
      ended,
      reminder: cur?._reminded_at ?? null,
      latestSlip: latest && latest.slip_url ? latest.slip_url : null,
      canCancelLeave: !!cur && !!g && leaveCancellable(g, cur, today),
      renew: rn && rn.phase === 'open' && g ? { renewal: rn.renewal, close: rn.close, amount: shareAt(g, rn.renewal) } : null,
      renewConfirmed: nextRenewal && cur?._renew_confirmed === nextRenewal ? nextRenewal : null,
      autoLeft:
        yearly && !!cur?.leaving && !!cur._leave_at && !!cur._leave_effective &&
        cur._leave_at > addDays(cur._leave_effective, -RENEW_CLOSE_BEFORE_DAYS),
    };
  }

  /** DELETE /groups/:id/join — ยกเลิกคำขอเข้ากลุ่ม (ยังไม่อนุมัติ) → ปล่อยที่นั่ง */
  async cancelJoin(me: PrismaUser, groupId: string): Promise<boolean> {
    const mine = await this.store.currentMember(groupId, me.id);
    if (!mine || mine.status !== 'Pending') return false;
    this.store.release(mine, todayTH(), 'cancelled');
    await this.store.saveMember(mine);
    // D) แจ้งโฮสต์ว่าคำขอถูกยกเลิก
    const g = await this.store.group(groupId);
    if (g) {
      await this.notifications.notify({
        userId: g.user_id,
        groupId,
        type: 'JOIN_CANCELLED',
        text: msg.joinCancelled({ name: me.displayName, group: g.service_name, gid: groupId }),
      });
    }
    return true;
  }

  /** POST /groups/:id/leave — แจ้งประสงค์ออก */
  async requestLeave(
    me: PrismaUser,
    groupId: string,
  ): Promise<{ waived: ISODate | null; effective: ISODate } | null> {
    const g = await this.store.group(groupId);
    const m = await this.store.currentMember(groupId, me.id);
    if (!g || !m || m.role === 'Host' || m.status !== 'Active' || m.leaving) return null;
    const today = todayTH();
    const plan = planLeave(g, m, await this.store.payments(groupId, me.id), today);
    m.leaving = true;
    m._leave_at = today;
    m._leave_effective = plan.effective;
    if (plan.waived) {
      m._waived_cycles = [...(m._waived_cycles ?? []).filter((c) => c !== plan.waived), plan.waived];
    }
    await this.store.saveMember(m);
    await this.notifications.notify({
      userId: g.user_id,
      groupId,
      type: 'LEAVE_REQUEST',
      text: msg.leaveRequest({
        name: me.displayName,
        group: g.service_name,
        effective: plan.effective,
        waived: plan.waived,
        gid: groupId,
      }),
    });
    return plan;
  }

  /** POST /groups/:id/renew — [Y1] รายปี: ยืนยันอยู่ต่อรอบต่ออายุถัดไป (เฉพาะในช่วงยืนยัน) */
  async confirmRenew(me: PrismaUser, groupId: string): Promise<boolean> {
    const g = await this.store.group(groupId);
    const m = await this.store.currentMember(groupId, me.id);
    if (!g || !m) return false;
    const rn = renewNeeded(g, m, todayTH());
    if (!rn || rn.phase !== 'open') return false;
    m._renew_confirmed = rn.renewal;
    await this.store.saveMember(m);
    return true;
  }

  /** DELETE /groups/:id/leave — ยกเลิกการแจ้งออก ภายใน 7 วันนับจากวันแจ้ง */
  async cancelLeave(me: PrismaUser, groupId: string): Promise<CancelLeaveResult> {
    const m = await this.store.currentMember(groupId, me.id);
    if (!m || !m.leaving) return 'not_leaving';
    const g0 = await this.store.group(groupId);
    if (!g0 || !leaveCancellable(g0, m, todayTH())) return 'expired';
    const waived = (m._waived_cycles ?? []).slice(-1)[0];
    m.leaving = false;
    delete m._leave_effective;
    delete m._leave_at;
    if (waived) m._waived_cycles = (m._waived_cycles ?? []).filter((c) => c !== waived);
    if (m.deposit_status === 'USED') m.deposit_status = 'HELD';
    await this.store.saveMember(m);
    const g = await this.store.group(groupId);
    if (g) {
      await this.notifications.notify({
        userId: g.user_id,
        groupId,
        type: 'LEAVE_CANCELLED',
        text: msg.leaveCancelled({ name: me.displayName, group: g.service_name, gid: groupId }),
      });
    }
    return 'ok';
  }

  /** POST /groups/:gid/members/:uid/remind — [B5] โฮสต์แจ้งเตือนให้รีบจ่าย (LINE push) */
  async remind(me: PrismaUser, groupId: string, userId: string): Promise<boolean> {
    const g = await this.store.group(groupId);
    if (!g) throw new NotFoundException();
    if (g.user_id !== me.id) throw new ForbiddenException();
    const m = await this.store.currentMember(groupId, userId);
    if (!m || m.role !== 'Member') throw new NotFoundException();
    m._reminded_at = nowStamp();
    await this.store.saveMember(m);
    const bill = memberBillStatus(g, m, await this.store.payments(groupId, userId), todayTH());
    await this.notifications.notify({
      userId,
      groupId,
      type: 'HOST_REMIND',
      text: msg.hostRemind({
        group: g.service_name,
        amount: bill.amount,
        due: bill.dueDate,
        gid: groupId,
      }),
    });
    return true;
  }
}
