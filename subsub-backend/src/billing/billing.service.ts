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
import { env } from '../common/env';
import { NotificationsService } from '../notifications/notifications.service';
import { StoreService } from '../data/store.service';
import {
  bucketByMonth,
  currentCycleStart,
  cycleAmount,
  cycleRequired,
  cycleMonths,
  genInviteCode,
  isYearly,
  memberBillStatus,
  memberCharges,
  paymentForCycle,
  renewNeeded,
  renewalWindow,
  shareAt,
  sharesAt,
  soloPayStatus,
  subscriptionCharges,
  upcomingDue,
  buildTrend,
  trendRange,
  type Charge,
  type SpendingTrend,
  type TrendMode,
} from '../common/billing/billing.engine';
import { monthIndex, monthStartOf, nowDate, parts, todayTH, toISODateTH } from '../common/billing/date.util';
import { fromSatang, toSatang } from '../common/billing/money';
import type { Category, DashboardData, Group, ISODate, Member } from '../common/billing/types';
import * as msg from '../notifications/messages';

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
    // [T1] โหมดเดโม: รันงานรายวัน + ส่งแจ้งเตือนทันทีตอนเปิด server (ไม่ต้องรอ 1 ชม.)
    if (env.demoMode) void this.runNow().catch(() => undefined);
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
    const released: { m: Member; g: Group; why: 'left' | 'overdue'; date: ISODate }[] = [];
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
        released.push({ m, g, why: 'left', date: m._leave_effective });
        continue;
      }
      // [Y1] รายปี: ไม่ตอบในช่วงยืนยันต่ออายุ → แจ้งออกอัตโนมัติ ออกวันต่ออายุ
      const rn = renewNeeded(g, m, today);
      if (rn && rn.phase === 'closed') {
        m.leaving = true;
        m._leave_at = today;
        m._leave_effective = rn.renewal;
        changed = true;
      }
      const bill = memberBillStatus(g, m, await this.store.payments(g.group_id, m.user_id), today);
      if ((bill.phase === 'due' || bill.phase === 'overdue') && bill.kickDate && bill.kickDate <= today) {
        this.store.release(m, bill.kickDate, 'overdue');
        if (m.deposit_status === 'HELD') m.deposit_status = 'FORFEITED';
        changed = true;
        released.push({ m, g, why: 'overdue', date: bill.kickDate });
      }
      if (changed) await this.store.saveMember(m);
    }

    // แจ้งสมาชิก + โฮสต์ เมื่อมีคนหลุดจากกลุ่ม (ข้อ 13–14)
    if (released.length) {
      const users = await this.store.users(released.map((x) => x.m.user_id));
      for (const { m, g, why, date } of released) {
        const name = users.find((u) => u.user_id === m.user_id)?.display_name ?? 'สมาชิก';
        const type = why === 'overdue' ? 'REMOVED_OVERDUE' : 'MEMBER_LEFT';
        await this.notifications.notify({
          userId: m.user_id,
          groupId: g.group_id,
          type,
          text: why === 'overdue'
            ? msg.removedOverdueMember({ group: g.service_name, deposit: !isYearly(g._billing_cycle) })
            : msg.memberLeftMember({ group: g.service_name }),
          refDate: date,
        });
        await this.notifications.notify({
          userId: g.user_id,
          groupId: g.group_id,
          type,
          text: why === 'overdue'
            ? msg.removedOverdueHost({ name, group: g.service_name, gid: g.group_id, deposit: !isYearly(g._billing_cycle) })
            : msg.memberLeftHost({ name, group: g.service_name, gid: g.group_id }),
          refDate: date,
        });
      }
    }
  }

  /** แจ้งเตือนตามรอบ — รันซ้ำทุกชั่วโมงก็ส่งครั้งเดียว (กันส่งซ้ำด้วย ref_date)
      สมาชิก: ล่วงหน้า 7 วัน (รายปี) / 3 วัน / วันครบกำหนด / ค้างชำระ
      โฮสต์: สลิปรอตรวจเกิน 24 ชม. / สรุปวันครบกำหนด
      + รายการส่วนตัว */
  private async sendDueReminders(): Promise<void> {
    const today = todayTH();
    const now = nowDate().getTime(); // [T1]
    const groups = await this.store.openGroups();
    const byGroup = new Map<string, Member[]>();
    for (const m of await this.store.activeMembersAll()) {
      if (m.role !== 'Member' || m.left_date) continue;
      const list = byGroup.get(m.group_id) ?? [];
      list.push(m);
      byGroup.set(m.group_id, list);
    }
    const uids = [...new Set([...byGroup.values()].flat().map((m) => m.user_id))];
    const names = new Map((await this.store.users(uids)).map((u) => [u.user_id, u.display_name]));
    const nameOf = (uid: string) => names.get(uid) ?? 'สมาชิก';

    for (const g of groups) {
      const members = byGroup.get(g.group_id) ?? [];
      if (!members.length) continue;
      const allPays = await this.store.payments(g.group_id);
      const isDueDay = currentCycleStart(g, today) === today;
      const summary = { paid: 0, total: 0, waiting: [] as string[], unpaid: [] as string[] };
      const pending: { name: string; since: string; amount: number }[] = [];
      const next7 = isYearly(g._billing_cycle) ? upcomingDue(g, today) : null;

      for (const m of members) {
        const pays = allPays.filter((p) => p.user_id === m.user_id);
        const name = nameOf(m.user_id);

        // B) สลิปรอตรวจเกิน 24 ชม.
        for (const p of pays) {
          if (p.status === 'Waiting' && now - new Date(p.submitted_at).getTime() >= 24 * 3600_000) {
            pending.push({ name, since: p.submitted_at, amount: Number(p.amount) });
          }
        }
        if (m.status !== 'Active') continue;

        // C) นับสถานะสำหรับสรุปวันครบกำหนด
        if (isDueDay && cycleRequired(m, today)) {
          summary.total++;
          const p = paymentForCycle(pays, today);
          if (p?.status === 'Verified') summary.paid++;
          else if (p?.status === 'Waiting') summary.waiting.push(name);
          else summary.unpaid.push(name);
        }

        // E) รอบรายปี อีก 7 วัน
        if (
          next7 &&
          next7.days === 7 &&
          cycleRequired(m, next7.date) &&
          !paymentForCycle(pays, next7.date)
        ) {
          await this.notifications.notify({
            userId: m.user_id,
            groupId: g.group_id,
            refDate: next7.date,
            type: 'BILL_DUE_7D',
            text: msg.billDue7d({
              group: g.service_name,
              amount: cycleAmount(g, next7.date),
              due: next7.date,
              gid: g.group_id,
            }),
          });
        }

        const bill = memberBillStatus(g, m, pays, today);
        if (bill.slip === 'Waiting') continue;
        const ref = bill.dueDate ?? bill.target;
        if (!ref) continue;
        const base = { userId: m.user_id, groupId: g.group_id, refDate: ref };
        if (bill.phase === 'window' && bill.daysUntilDue === 3) {
          await this.notifications.notify({
            ...base,
            type: 'BILL_DUE_3D',
            text: msg.billDue3d({ group: g.service_name, amount: bill.amount, due: ref, gid: g.group_id }),
          });
        } else if (bill.phase === 'due' && bill.daysLate === 0) {
          await this.notifications.notify({
            ...base,
            type: 'BILL_DUE_TODAY',
            text: msg.billDueToday({
              group: g.service_name,
              amount: bill.amount,
              account: `${g.bank_name} ${g.bank_account} (${g.account_holder})`,
              gid: g.group_id,
            }),
          });
        } else if (bill.phase === 'overdue') {
          await this.notifications.notify({
            ...base,
            type: 'BILL_OVERDUE',
            text: msg.billOverdue({
              group: g.service_name,
              amount: bill.amount,
              daysLate: bill.daysLate,
              kickDate: bill.kickDate,
              gid: g.group_id,
              deposit: !isYearly(g._billing_cycle),
            }),
          });
        }
      }

      // B) ถึงโฮสต์ — ref = วันที่ส่งของสลิปที่ค้างนานสุด
      if (pending.length) {
        pending.sort((a, b) => (a.since < b.since ? -1 : 1));
        await this.notifications.notify({
          userId: g.user_id,
          groupId: g.group_id,
          refDate: toISODateTH(new Date(pending[0].since)),
          type: 'SLIP_PENDING',
          text: msg.slipPending({
            names: [...new Set(pending.map((x) => x.name))],
            group: g.service_name,
            since: pending[0].since,
            amount: pending.reduce((s, x) => s + x.amount, 0),
            gid: g.group_id,
          }),
        });
      }

      // C) ถึงโฮสต์ — สรุปวันครบกำหนด
      if (isDueDay && summary.total > 0) {
        await this.notifications.notify({
          userId: g.user_id,
          groupId: g.group_id,
          refDate: today,
          type: 'HOST_DUE_SUMMARY',
          text: msg.hostDueSummary({ group: g.service_name, due: today, ...summary, gid: g.group_id }),
        });
      }
    }

    // SUB! ส่วนตัว (ข้อ 15–16 + E2 รายปี 7 วัน)
    for (const s of await this.store.activeSubscriptionsAll()) {
      // [S2] ค้างอยู่ (เลยกำหนดแล้ว) → ไม่เตือนรอบใหม่ซ้ำ ใช้การ์ดค้าง n รอบแทน
      const st = soloPayStatus(s, today);
      if (st.state === 'unpaid' && st.days >= 1) continue;
      const due = upcomingDue(s, today);
      const yearly7 = due.days === 7 && isYearly(s._billing_cycle);
      if (due.days !== 3 && due.days !== 0 && !yearly7) continue;
      const amount = Number(s.price);
      await this.notifications.notify({
        userId: s.user_id,
        subId: s.sub_id,
        refDate: due.date,
        type: yearly7 ? 'BILL_DUE_7D' : due.days === 3 ? 'BILL_DUE_3D' : 'BILL_DUE_TODAY',
        text: yearly7
          ? msg.subDue7d({ service: s.service_name, amount, due: due.date, sid: s.sub_id })
          : due.days === 3
            ? msg.subDue3d({ service: s.service_name, amount, due: due.date, sid: s.sub_id })
            : msg.subDueToday({ service: s.service_name, amount, sid: s.sub_id }),
      });
    }

    // [Y1] รายปี: ยืนยันต่ออายุ — เปิดช่วง (ส่งครั้งเดียวต่อรอบ) / วันสุดท้าย / สรุปถึงโฮสต์หลังปิดช่วง
    for (const g of groups) {
      const w = renewalWindow(g, today);
      if (!w || today < w.open || today >= w.renewal) continue;
      const all = (await this.store.membersOfGroup(g.group_id)).filter(
        (m) => m.role === 'Member' && m.status === 'Active' && !m.left_date,
      );
      if (!all.length) continue;
      if (today <= w.close) {
        for (const m of all) {
          const rn = renewNeeded(g, m, today);
          if (!rn) continue;
          await this.notifications.notify({
            userId: m.user_id,
            groupId: g.group_id,
            refDate: w.renewal,
            type: 'RENEW_OPEN',
            text: msg.renewOpen({
              group: g.service_name,
              renewal: w.renewal,
              close: w.close,
              amount: shareAt(g, w.renewal),
              gid: g.group_id,
            }),
          });
          if (today === w.close) {
            await this.notifications.notify({
              userId: m.user_id,
              groupId: g.group_id,
              refDate: w.renewal,
              type: 'RENEW_LAST_DAY',
              text: msg.renewLastDay({ group: g.service_name, renewal: w.renewal, gid: g.group_id }),
            });
          }
        }
      } else {
        const names = new Map(
          (await this.store.users(all.map((m) => m.user_id))).map((u) => [u.user_id, u.display_name]),
        );
        const leaving = all.filter((m) => m.leaving && m._leave_effective === w.renewal);
        const stay = all.filter((m) => !leaving.includes(m));
        await this.notifications.notify({
          userId: g.user_id,
          groupId: g.group_id,
          refDate: w.renewal,
          type: 'RENEW_SUMMARY',
          text: msg.renewSummary({
            group: g.service_name,
            renewal: w.renewal,
            stay: stay.map((m) => names.get(m.user_id) ?? 'สมาชิก'),
            leave: leaving.map((m) => names.get(m.user_id) ?? 'สมาชิก'),
            gid: g.group_id,
          }),
        });
      }
    }

    // [S1/S2] SUB! ส่วนตัว ค้างชำระ — กดจ่ายแล้วหยุดเอง · กระโดดวันส่งเฉพาะการ์ดของช่วงปัจจุบัน
    //   รอบแรก: ค้าง 1 วัน (1D) → ครบ 7 วัน (7D)
    //   ขึ้นรอบที่ 2, 3: ค้าง n รอบ (ROUND · ref = วันเริ่มรอบนั้น)
    //   ขึ้นรอบที่ 4: ยังใช้อยู่ไหม (STILL_USING · ส่งครั้งเดียว) → จากนั้นไม่ส่งอีก
    for (const s of await this.store.activeSubscriptionsAll()) {
      const pay = soloPayStatus(s, today);
      if (pay.state !== 'unpaid' || pay.days < 1) continue;
      const base = { userId: s.user_id, subId: s.sub_id };
      if (pay.rounds === 1 && pay.days < 7) {
        await this.notifications.notify({
          ...base,
          refDate: pay.since,
          type: 'SUB_OVERDUE_1D',
          text: msg.subOverdue1d({ service: s.service_name, amount: Number(s.price), due: pay.since, sid: s.sub_id }),
        });
        continue;
      }
      // ยอดรวมรอบที่ค้าง (คิดสัดส่วนรอบเชื่อมด้วย engine เดียวกับ Dashboard)
      const total = fromSatang(
        subscriptionCharges({ ...s, paid_through: today }, pay.since, today).reduce((sum, c) => sum + toSatang(c.amount), 0),
      );
      const p = { service: s.service_name, since: pay.since, rounds: pay.rounds, total, sid: s.sub_id };
      if (pay.rounds === 1) {
        await this.notifications.notify({ ...base, refDate: pay.since, type: 'SUB_OVERDUE_7D', text: msg.subOverdue7d(p) });
      } else if (pay.rounds <= 3) {
        await this.notifications.notify({
          ...base,
          refDate: currentCycleStart(s, today) ?? today,
          type: 'SUB_OVERDUE_ROUND',
          text: msg.subOverdueRound(p),
        });
      } else {
        await this.notifications.notify({ ...base, refDate: pay.since, type: 'SUB_STILL_USING', text: msg.subStillUsing(p) });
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
    // [S3] นับเฉพาะยอดที่ถึงวันแล้ว (รอบที่ยังไม่ถึงไม่นับ กันผู้ใช้งง)
    const to = today;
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
    const today = todayTH();
    const nowIdx = monthIndex(today);
    const charges = await this.myCharges(uid, monthStartOf(nowIdx - 5), today); // [S3] ถึงวันนี้
    const totals = bucketByMonth(charges.map((x) => x.c));
    const out: { month: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const idx = nowIdx - i;
      out.push({ month: TH_MON[((idx % 12) + 12) % 12], total: Math.round(totals.get(idx) ?? 0) });
    }
    return out;
  }

  /** [D2] แนวโน้มค่าใช้จ่ายแยกหมวด — รายเดือน 6 เดือน / รายปี 3 ปี + ช่วงที่ใช้เทียบ */
  async getSpendingTrend(uid: string, mode: TrendMode): Promise<SpendingTrend> {
    await this.ensureFresh();
    const today = todayTH();
    const { from, to } = trendRange(mode, today);
    return buildTrend(await this.myCharges(uid, from, to), today, mode);
  }
}
