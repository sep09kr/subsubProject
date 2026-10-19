/* =====================================================================
   SubSub · กลุ่ม (Host) + เข้าร่วมกลุ่ม + รายการกลุ่มของฉัน · groups.service.ts
   ตรรกะพอร์ตจาก frontend api/local.ts (สัญญา endpoint = api/http.ts)
   ===================================================================== */
import { ForbiddenException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { User as PrismaUser } from '@prisma/client';
import { BillingService } from '../billing/billing.service';
import { StoreService } from '../data/store.service';
import { SlipStorageService, type UploadedSlip } from '../data/slip-storage.service';
import * as msg from '../notifications/messages';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ensureCycleId } from '../common/billing/cycle.util';
import {
  billingDayOf,
  currentCycleStart,
  dueText,
  firstBillingDate,
  firstYearlyDate,
  isYearly,
  memberBillStatus,
  memberQuote,
  nextCycleStart,
  normalizeCycle,
  normalizeFrom,
  planLeave,
  priceInfo,
  rescheduleCycles,
  sharesAt,
  upcomingDue,
  type MemberQuote,
} from '../common/billing/billing.engine';
import { todayTH } from '../common/billing/date.util';
import { fromSatang, satangToDecimal, toSatang } from '../common/billing/money';
import type {
  BillingInfo,
  CreateGroupInput,
  Group,
  GroupDetail,
  GroupRow,
  JoinResult,
  JoinStatus,
  MemberCardState,
  MemberGroupRow,
} from '../common/billing/types';

@Injectable()
export class GroupsService {
  constructor(
    private readonly store: StoreService,
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly slips: SlipStorageService,
    private readonly notifications: NotificationsService,
  ) {}

  /** ตรวจข้อมูลฝั่ง server ซ้ำกับฟอร์ม [H8] */
  private assertGroupInput(p: CreateGroupInput): void {
    if (!p.service_name.trim() || toSatang(p.total_price) <= 0) {
      throw new UnprocessableEntityException('ข้อมูลกลุ่มไม่ถูกต้อง');
    }
  }

  /* ---------------- รายการกลุ่ม ---------------- */

  /** GET /my-groups — ทุกกลุ่มที่ฉันอยู่ (โฮสต์ + สมาชิก) */
  async myGroups(uid: string): Promise<GroupRow[]> {
    await this.billing.ensureFresh();
    const mine = (await this.store.membersOfUser(uid)).filter((m) => !m.left_date);
    const groups = (await this.store.groupsByIds(mine.map((m) => m.group_id))).filter(
      (g) => !g._closed_at,
    );
    const rows: GroupRow[] = [];
    for (const g of groups) {
      const m = mine.find((x) => x.group_id === g.group_id)!;
      rows.push({ ...g, role: m.role, status: m.status, memberCount: await this.store.seatsUsed(g.group_id) });
    }
    return rows;
  }

  /** GET /my-groups?role=member — การ์ดกลุ่มฝั่งสมาชิก (แท็บ MEMBER) */
  async memberGroups(uid: string): Promise<MemberGroupRow[]> {
    await this.billing.ensureFresh();
    const today = todayTH();
    const mine = (await this.store.membersOfUser(uid)).filter((m) => !m.left_date && m.role === 'Member');
    const groups = (await this.store.groupsByIds(mine.map((m) => m.group_id))).filter(
      (g) => !g._closed_at,
    );
    const rows: MemberGroupRow[] = [];
    for (const g of groups) {
      const m = mine.find((x) => x.group_id === g.group_id)!;
      const bill = memberBillStatus(g, m, await this.store.payments(g.group_id, uid), today);
      const info = priceInfo(g, today);
      const state: MemberCardState =
        bill.phase === 'pending'
          ? bill.slip === 'Rejected'
            ? 'rejected'
            : 'pending'
          : bill.phase === 'overdue'
            ? 'overdue'
            : bill.phase === 'due'
              ? 'due'
              : m.leaving
                ? 'leaving'
                : 'joined';
      const dt =
        bill.daysUntilDue === null
          ? null
          : bill.phase === 'overdue'
            ? { text: `ค้างชำระ ${bill.daysLate} วัน`, urgent: true }
            : dueText(bill.daysUntilDue);
      rows.push({
        group_id: g.group_id,
        service_name: g.service_name,
        category: g.category,
        billing_cycle: normalizeCycle(g._billing_cycle),
        fullPrice: info.now,
        slots: info.slotsNow,
        share: info.share,
        memberCount: await this.store.seatsUsed(g.group_id),
        max_slots: g.max_slots,
        status: m.status,
        state,
        bill,
        dueText: dt?.text ?? (m.leaving && bill.leaveEffective ? 'ไม่มีรอบที่ต้องชำระแล้ว' : '-'),
        dueUrgent: dt?.urgent ?? false,
      });
    }
    return rows;
  }

  /* ---------------- Host ---------------- */

