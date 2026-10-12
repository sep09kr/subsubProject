/* =====================================================================
   SubSub · งานรายวัน + Dashboard · billing/billing.service.ts
   ---------------------------------------------------------------------
   runDailyJobs() = พอร์ตตรงตัวจาก frontend api/local.ts (runDailyJobs)
     0) หมุนรหัสเชิญทุกต้นรอบบิล                                    [#12]
     1) แจ้งออก + ถึงวันออกจริง → นำออก                            [B9.2]
     2) ค้างชำระครบ 10 วัน (ไม่มีสลิปรอตรวจ) → นำออก + ยึดเงินประกัน [B2]
     3) ถึงรอบที่ใช้เงินประกันแทน → deposit_status = USED
   + ส่งแจ้งเตือน LINE ล่วงหน้า 3 วัน / วันครบกำหนด (กันส่งซ้ำด้วย ref_date)
   ทำซ้ำได้ (idempotent) — ไม่ต้องใช้ cron ภายนอก:
     • ตั้งเวลาในแอปทุก 1 ชม. (onModuleInit)
     • และเรียก ensureFresh() ก่อนอ่านข้อมูลเหมือน local.ts (จำกัดไม่เกิน 1 ครั้ง/5 นาที)
   ===================================================================== */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service';
import { StoreService } from '../data/store.service';
import {
  bucketByMonth,
  currentCycleStart,
  cycleMonths,
  genInviteCode,
  memberBillStatus,
  memberCharges,
  sharesAt,
  subscriptionCharges,
  type Charge,
} from '../common/billing/billing.engine';
import { monthEndOf, monthIndex, monthStartOf, parts, todayTH } from '../common/billing/date.util';
import { fromSatang, toSatang } from '../common/billing/money';
import type { Category, DashboardData, Group, ISODate } from '../common/billing/types';

const CATEGORY_ORDER: Category[] = ['Entertainment', 'Music', 'Productivity', 'Other'];
const CATEGORY_LABEL: Record<Category, string> = {
  Entertainment: 'บันเทิง',
  Music: 'เพลง',
  Productivity: 'ทำงาน',
  Other: 'อื่น ๆ',
};
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const FRESH_MS = 5 * 60_000;
const TIMER_MS = 60 * 60_000;

