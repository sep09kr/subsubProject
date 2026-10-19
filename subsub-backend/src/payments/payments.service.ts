/* =====================================================================
   SubSub · สลิป: ส่ง / ยกเลิก / อนุมัติ / ปฏิเสธ · payments.service.ts
   ตรรกะพอร์ตจาก frontend api/local.ts (internal.* + submitMemberSlip/cancelSlip)
   ===================================================================== */
import { Injectable } from '@nestjs/common';
import type { User as PrismaUser } from '@prisma/client';
import { BillingService } from '../billing/billing.service';
import { StoreService } from '../data/store.service';
import { SlipStorageService, type UploadedSlip } from '../data/slip-storage.service';
import * as msg from '../notifications/messages';
import { NotificationsService } from '../notifications/notifications.service';
import { memberBillStatus, memberQuote } from '../common/billing/billing.engine';
import { nowStamp, todayTH } from '../common/billing/date.util';
import type { ApproveResult, RejectResult, SubmitSlipResult } from '../common/billing/types';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly store: StoreService,
    private readonly billing: BillingService,
    private readonly slips: SlipStorageService,
    private readonly notifications: NotificationsService,
  ) {}

  /** POST /groups/:id/slips — ส่งสลิป (แรกเข้าที่ถูกปฏิเสธ หรือรอบบิล) — ยอดคำนวณที่ server เท่านั้น */
  async submit(me: PrismaUser, groupId: string, file: UploadedSlip | undefined): Promise<SubmitSlipResult> {
    await this.billing.ensureFresh();
    if (!file || file.size === 0) return 'noslip';
    const g = await this.store.group(groupId);
    const m = await this.store.currentMember(groupId, me.id);
    if (!g || !m) return 'not_allowed';
    const today = todayTH();
    const bill = memberBillStatus(g, m, await this.store.payments(groupId, me.id), today);
    if (!bill.canUpload) return 'not_allowed';
    const slipUrl = await this.slips.save(file);
    if (!slipUrl) return 'noslip';
    await this.store.createPayment(g, {
      group_id: groupId,
      user_id: me.id,
      amount: bill.amount.toFixed(2),
      slip_url: slipUrl,
      status: 'Waiting',
      _kind: bill.phase === 'pending' ? 'join' : 'cycle',
      _cycle:
        bill.phase === 'pending' ? (bill.payment?._cycle ?? today) : (bill.target ?? undefined),
    });
    await this.notifications.notify({
      userId: g.user_id,
      groupId,
      type: 'SLIP_SUBMITTED',
      text: msg.slipSubmitted({
        name: me.displayName,
        group: g.service_name,
        amount: bill.amount,
        gid: groupId,
      }),
    });
    return 'ok';
  }

  /** DELETE /groups/:id/slips/waiting — ยกเลิกสลิปที่ยังรอตรวจ (เพื่อเปลี่ยนรูป) */
  async cancelWaiting(uid: string, groupId: string): Promise<boolean> {
    const latest = (await this.store.payments(groupId, uid))[0];
    if (!latest || latest.status !== 'Waiting') return false;
    await this.store.deletePayment(latest.payment_id);
    return true;
  }

  /** POST /slips/:id/verify — โฮสต์อนุมัติ (แรกเข้า = รับเข้ากลุ่ม + วางเงินประกัน) */
  async approve(me: PrismaUser, paymentId: string): Promise<ApproveResult> {
    const p = await this.store.payment(paymentId);
    if (!p) return 'notfound';
    const g = await this.store.group(p.group_id, false);
    if (!g || g.user_id !== me.id) return 'forbidden';
    if (p.status !== 'Waiting') return 'not_waiting';
    const members = await this.store.membersOfGroup(p.group_id);
    const m = members.find((x) => x.user_id === p.user_id && !x.left_date);
    if (!m) return 'notfound';
    const joined = m.status === 'Pending';
    let full = false;
    if (joined) {
      const active = members.filter((x) => !x.left_date && x.status === 'Active').length;
      if (active >= g.max_slots) return 'full';
      full = active + 1 >= g.max_slots;
      m.status = 'Active';
      m.approved_at = nowStamp(); // [C2] เส้นตายรอบที่ค้างนับจากวันนี้ถ้าอนุมัติช้า
      const dep = memberQuote(g, m.joined_date).deposit;
      m.deposit_amount = dep > 0 ? dep.toFixed(2) : null;
      m.deposit_status = dep > 0 ? 'HELD' : null;
      await this.store.saveMember(m);
    }
    await this.store.reviewPayment(paymentId, 'Verified');
    await this.notifications.notify({
      userId: p.user_id,
      groupId: g.group_id,
      type: joined ? 'JOIN_APPROVED' : 'SLIP_VERIFIED',
      text: joined
        ? msg.joinApproved({ group: g.service_name, gid: g.group_id })
        : msg.slipVerified({ group: g.service_name }),
    });
    // G) อนุมัติคนสุดท้ายแล้วกลุ่มเต็ม → แจ้งโฮสต์
    if (full) {
      await this.notifications.notify({
        userId: g.user_id,
        groupId: g.group_id,
        type: 'GROUP_FULL',
        text: msg.groupFull({ group: g.service_name, slots: g.max_slots, gid: g.group_id }),
      });
    }
    return 'ok';
  }

  /** POST /slips/:id/reject — โฮสต์ปฏิเสธ (สมาชิกส่งใหม่ได้) */
  async reject(me: PrismaUser, paymentId: string, reason: string): Promise<RejectResult> {
    const p = await this.store.payment(paymentId);
    if (!p) return 'notfound';
    const g = await this.store.group(p.group_id, false);
    if (!g || g.user_id !== me.id) return 'forbidden';
    if (p.status !== 'Waiting') return 'not_waiting';
    await this.store.reviewPayment(paymentId, 'Rejected', reason);
    await this.notifications.notify({
      userId: p.user_id,
      groupId: g.group_id,
      type: p._kind === 'join' ? 'JOIN_REJECTED' : 'SLIP_REJECTED',
      text: msg.slipRejected({ group: g.service_name, reason, gid: g.group_id }),
    });
    return 'ok';
  }
}