  async create(me: PrismaUser, payload: CreateGroupInput): Promise<Group> {
    this.assertGroupInput(payload);
    const today = todayTH();
    const cycle = normalizeCycle(payload.billing_cycle);
    const anchor =
      cycle === 'yearly' && payload.billing_date_full
        ? firstYearlyDate(today, payload.billing_date_full)
        : firstBillingDate(today, payload.billing_day);
    const price = satangToDecimal(toSatang(payload.total_price));
    const group = await this.store.createGroup({
      user_id: me.id,
      service_name: payload.service_name.trim(),
      total_price: price,
      max_slots: payload.max_slots,
      billing_date: anchor,
      invite_code: await this.billing.uniqueCode(),
      _invite_cycle: anchor,
      category: payload.category,
      bank_name: payload.bank_name.trim(),
      bank_account: payload.bank_account.trim(),
      account_holder: payload.account_holder.trim(),
      _billing_cycle: cycle,
      _billing_day: payload.billing_day,
      _cycle_history: [],
      _closed_at: null,
      _pricing_history: [{ from: today, price, max_slots: payload.max_slots }],
    });
    await this.store.createMember({
      group_id: group.group_id,
      user_id: me.id,
      joined_date: today,
      role: 'Host',
      status: 'Active',
      left_date: null,
    });
    await ensureCycleId(this.prisma, group.group_id, group, anchor);
    return group;
  }

  /** แก้ข้อมูลกลุ่ม (ไม่แตะ invite_code / group_id / user_id) */
  async update(me: PrismaUser, id: string, payload: CreateGroupInput): Promise<Group | null> {
    this.assertGroupInput(payload);
    const today = todayTH();
    const g = await this.store.group(id);
    if (!g || g.user_id !== me.id) return null;
    const members = await this.store.membersOfGroup(id);
    const seatsUsed = members.filter((m) => !m.left_date).length;
    if (payload.max_slots < seatsUsed) {
      throw new UnprocessableEntityException('จำนวนสมาชิกน้อยกว่าที่นั่งที่ใช้/จองอยู่');
    }

    const oldPrice = toSatang(g.total_price);
    const oldSlots = g.max_slots;
    const newPrice = toSatang(payload.total_price);
    const priceChanged = oldPrice !== newPrice;
    const slotsChanged = oldSlots !== payload.max_slots;
    const shareBefore = sharesAt(g, today).member; // ไว้แจ้งสมาชิก (ข้อ A)
    let priceFrom: string | null = null;

    g.service_name = payload.service_name.trim();
    g.total_price = satangToDecimal(newPrice);
    g.max_slots = payload.max_slots;
    g.category = payload.category;
    g.bank_name = payload.bank_name.trim();
    g.bank_account = payload.bank_account.trim();
    g.account_holder = payload.account_holder.trim();

    // [B12] ราคา/ช่องใหม่มีผลตั้งแต่ "รอบบิลถัดไป" ของตารางเดิม — คำนวณก่อนเปลี่ยนตาราง
    if (priceChanged || slotsChanged) {
      const hist = (g._pricing_history ?? []).map((h) => ({ ...h, from: normalizeFrom(h.from) }));
      if (hist.length === 0) {
        hist.push({ from: '1970-01-01', price: satangToDecimal(oldPrice), max_slots: oldSlots });
      }
      const from = nextCycleStart(g, today);
      priceFrom = from;
      const entry = { from, price: satangToDecimal(newPrice), max_slots: payload.max_slots };
      const i = hist.findIndex((h) => h.from === from);
      if (i >= 0) hist[i] = entry;
      else hist.push(entry);
      hist.sort((a, b) => (a.from < b.from ? -1 : 1));
      g._pricing_history = hist;
    }

    // [C3] เปลี่ยนวันตัดรอบ/ประเภทรอบ → ตารางเดิมเดินต่อ + รอบเชื่อม pro-rata
    const newCycle = normalizeCycle(payload.billing_cycle);
    const yearly = newCycle === 'yearly';
    const dayChanged =
      billingDayOf(g) !== payload.billing_day ||
      normalizeCycle(g._billing_cycle) !== newCycle ||
      (yearly && !!payload.billing_date_full && payload.billing_date_full !== g.billing_date);
    if (dayChanged) {
      Object.assign(
        g,
        rescheduleCycles(g, today, {
          day: payload.billing_day,
          cycle: newCycle,
          chosenDate: yearly ? payload.billing_date_full : undefined,
        }),
      );
      // แผนแจ้งออกที่คำนวณจากตารางเดิม → คำนวณใหม่ให้ตรงตารางใหม่
      for (const m of members) {
        if (m.left_date || !m.leaving || !m._leave_at) continue;
        const oldWaived = m._waived_cycles?.slice(-1)[0];
        const plan = planLeave(g, m, await this.store.payments(id, m.user_id), m._leave_at);
        m._leave_effective = plan.effective;
        m._waived_cycles = [
          ...(m._waived_cycles ?? []).filter((c) => c !== oldWaived),
          ...(plan.waived ? [plan.waived] : []),
        ];
        await this.store.saveMember(m);
      }
    }

    await this.store.saveGroup(g);

    // A) แจ้งสมาชิกเมื่อค่าบริการต่อคน/วันตัดรอบเปลี่ยน
    const shareAfter = priceFrom ? sharesAt(g, priceFrom).member : shareBefore;
    const price =
      priceFrom && shareAfter !== shareBefore
        ? { before: fromSatang(shareBefore), after: fromSatang(shareAfter), from: priceFrom }
        : null;
    const schedule = dayChanged ? { day: payload.billing_day, from: g.billing_date } : null;
    if (price || schedule) {
      const text = msg.groupUpdated({ group: g.service_name, price, schedule, gid: g.group_id });
      for (const m of members) {
        if (m.left_date || m.role !== 'Member' || m.status !== 'Active') continue;
        await this.notifications.notify({ userId: m.user_id, groupId: g.group_id, type: 'GROUP_UPDATED', text });
      }
    }
    return g;
  }