@Injectable()
export class BillingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingService.name);
  private running: Promise<void> | null = null;
  private lastRun = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly store: StoreService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.runNow().catch(() => undefined), TIMER_MS);
    this.timer.unref();
    void this.runNow().catch(() => undefined);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** เรียกก่อนอ่านข้อมูล — รันงานรายวันถ้ายังไม่ได้รันใน 5 นาทีที่ผ่านมา */
  async ensureFresh(): Promise<void> {
    if (Date.now() - this.lastRun < FRESH_MS) return;
    await this.runNow();
  }

  /** รันทันที (กันรันซ้อนกันด้วย lock เดียว) */
  async runNow(): Promise<void> {
    if (!this.running) {
      this.running = (async () => {
        try {
          await this.runDailyJobs();
          await this.sendDueReminders();
          this.lastRun = Date.now();
        } catch (e) {
          this.logger.error(`daily jobs failed: ${(e as Error).message}`);
          throw e;
        } finally {
          this.running = null;
        }
      })();
    }
    return this.running;
  }

  private async runDailyJobs(): Promise<void> {
    const today = todayTH();
    const groups = await this.store.openGroups();

    // 0) หมุนรหัสเชิญทุกต้นรอบบิล
    for (const g of groups) {
      const cs = currentCycleStart(g, today);
      if (cs && g._invite_cycle !== cs) {
        g.invite_code = await this.uniqueCode();
        g._invite_cycle = cs;
        await this.store.setInvite(g.group_id, g.invite_code, cs);
      }
    }

    const byId = new Map(groups.map((g) => [g.group_id, g]));
    for (const m of await this.store.activeMembersAll()) {
      if (m.left_date || m.role === 'Host' || m.status !== 'Active') continue;
      const g = byId.get(m.group_id);
      if (!g) continue;
      let changed = false;

      if (m.deposit_status === 'HELD' && m._waived_cycles?.some((c) => c <= today)) {
        m.deposit_status = 'USED';
        changed = true;
      }
      if (m.leaving && m._leave_effective && m._leave_effective <= today) {
        this.store.release(m, m._leave_effective, 'left');
        await this.store.saveMember(m);
        continue;
      }
      const bill = memberBillStatus(g, m, await this.store.payments(g.group_id, m.user_id), today);
      if ((bill.phase === 'due' || bill.phase === 'overdue') && bill.kickDate && bill.kickDate <= today) {
        this.store.release(m, bill.kickDate, 'overdue');
        if (m.deposit_status === 'HELD') m.deposit_status = 'FORFEITED';
        changed = true;
      }
      if (changed) await this.store.saveMember(m);
    }
  }

  /** แจ้งเตือนล่วงหน้า 3 วัน / วันครบกำหนด ให้สมาชิกที่ยังไม่จ่าย */
  private async sendDueReminders(): Promise<void> {
    const today = todayTH();
    const groups = new Map((await this.store.openGroups()).map((g) => [g.group_id, g]));
    for (const m of await this.store.activeMembersAll()) {
      if (m.role !== 'Member' || m.status !== 'Active') continue;
      const g = groups.get(m.group_id);
      if (!g) continue;
      const bill = memberBillStatus(g, m, await this.store.payments(g.group_id, m.user_id), today);
      if (bill.slip === 'Waiting') continue;
      const ref = bill.dueDate ?? bill.target;
      if (bill.phase === 'window' && bill.daysUntilDue === 3) {
        await this.notifications.notify({
          userId: m.user_id,
          groupId: g.group_id,
          type: 'BILL_DUE_3D',
          text: `อีก 3 วันครบกำหนดชำระกลุ่ม "${g.service_name}"`,
          refDate: ref,
        });
      } else if (bill.phase === 'due' && bill.daysLate === 0) {
        await this.notifications.notify({
          userId: m.user_id,
          groupId: g.group_id,
          type: 'BILL_DUE_TODAY',
          text: `วันนี้ครบกำหนดชำระกลุ่ม "${g.service_name}"`,
          refDate: ref,
        });
      }
    }
  }

  async uniqueCode(): Promise<string> {
    for (let i = 0; i < 50; i++) {
      const code = genInviteCode(() => false);
      if (!(await this.store.inviteCodeTaken(code))) return code;
    }
    return genInviteCode(() => false);
  }

  /* =====================================================================
     Dashboard [C1] — เหมือน local.ts (getDashboard / getSpendingHistory)
     ===================================================================== */

  /** ยอดที่ถูกเรียกเก็บจริงของฉันทุกรายการ ในช่วง [from, to] พร้อมหมวดหมู่ */
  private async myCharges(
    uid: string,
    from: ISODate,
    to: ISODate,
  ): Promise<{ c: Charge; category: Category }[]> {
    const members = await this.store.membersOfUser(uid);
    const groups = new Map(
      (await this.store.groupsByIds(members.map((m) => m.group_id))).map((g) => [g.group_id, g]),
    );
    const payments = await this.store.paymentsOfUser(uid);
    const out: { c: Charge; category: Category }[] = [];
    for (const m of members) {
      const g = groups.get(m.group_id);
      if (!g) continue;
      // ค่าแรกเข้าที่จ่ายจริง = สลิปแรกเข้าที่อนุมัติ − เงินประกัน
      const join = payments.find(
        (p) => p.group_id === m.group_id && p._kind === 'join' && p.status === 'Verified',
      );
      const joinFirst = join
        ? fromSatang(toSatang(join.amount) - toSatang(m.deposit_amount ?? '0'))
        : undefined;
      for (const c of memberCharges(g, m, from, to, joinFirst)) out.push({ c, category: g.category });
    }
    for (const s of await this.store.subscriptions(uid)) {
      for (const c of subscriptionCharges(s, from, to)) out.push({ c, category: s.category });
    }
    return out;
  }

  async getDashboard(uid: string, year?: number): Promise<DashboardData> {
    await this.ensureFresh();
    const today = todayTH();
    const nowIdx = monthIndex(today);
    const y = year ?? parts(today).y;
    const lastIdx = Math.min(y * 12 + 11, nowIdx);
    const from = monthStartOf(Math.min(nowIdx - 1, y * 12));
    const to = monthEndOf(Math.max(nowIdx, lastIdx));
    const charges = await this.myCharges(uid, from, to);

    const month: Record<Category, number> = { Entertainment: 0, Music: 0, Productivity: 0, Other: 0 };
    let monthS = 0;
    let prevS = 0;
    let yearS = 0;
    for (const { c, category } of charges) {
      const idx = monthIndex(c.date);
      const s = toSatang(c.amount);
      if (idx === nowIdx) {
        month[category] += s;
        monthS += s;
      }
      if (idx === nowIdx - 1) prevS += s;
      if (idx >= y * 12 && idx <= lastIdx) yearS += s;
    }

    // ภาระเฉลี่ยต่อเดือนของรายการที่ใช้งานอยู่ (รายปี ÷ 12)
    let avgS = 0;
    const mine = (await this.store.membersOfUser(uid)).filter(
      (m) => !m.left_date && m.status === 'Active',
    );
    const groups = new Map<string, Group>(
      (await this.store.groupsByIds(mine.map((m) => m.group_id)))
        .filter((g) => !g._closed_at)
        .map((g) => [g.group_id, g]),
    );
    for (const m of mine) {
      const g = groups.get(m.group_id);
      if (!g) continue;
      const sh = sharesAt(g, today);
      avgS += Math.round((m.role === 'Host' ? sh.host : sh.member) / cycleMonths(g._billing_cycle));
    }
    for (const s of (await this.store.subscriptions(uid)).filter((x) => !x.end_date)) {
      avgS += Math.round(toSatang(s.price) / cycleMonths(s._billing_cycle));
    }

    const byCategory = CATEGORY_ORDER.map((c) => ({
      category: c,
      label: CATEGORY_LABEL[c],
      amount: fromSatang(month[c]),
      percent: monthS > 0 ? Math.round((month[c] / monthS) * 100) : 0,
    }));
    return {
      monthTotal: fromSatang(monthS),
      yearTotal: fromSatang(yearS),
      prevMonthTotal: fromSatang(prevS),
      monthlyAverage: fromSatang(avgS),
      byCategory,
    };
  }

  async getSpendingHistory(uid: string): Promise<{ month: string; total: number }[]> {
    await this.ensureFresh();
    const nowIdx = monthIndex(todayTH());
    const charges = await this.myCharges(uid, monthStartOf(nowIdx - 5), monthEndOf(nowIdx));
    const totals = bucketByMonth(charges.map((x) => x.c));
    const out: { month: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const idx = nowIdx - i;
      out.push({ month: TH_MON[((idx % 12) + 12) % 12], total: Math.round(totals.get(idx) ?? 0) });
    }
    return out;
  }
}