  /** GET /groups/:id — รายละเอียดกลุ่ม (เฉพาะคนที่อยู่ในกลุ่ม) */
  async detail(uid: string, id: string): Promise<GroupDetail | null> {
    await this.billing.ensureFresh();
    const g = await this.store.group(id);
    if (!g) return null;
    if (!(await this.store.currentMember(id, uid))) throw new ForbiddenException();
    return this.store.groupDetail(g);
  }

  /** ปิดกลุ่ม (soft) — สมาชิกทุกคนหลุด แต่ประวัติค่าใช้จ่ายยังอยู่ใน Dashboard */
  async close(me: PrismaUser, id: string): Promise<boolean> {
    const today = todayTH();
    const g = await this.store.group(id);
    if (!g) return false;
    if (g.user_id !== me.id) throw new ForbiddenException();
    g._closed_at = today;
    await this.store.saveGroup(g);
    for (const m of await this.store.membersOfGroup(id)) {
      if (m.left_date) continue;
      this.store.release(m, today, 'closed');
      await this.store.saveMember(m);
      if (m.role === 'Member') {
        await this.notifications.notify({
          userId: m.user_id,
          groupId: id,
          type: 'GROUP_CLOSED',
          text: msg.groupClosed({ group: g.service_name, deposit: !isYearly(g._billing_cycle) }),
        });
      }
    }
    return true;
  }

  async billingInfo(id: string): Promise<BillingInfo | null> {
    const g = await this.store.group(id);
    if (!g) return null;
    const due = upcomingDue(g, todayTH());
    return {
      billing_date: g.billing_date,
      next_due: due.date,
      days_until: due.days,
      reminder: due.days === 0 ? 'due_today' : due.days === 3 ? 'due_in_3days' : null,
    };
  }

  /* ---------------- เข้าร่วมกลุ่ม ---------------- */

  async findByCode(code: string): Promise<Group | null> {
    await this.billing.ensureFresh();
    const norm = code.replace(/[#\s-]/g, '').toUpperCase();
    if (!norm) return null;
    return this.store.groupByCode(norm);
  }

  preview(id: string): Promise<Group | null> {
    return this.store.group(id);
  }

  async joinStatus(uid: string, id: string): Promise<JoinStatus> {
    const g = await this.store.group(id);
    if (!g) return 'notfound';
    if (await this.store.currentMember(id, uid)) return 'already';
    if ((await this.store.seatsUsed(id)) >= g.max_slots) return 'full';
    return 'ok';
  }

  async memberJoinStatus(uid: string, id: string): Promise<JoinStatus> {
    await this.billing.ensureFresh();
    return this.joinStatus(uid, id);
  }

  async quote(id: string): Promise<MemberQuote | null> {
    const g = await this.store.group(id);
    return g ? memberQuote(g, todayTH()) : null;
  }

  /** ส่งคำขอ + สลิปแรกเข้า → Pending (จองที่นั่งทันที) */
  async join(me: PrismaUser, id: string, file: UploadedSlip | undefined): Promise<JoinResult> {
    await this.billing.ensureFresh();
    const pre = await this.joinStatus(me.id, id);
    if (pre !== 'ok') return pre;
    const slipUrl = await this.slips.save(file);
    if (!slipUrl) return 'noslip';
    const g = (await this.store.group(id))!;
    const today = todayTH();
    await this.store.createMember({
      group_id: id,
      user_id: me.id,
      joined_date: today,
      role: 'Member',
      status: 'Pending',
      left_date: null,
      approved_at: null,
    });
    const q = memberQuote(g, today);
    await this.store.createPayment(g, {
      group_id: id,
      user_id: me.id,
      amount: q.totalDue.toFixed(2),
      slip_url: slipUrl,
      status: 'Waiting',
      _kind: 'join',
      _cycle: currentCycleStart(g, today) ?? today,
    });
    await this.notifications.notify({
      userId: g.user_id,
      groupId: id,
      type: 'JOIN_REQUEST',
      text: msg.joinRequest({
        name: me.displayName,
        group: g.service_name,
        amount: q.totalDue,
        first: q.firstAmount,
        deposit: q.deposit,
        gid: id,
      }),
    });
    return 'ok';
  }
}
