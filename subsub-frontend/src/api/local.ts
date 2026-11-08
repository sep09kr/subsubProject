/* =====================================================================
   SubSub · DataSource แบบ localStorage (mock ของ Backend) · api/local.ts
   =====================================================================
   • เดิมคือ src/db.ts — ย้ายมาอยู่หลัง interface DataSource (api/types.ts) [C4/1.4]
   • ทุกเมธอดเป็น async และ map 1:1 กับ endpoint ใน api/http.ts
   • กฎรอบบิล/ราคา/ค้างชำระ อยู่ใน shared/billing.ts (pure) — ไฟล์นี้แค่อ่าน/เขียนข้อมูล
   • ไม่มี side effect ตอน import แล้ว [H1] — migrate/seed ทำใน signIn() ซึ่งเรียกจาก bootstrap
   • ตรวจสิทธิ์โฮสต์ในทุก action ของโฮสต์ (backend ต้องทำแบบเดียวกัน) [H2]
   ===================================================================== */
import type {
  User, Group, Member, Payment, BillingCycle, ISODate,
  GroupRow, GroupDetail, MemberWithDetail, CreateGroupInput,
  Subscription, SubscriptionInput, DashboardData, Category, LeftReason, JoinStatus, JoinResult,
} from '../shared/types';
import { read, write, uuid, genInviteCode } from '../lib/store';
import { todayTH, nowStamp } from '../lib/clock';
import { addDays, monthIndex, parts, makeDate, monthStartOf } from '../shared/date';
import { toSatang, fromSatang, satangToDecimal } from '../shared/money';
import { CATEGORY_LABEL } from '../lib/display';
import {
  cycleMonths, isYearly, normalizeCycle, firstBillingDate, firstYearlyDate, currentCycleStart, nextCycleStart,
  upcomingDue, dueText, priceInfo, memberQuote, memberBillStatus, planLeave, normalizeFrom, billingDayOf,
  rescheduleCycles, sharesAt, memberCharges, subscriptionCharges, bucketByMonth, soloPayStatus,
  buildTrend, trendRange, type TrendMode, type SpendingTrend,
  renewNeeded, leaveCancellable, shareAt, RENEW_CLOSE_BEFORE_DAYS, type Charge,
} from '../shared/billing';
import { session } from './session';
import { ApiError } from './errors';
import type {
  DataSource, LineProfile, MemberGroupRow, MemberCardState, MyMembershipView,
  ApproveResult, RejectResult, SubmitSlipResult, CancelLeaveResult,
} from './types';

const CATEGORY_ORDER: Category[] = ['Entertainment', 'Music', 'Productivity', 'Other'];
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const me = (): User => session.me();

/* ---------------- helpers ภายใน ---------------- */
const byNewest = (a: Payment, b: Payment) => (a.submitted_at < b.submitted_at ? 1 : -1);
const isOpen = (g: Group) => !g._closed_at;
const userPayments = (all: Payment[], gid: string, uid: string) =>
  all.filter(p => p.group_id === gid && p.user_id === uid).sort(byNewest);
const seatsUsedOf = (members: Member[], gid: string) =>
  members.filter(m => m.group_id === gid && !m.left_date).length;
const openGroup = (id: string): Group | null =>
  read<Group>('group').find(x => x.group_id === id && isOpen(x)) ?? null;
const isHostOf = (gid: string): boolean => read<Group>('group').some(g => g.group_id === gid && g.user_id === me().user_id);

/** ปล่อยสมาชิกออกจากกลุ่ม (soft: ใส่ left_date — slot ว่าง, ประวัติยังอยู่) */
function release(m: Member, date: ISODate, reason: LeftReason): void {
  m.left_date = date;
  m._removed_reason = reason;
  m.leaving = false;
}

/** Blob (รูปสลิปที่ย่อแล้ว) → data URL เก็บใน localStorage (ของจริง: อัปโหลดขึ้น storage แล้วเก็บแค่ URL) */
const blobToDataUrl = (b: Blob): Promise<string> => new Promise(resolve => {
  const r = new FileReader();
  r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
  r.onerror = () => resolve('');
  r.readAsDataURL(b);
});

/* =====================================================================
   ปรับข้อมูลเก่าให้เข้ากับ schema ใหม่ (รันครั้งเดียวต่อเวอร์ชัน)
   ===================================================================== */
const SCHEMA_KEY = 'subsub_schema_version';
const SCHEMA_VERSION = 4;
const toDay = (ts: string): ISODate => { const p = parts(ts); return makeDate(p.y, p.m, p.d); };

function migrate(): void {
  let ver = 0;
  try { ver = Number(localStorage.getItem(SCHEMA_KEY) || 0); } catch { /* blocked */ }
  if (ver >= SCHEMA_VERSION) return;

  const groups = read<Group>('group');
  for (const g of groups) {
    g._billing_day ??= parts(g.billing_date).d;
    g._created_at ??= g.billing_date.slice(0, 10);
    g._billing_cycle = normalizeCycle(g._billing_cycle);
    const anyG = g as unknown as Record<string, unknown>;
    if (typeof anyG.bankDT === 'string' && anyG.bank_name === undefined) {
      const b = splitBankDT(anyG.bankDT);
      anyG.bank_name = b.bank; anyG.bank_account = b.account; anyG.account_holder = b.holder;
      delete anyG.bankDT;
    }
    delete anyG._deposit;
    if (g._pricing_history) g._pricing_history = g._pricing_history.map(h => ({ ...h, from: normalizeFrom(h.from) }));
  }
  write<Group>('group', groups);

  const payments = read<Payment>('payment');
  const firstSeen = new Set<string>();
  for (const p of [...payments].sort((a, b) => (a.submitted_at < b.submitted_at ? -1 : 1))) {
    delete (p as unknown as Record<string, unknown>)._archived;          // v4: ตัดธงเก่า
    if (p._kind) continue;
    const key = p.group_id + '|' + p.user_id;
    const g = groups.find(x => x.group_id === p.group_id);
    if (!firstSeen.has(key)) { firstSeen.add(key); p._kind = 'join'; continue; }
    p._kind = 'cycle';
    if (g) p._cycle = currentCycleStart(g, addDays(toDay(p.submitted_at), 3)) ?? g.billing_date;
  }
  write<Payment>('payment', payments);

  // v4: เงินประกันรายคน + ตัด Inactive / _deposit_forfeited
  const members = read<Member>('member');
  for (const m of members) {
    const anyM = m as unknown as Record<string, unknown>;
    if ((anyM.status as string) === 'Inactive') m.status = 'Active';
    if (anyM._removed_reason === 'host') m._removed_reason = 'left';
    const forfeited = anyM._deposit_forfeited === true;
    delete anyM._deposit_forfeited; delete anyM._owe_full;
    if (m.role === 'Member' && m.status === 'Active' && m.deposit_status === undefined) {
      const g = groups.find(x => x.group_id === m.group_id);
      const dep = g ? memberQuote(g, m.joined_date).deposit : 0;
      m.deposit_amount = dep > 0 ? dep.toFixed(2) : null;
      m.deposit_status = dep > 0 ? (forfeited ? 'FORFEITED' : 'HELD') : null;
    }
  }
  write<Member>('member', members);
  try { localStorage.setItem(SCHEMA_KEY, String(SCHEMA_VERSION)); } catch { /* blocked */ }
}

/* แยก bankDT เก่า ("<ธนาคาร> <เลขบัญชี> <ชื่อบัญชี>") — ใช้เฉพาะ migrate */
function splitBankDT(s: string): { bank: string; account: string; holder: string } {
  const p = (s || '').trim().split(/\s+/).filter(Boolean);
  const idx = p.findIndex(x => /\d/.test(x) && /^[\d-]+$/.test(x));
  if (idx === -1) return { bank: s || '', account: '', holder: '' };
  return { bank: p.slice(0, idx).join(' '), account: p[idx], holder: p.slice(idx + 1).join(' ') };
}

/* =====================================================================
   งานอัตโนมัติรายวัน (ของจริง = cron ที่ backend ทุกวัน 00:05 เวลาไทย)
   local mode เรียกก่อนอ่านข้อมูล — ทำซ้ำได้ (idempotent) ผลไม่เปลี่ยน
     0) หมุนรหัสเชิญทุกต้นรอบบิล                                    [#12]
     1) แจ้งออก + ถึงวันออกจริง → นำออก                            [B9.2]
     2) ค้างชำระครบ 10 วัน (ไม่มีสลิปรอตรวจ) → นำออก + ยึดเงินประกัน [B2]
     3) ถึงรอบที่ใช้เงินประกันแทน → deposit_status = USED
   ===================================================================== */
export function runDailyJobs(): void {
  const today = todayTH();
  const groups = read<Group>('group');
  const members = read<Member>('member');
  const payments = read<Payment>('payment');

  let gChanged = false;
  for (const g of groups) {
    if (!isOpen(g)) continue;
    const cs = currentCycleStart(g, today);
    if (cs && g._invite_cycle !== cs) {
      g.invite_code = genInviteCode(c => groups.some(x => x.invite_code === c));
      g._invite_cycle = cs;
      gChanged = true;
    }
  }
  if (gChanged) write<Group>('group', groups);

  let changed = false;
  for (const m of members) {
    if (m.left_date || m.role === 'Host' || m.status !== 'Active') continue;
    const g = groups.find(x => x.group_id === m.group_id);
    if (!g || !isOpen(g)) continue;

    if (m.deposit_status === 'HELD' && m._waived_cycles?.some(c => c <= today)) {
      m.deposit_status = 'USED';
      changed = true;
    }
    if (m.leaving && m._leave_effective && m._leave_effective <= today) {
      release(m, m._leave_effective, 'left');
      changed = true;
      continue;
    }
    // [Y1] รายปี: ไม่ตอบในช่วงยืนยันต่ออายุ → แจ้งออกอัตโนมัติ ออกวันต่ออายุ
    const rn = renewNeeded(g, m, today);
    if (rn && rn.phase === 'closed') {
      m.leaving = true; m._leave_at = today; m._leave_effective = rn.renewal;
      changed = true;
    }
    const bill = memberBillStatus(g, m, userPayments(payments, g.group_id, m.user_id), today);
    if ((bill.phase === 'due' || bill.phase === 'overdue') && bill.kickDate && bill.kickDate <= today) {
      release(m, bill.kickDate, 'overdue');
      if (m.deposit_status === 'HELD') m.deposit_status = 'FORFEITED';
      changed = true;
    }
  }
  if (changed) write<Member>('member', members);
}

/* =====================================================================
   การทำงานดิบ (ไม่ตรวจสิทธิ์) — ใช้ภายในไฟล์นี้ และจาก src/dev/ (จำลองอีกฝั่ง) เท่านั้น
   ===================================================================== */
export const internal = {
  approvePayment(paymentId: string): ApproveResult {
    const payments = read<Payment>('payment');
    const p = payments.find(x => x.payment_id === paymentId);
    if (!p) return 'notfound';
    if (p.status !== 'Waiting') return 'not_waiting';
    const members = read<Member>('member');
    const m = members.find(x => x.group_id === p.group_id && x.user_id === p.user_id && !x.left_date);
    if (!m) return 'notfound';
    if (m.status === 'Pending') {
      const g = read<Group>('group').find(x => x.group_id === p.group_id);
      const active = members.filter(x => x.group_id === p.group_id && !x.left_date && x.status === 'Active').length;
      if (g && active >= g.max_slots) return 'full';
      m.status = 'Active';
      m.approved_at = nowStamp();                      // [C2] เส้นตายรอบที่ค้างนับจากวันนี้ถ้าอนุมัติช้า
      const dep = g ? memberQuote(g, m.joined_date).deposit : 0;
      m.deposit_amount = dep > 0 ? dep.toFixed(2) : null;
      m.deposit_status = dep > 0 ? 'HELD' : null;
    }
    p.status = 'Verified';
    p.reviewed_at = nowStamp();
    write<Payment>('payment', payments);
    write<Member>('member', members);
    return 'ok';
  },

  rejectPayment(paymentId: string, reason: string): RejectResult {
    const payments = read<Payment>('payment');
    const p = payments.find(x => x.payment_id === paymentId);
    if (!p) return 'notfound';
    if (p.status !== 'Waiting') return 'not_waiting';
    p.status = 'Rejected';
    p._reject_reason = reason;
    p.reviewed_at = nowStamp();
    write<Payment>('payment', payments);
    return 'ok';
  },

  requestLeave(groupId: string, userId: string): { waived: ISODate | null; effective: ISODate } | null {
    const g = openGroup(groupId);
    const members = read<Member>('member');
    const m = members.find(x => x.group_id === groupId && x.user_id === userId && !x.left_date);
    if (!g || !m || m.role === 'Host' || m.status !== 'Active' || m.leaving) return null;
    const today = todayTH();
    const plan = planLeave(g, m, userPayments(read<Payment>('payment'), groupId, userId), today);
    m.leaving = true;
    m._leave_at = today;
    m._leave_effective = plan.effective;
    if (plan.waived) m._waived_cycles = [...(m._waived_cycles ?? []).filter(c => c !== plan.waived), plan.waived];
    write<Member>('member', members);
    return plan;
  },

  async submitSlip(groupId: string, userId: string, slip: Blob): Promise<SubmitSlipResult> {
    if (!slip || slip.size === 0) return 'noslip';
    const g = openGroup(groupId);
    const m = read<Member>('member').find(x => x.group_id === groupId && x.user_id === userId && !x.left_date);
    if (!g || !m) return 'not_allowed';
    const today = todayTH();
    const bill = memberBillStatus(g, m, userPayments(read<Payment>('payment'), groupId, userId), today);
    if (!bill.canUpload) return 'not_allowed';
    const slipUrl = await blobToDataUrl(slip);
    if (!slipUrl) return 'noslip';
    const payments = read<Payment>('payment');
    payments.push({
      payment_id: uuid(), group_id: groupId, user_id: userId,
      amount: bill.amount.toFixed(2), slip_url: slipUrl, status: 'Waiting', submitted_at: nowStamp(),
      _kind: bill.phase === 'pending' ? 'join' : 'cycle',
      _cycle: bill.phase === 'pending' ? (bill.payment?._cycle ?? today) : (bill.target ?? undefined),
    });
    write<Payment>('payment', payments);
    return 'ok';
  },
};

/* =====================================================================
   การอ่านที่ใช้ซ้ำ
   ===================================================================== */
function memberDetail(g: Group, m: Member, users: User[], payments: Payment[], today: ISODate): MemberWithDetail {
  const user = users.find(u => u.user_id === m.user_id) ?? { user_id: m.user_id, line_uid: '', display_name: 'ผู้ใช้', pic_user: '' };
  const pays = userPayments(payments, g.group_id, m.user_id);
  const bill = memberBillStatus(g, m, pays, today);
  return { ...m, user, bill, currentPayment: bill.payment, payments: pays };
}

function groupDetail(id: string): GroupDetail | null {
  const g = openGroup(id);
  if (!g) return null;
  const today = todayTH();
  const users = read<User>('user');
  const payments = read<Payment>('payment');
  const all = read<Member>('member').filter(m => m.group_id === id && !m.left_date);
  const d = (m: Member) => memberDetail(g, m, users, payments, today);
  return {
    ...g,
    members: all.filter(m => m.status !== 'Pending').map(d),
    requests: all.filter(m => m.status === 'Pending').map(d),
    seatsUsed: all.length,
  };
}

function joinStatus(groupId: string): JoinStatus {
  const g = openGroup(groupId);
  if (!g) return 'notfound';
  const members = read<Member>('member');
  if (members.some(m => m.group_id === groupId && m.user_id === me().user_id && !m.left_date)) return 'already';
  if (seatsUsedOf(members, groupId) >= g.max_slots) return 'full';
  return 'ok';
}

/** ยอดที่ถูกเรียกเก็บจริงของฉันทุกรายการ ในช่วง [from, to] พร้อมหมวดหมู่ [C1] */
function myCharges(from: ISODate, to: ISODate): { c: Charge; category: Category }[] {
  const uid = me().user_id;
  const groups = read<Group>('group');
  const payments = read<Payment>('payment');
  const out: { c: Charge; category: Category }[] = [];
  for (const m of read<Member>('member').filter(x => x.user_id === uid)) {
    const g = groups.find(x => x.group_id === m.group_id);
    if (!g) continue;
    // ค่าแรกเข้าที่จ่ายจริง = สลิปแรกเข้าที่อนุมัติ − เงินประกัน (ไม่คำนวณใหม่ เพราะตาราง/ราคาอาจเปลี่ยนภายหลัง)
    const join = payments.filter(p => p.group_id === m.group_id && p.user_id === uid && p._kind === 'join' && p.status === 'Verified')
      .sort(byNewest)[0];
    const joinFirst = join ? fromSatang(toSatang(join.amount) - toSatang(m.deposit_amount ?? '0')) : undefined;
    for (const c of memberCharges(g, m, from, to, joinFirst)) out.push({ c, category: g.category });
  }
  for (const s of read<Subscription>('subscription').filter(x => x.user_id === uid)) {
    for (const c of subscriptionCharges(s, from, to)) out.push({ c, category: s.category });
  }
  return out;
}

/** วันอ้างอิงตารางรอบบิลของรายการเดี่ยว [B7] */
function subAnchor(today: ISODate, input: SubscriptionInput): ISODate {
  if (isYearly(input._billing_cycle) && input.billing_date) return firstYearlyDate(today, input.billing_date);
  return firstBillingDate(today, input._billing_day);
}

/** ตรวจข้อมูลฝั่ง "server" ซ้ำกับฟอร์ม — backend ต้องมีแบบเดียวกัน [H8] */
function assertGroupInput(p: CreateGroupInput): void {
  const intIn = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
  if (!p.service_name.trim() || toSatang(p.total_price) <= 0 || !intIn(p.max_slots, 2, 20) || !intIn(p.billing_day, 1, 31)) {
    throw new ApiError(422, 'validation', 'ข้อมูลกลุ่มไม่ถูกต้อง');
  }
}

/* =====================================================================
   DataSource (localStorage)
   ===================================================================== */
export const localSource: DataSource = {
  async signIn(profile: LineProfile): Promise<User> {
    migrate();
    const users = read<User>('user');
    const existing = users.find(u => u.line_uid === profile.userId);
    const u: User = {
      user_id: existing?.user_id ?? (profile.userId === DEV_PROFILE.userId ? 'u-me' : uuid()),
      line_uid: profile.userId,
      display_name: profile.displayName,
      pic_user: profile.pictureUrl ?? '',
    };
    write<User>('user', [u, ...users.filter(x => x.user_id !== u.user_id)]);
    session.set(u);
    return u;
  },
  me: () => me(),

  /* ---------------- Host ---------------- */
  async getMyGroups(): Promise<GroupRow[]> {
    runDailyJobs();
    const members = read<Member>('member');
    const rows: GroupRow[] = [];
    for (const g of read<Group>('group').filter(isOpen)) {
      const mine = members.find(m => m.group_id === g.group_id && m.user_id === me().user_id && !m.left_date);
      if (!mine) continue;
      rows.push({ ...g, role: mine.role, status: mine.status, memberCount: seatsUsedOf(members, g.group_id) });
    }
    return rows;
  },

  async createGroup(payload: CreateGroupInput): Promise<Group> {
    assertGroupInput(payload);
    const today = todayTH();
    const groups = read<Group>('group');
    const cycle = normalizeCycle(payload.billing_cycle);
    const anchor = cycle === 'yearly' && payload.billing_date_full
      ? firstYearlyDate(today, payload.billing_date_full)
      : firstBillingDate(today, payload.billing_day);
    const price = satangToDecimal(toSatang(payload.total_price));
    const group: Group = {
      group_id: uuid(),
      user_id: me().user_id,
      service_name: payload.service_name.trim(),
      total_price: price,
      max_slots: payload.max_slots,
      billing_date: anchor,
      invite_code: genInviteCode(c => groups.some(x => x.invite_code === c)),
      _invite_cycle: anchor,
      category: payload.category,
      bank_name: payload.bank_name, bank_account: payload.bank_account, account_holder: payload.account_holder,
      _billing_cycle: cycle,
      _billing_day: payload.billing_day,
      _cycle_history: [],
      _created_at: today,
      _closed_at: null,
      _pricing_history: [{ from: today, price, max_slots: payload.max_slots }],
    };
    groups.push(group);
    write<Group>('group', groups);
    const members = read<Member>('member');
    members.push({
      member_id: uuid(), group_id: group.group_id, user_id: me().user_id,
      joined_date: today, role: 'Host', status: 'Active', left_date: null,
    });
    write<Member>('member', members);
    const cycles = read<BillingCycle>('cycle');
    cycles.push({ cycle_id: uuid(), group_id: group.group_id, period: 1, started_at: anchor, price });
    write<BillingCycle>('cycle', cycles);
    return group;
  },

  /* แก้ข้อมูลกลุ่ม (ไม่แตะ invite_code / group_id / user_id) */
  async updateGroup(id: string, payload: CreateGroupInput): Promise<Group | null> {
    assertGroupInput(payload);
    const today = todayTH();
    const groups = read<Group>('group');
    const g = groups.find(x => x.group_id === id && x.user_id === me().user_id && isOpen(x));
    if (!g) return null;
    const members = read<Member>('member');
    if (payload.max_slots < seatsUsedOf(members, id)) throw new ApiError(422, 'validation', 'จำนวนสมาชิกน้อยกว่าที่นั่งที่ใช้/จองอยู่');

    const oldPrice = toSatang(g.total_price);
    const oldSlots = g.max_slots;
    const newPrice = toSatang(payload.total_price);
    const priceChanged = oldPrice !== newPrice;
    const slotsChanged = oldSlots !== payload.max_slots;

    g.service_name = payload.service_name.trim();
    g.total_price  = satangToDecimal(newPrice);
    g.max_slots    = payload.max_slots;
    g.category     = payload.category;
    g.bank_name = payload.bank_name; g.bank_account = payload.bank_account; g.account_holder = payload.account_holder;

    // [B12] ราคา/ช่องใหม่มีผลตั้งแต่ "รอบบิลถัดไป" ของตารางเดิม — คำนวณก่อนเปลี่ยนตาราง
    if (priceChanged || slotsChanged) {
      const hist = (g._pricing_history ?? []).map(h => ({ ...h, from: normalizeFrom(h.from) }));
      if (hist.length === 0) hist.push({ from: '1970-01-01', price: satangToDecimal(oldPrice), max_slots: oldSlots });
      const from = nextCycleStart(g, today);
      const entry = { from, price: satangToDecimal(newPrice), max_slots: payload.max_slots };
      const i = hist.findIndex(h => h.from === from);
      if (i >= 0) hist[i] = entry; else hist.push(entry);
      hist.sort((a, b) => (a.from < b.from ? -1 : 1));
      g._pricing_history = hist;
    }

    // [C3 · ทางเลือก A] เปลี่ยนวันตัดรอบ/ประเภทรอบ → ตารางเดิมเดินต่อ + รอบเชื่อม pro-rata
    const newCycle = normalizeCycle(payload.billing_cycle);
    const yearly = newCycle === 'yearly';
    const dayChanged = billingDayOf(g) !== payload.billing_day || normalizeCycle(g._billing_cycle) !== newCycle
      || (yearly && !!payload.billing_date_full && payload.billing_date_full !== g.billing_date);
    if (dayChanged) {
      Object.assign(g, rescheduleCycles(g, today, {
        day: payload.billing_day, cycle: newCycle, chosenDate: yearly ? payload.billing_date_full : undefined,
      }));
      // แผนแจ้งออกที่คำนวณจากตารางเดิม → คำนวณใหม่ให้ตรงตารางใหม่
      const payments = read<Payment>('payment');
      for (const m of members) {
        if (m.group_id !== id || m.left_date || !m.leaving || !m._leave_at) continue;
        const oldWaived = m._waived_cycles?.slice(-1)[0];
        const plan = planLeave(g, m, userPayments(payments, id, m.user_id), m._leave_at);
        m._leave_effective = plan.effective;
        m._waived_cycles = [...(m._waived_cycles ?? []).filter(c => c !== oldWaived), ...(plan.waived ? [plan.waived] : [])];
      }
      write<Member>('member', members);
    }

    write<Group>('group', groups);
    return g;
  },

  async getGroup(id: string): Promise<GroupDetail | null> {
    runDailyJobs();
    return groupDetail(id);
  },

  /* ปิดกลุ่ม (soft) — สมาชิกทุกคนหลุด แต่ประวัติค่าใช้จ่ายยังอยู่ใน Dashboard */
  async deleteGroup(id: string): Promise<boolean> {
    const today = todayTH();
    const groups = read<Group>('group');
    const g = groups.find(x => x.group_id === id && x.user_id === me().user_id);
    if (!g) return false;
    g._closed_at = today;
    write<Group>('group', groups);
    const members = read<Member>('member');
    for (const m of members) if (m.group_id === id && !m.left_date) release(m, today, 'closed');
    write<Member>('member', members);
    return true;
  },

  async billingInfo(groupId: string) {
    const g = openGroup(groupId);
    if (!g) return null;
    const due = upcomingDue(g, todayTH());
    return {
      billing_date: g.billing_date,
      next_due: due.date,
      days_until: due.days,
      reminder: due.days === 0 ? 'due_today' as const : due.days === 3 ? 'due_in_3days' as const : null,
    };
  },

  async approvePayment(paymentId: string): Promise<ApproveResult> {
    const p = read<Payment>('payment').find(x => x.payment_id === paymentId);
    if (!p) return 'notfound';
    if (!isHostOf(p.group_id)) return 'forbidden';
    return internal.approvePayment(paymentId);
  },

  async rejectPayment(paymentId: string, reason: string): Promise<RejectResult> {
    const p = read<Payment>('payment').find(x => x.payment_id === paymentId);
    if (!p) return 'notfound';
    if (!isHostOf(p.group_id)) return 'forbidden';
    return internal.rejectPayment(paymentId, reason);
  },

  /* [B5] Host แจ้งเตือนให้รีบจ่าย (ของจริง: backend ส่ง LINE push message) */
  async remindMember(groupId: string, userId: string): Promise<boolean> {
    if (!isHostOf(groupId)) return false;
    const members = read<Member>('member');
    const m = members.find(x => x.group_id === groupId && x.user_id === userId && !x.left_date && x.role === 'Member');
    if (!m) return false;
    m._reminded_at = nowStamp();
    write<Member>('member', members);
    return true;
  },

  /* ---------------- เข้าร่วมกลุ่ม ---------------- */
  async findGroupByCode(code: string): Promise<Group | null> {
    runDailyJobs();
    const norm = code.replace(/[#\s-]/g, '').toUpperCase();
    if (!norm) return null;
    return read<Group>('group').find(x => isOpen(x) && x.invite_code.replace(/-/g, '').toUpperCase() === norm) ?? null;
  },
  async getGroupPreview(groupId: string) { return openGroup(groupId); },
  async memberJoinStatus(groupId: string) { runDailyJobs(); return joinStatus(groupId); },
  async memberQuote(groupId: string) {
    const g = openGroup(groupId);
    return g ? memberQuote(g, todayTH()) : null;
  },

  /* ส่งคำขอ + สลิปแรกเข้า → Pending (จองที่นั่งทันที) */
  async joinGroupWithSlip(groupId: string, slip: Blob): Promise<JoinResult> {
    runDailyJobs();
    const pre = joinStatus(groupId);
    if (pre !== 'ok') return pre;
    if (!slip || slip.size === 0) return 'noslip';
    const slipUrl = await blobToDataUrl(slip);
    if (!slipUrl) return 'noslip';
    const g = openGroup(groupId)!;
    const today = todayTH();
    const members = read<Member>('member');
    members.push({ member_id: uuid(), group_id: groupId, user_id: me().user_id,
      joined_date: today, role: 'Member', status: 'Pending', left_date: null, approved_at: null });
    write<Member>('member', members);
    const q = memberQuote(g, today);
    const payments = read<Payment>('payment');
    payments.push({ payment_id: uuid(), group_id: groupId, user_id: me().user_id,
      amount: q.totalDue.toFixed(2), slip_url: slipUrl, status: 'Waiting', submitted_at: nowStamp(),
      _kind: 'join', _cycle: currentCycleStart(g, today) ?? today });
    write<Payment>('payment', payments);
    return 'ok';
  },

  /* ---------------- สมาชิก ---------------- */
  async getMemberGroups(): Promise<MemberGroupRow[]> {
    runDailyJobs();
    const today = todayTH();
    const members = read<Member>('member');
    const payments = read<Payment>('payment');
    const rows: MemberGroupRow[] = [];
    for (const g of read<Group>('group').filter(isOpen)) {
      const mine = members.find(m => m.group_id === g.group_id && m.user_id === me().user_id && m.role === 'Member' && !m.left_date);
      if (!mine) continue;
      const bill = memberBillStatus(g, mine, userPayments(payments, g.group_id, me().user_id), today);
      const info = priceInfo(g, today);
      const state: MemberCardState =
        bill.phase === 'pending' ? (bill.slip === 'Rejected' ? 'rejected' : 'pending')
          : bill.phase === 'overdue' ? 'overdue'
            : bill.phase === 'due' ? 'due'
              : mine.leaving ? 'leaving' : 'joined';
      const dt = bill.daysUntilDue === null ? null
        : bill.phase === 'overdue' ? { text: `ค้างชำระ ${bill.daysLate} วัน`, urgent: true }
          : dueText(bill.daysUntilDue);
      rows.push({
        group_id: g.group_id, service_name: g.service_name, category: g.category,
        billing_cycle: normalizeCycle(g._billing_cycle),
        fullPrice: info.now, slots: info.slotsNow, share: info.share,
        memberCount: seatsUsedOf(members, g.group_id), max_slots: g.max_slots,
        status: mine.status, state, bill,
        dueText: dt?.text ?? (mine.leaving && bill.leaveEffective ? 'ไม่มีรอบที่ต้องชำระแล้ว' : '-'),
        dueUrgent: dt?.urgent ?? false,
      });
    }
    return rows;
  },

  async getMyMembership(groupId: string): Promise<MyMembershipView> {
    runDailyJobs();
    const uid = me().user_id;
    const today = todayTH();
    const rows = read<Member>('member').filter(x => x.group_id === groupId && x.user_id === uid);
    const cur = rows.find(r => !r.left_date) ?? null;
    const g = openGroup(groupId);
    const payments = userPayments(read<Payment>('payment'), groupId, uid);

    let ended: MyMembershipView['ended'] = null;
    if (!cur) {
      const last = rows.filter(r => r.left_date).sort((a, b) => ((a.left_date ?? '') < (b.left_date ?? '') ? 1 : -1))[0];
      if (last?.left_date) ended = { reason: last._removed_reason ?? 'left', date: last.left_date, depositForfeited: last.deposit_status === 'FORFEITED' };
    }
    const latest = payments[0];
    // [Y1] รายปี: ยืนยันต่ออายุ
    const rn = cur && g ? renewNeeded(g, cur, today) : null;
    const yearly = !!g && isYearly(g._billing_cycle);
    const nextRenewal = cur && g && yearly ? nextCycleStart(g, today) : null;
    return {
      group: cur && g ? groupDetail(groupId) : null,
      bill: cur && g ? memberBillStatus(g, cur, payments, today) : null,
      ended,
      reminder: cur?._reminded_at ?? null,
      latestSlip: latest && latest.slip_url ? latest.slip_url : null,
      canCancelLeave: !!cur && !!g && leaveCancellable(g, cur, today),
      renew: rn && rn.phase === 'open' && g ? { renewal: rn.renewal, close: rn.close, amount: shareAt(g, rn.renewal) } : null,
      renewConfirmed: nextRenewal && cur?._renew_confirmed === nextRenewal ? nextRenewal : null,
      autoLeft: yearly && !!cur?.leaving && !!cur._leave_at && !!cur._leave_effective
        && cur._leave_at > addDays(cur._leave_effective, -RENEW_CLOSE_BEFORE_DAYS),
    };
  },

  async submitMemberSlip(groupId: string, slip: Blob): Promise<SubmitSlipResult> {
    runDailyJobs();
    return internal.submitSlip(groupId, me().user_id, slip);
  },

  /* ยกเลิกสลิปที่ยังรอตรวจ (เพื่อเปลี่ยนรูป) — ลบเฉพาะใบ Waiting ล่าสุดของฉัน */
  async cancelSlip(groupId: string): Promise<boolean> {
    const payments = read<Payment>('payment');
    const latest = userPayments(payments, groupId, me().user_id)[0];
    if (!latest || latest.status !== 'Waiting') return false;
    write<Payment>('payment', payments.filter(p => p.payment_id !== latest.payment_id));
    return true;
  },

  /* ยกเลิกคำขอเข้ากลุ่ม (ยังไม่อนุมัติ) → ปล่อยที่นั่ง */
  async cancelJoin(groupId: string): Promise<boolean> {
    const members = read<Member>('member');
    const mine = members.find(m => m.group_id === groupId && m.user_id === me().user_id && !m.left_date);
    if (!mine || mine.status !== 'Pending') return false;
    release(mine, todayTH(), 'cancelled');
    write<Member>('member', members);
    return true;
  },

  async requestLeave(groupId: string) {
    return internal.requestLeave(groupId, me().user_id);
  },

  /* [Y1] รายปี: ยืนยันอยู่ต่อรอบต่ออายุถัดไป (เฉพาะในช่วงยืนยัน) */
  async confirmRenew(groupId: string): Promise<boolean> {
    runDailyJobs();
    const members = read<Member>('member');
    const m = members.find(x => x.group_id === groupId && x.user_id === me().user_id && !x.left_date);
    const g = openGroup(groupId);
    if (!m || !g) return false;
    const rn = renewNeeded(g, m, todayTH());
    if (!rn || rn.phase !== 'open') return false;
    m._renew_confirmed = rn.renewal;
    write<Member>('member', members);
    return true;
  },

  /* ยกเลิกการแจ้งออก — ภายใน 7 วันนับจากวันแจ้ง (กลับเป็นสมาชิกปกติ จ่ายรอบบิลตามปกติ) */
  async cancelLeave(groupId: string): Promise<CancelLeaveResult> {
    const members = read<Member>('member');
    const m = members.find(x => x.group_id === groupId && x.user_id === me().user_id && !x.left_date);
    if (!m || !m.leaving) return 'not_leaving';
    const g0 = openGroup(groupId);
    if (!g0 || !leaveCancellable(g0, m, todayTH())) return 'expired';
    const waived = (m._waived_cycles ?? []).slice(-1)[0];
    m.leaving = false;
    delete m._leave_effective; delete m._leave_at;
    if (waived) m._waived_cycles = (m._waived_cycles ?? []).filter(c => c !== waived);
    if (m.deposit_status === 'USED') m.deposit_status = 'HELD';   // รอบที่ใช้เงินประกันถูกยกเลิก → เงินประกันกลับมาวางไว้
    write<Member>('member', members);
    return 'ok';
  },

  /* ---------------- รายจ่ายส่วนตัว ---------------- */
  async getMySubscriptions() {
    return read<Subscription>('subscription').filter(s => s.user_id === me().user_id && !s.end_date);
  },
  async getSubscription(subId: string) {
    return read<Subscription>('subscription').find(s => s.sub_id === subId && s.user_id === me().user_id) ?? null;
  },
  async addSubscription(input: SubscriptionInput): Promise<Subscription> {
    const today = todayTH();
    const subs = read<Subscription>('subscription');
    const cycle = normalizeCycle(input._billing_cycle);
    const sub: Subscription = {
      sub_id: uuid(), user_id: me().user_id, service_name: input.service_name.trim(),
      price: satangToDecimal(toSatang(input.price)), category: input.category,
      _billing_cycle: cycle, _billing_day: input._billing_day, _cycle_history: [],
      billing_date: subAnchor(today, { ...input, _billing_cycle: cycle }), end_date: null,
    };
    subs.push(sub); write<Subscription>('subscription', subs);
    return sub;
  },
  async updateSubscription(subId: string, input: SubscriptionInput): Promise<Subscription | null> {
    const subs = read<Subscription>('subscription');
    const s = subs.find(x => x.sub_id === subId && x.user_id === me().user_id && !x.end_date);
    if (!s) return null;
    const cycle = normalizeCycle(input._billing_cycle);
    const dayChanged = input._billing_day !== billingDayOf(s) || cycle !== normalizeCycle(s._billing_cycle)
      || (cycle === 'yearly' && !!input.billing_date && input.billing_date !== s.billing_date);
    s.service_name = input.service_name.trim();
    s.price = satangToDecimal(toSatang(input.price));
    s.category = input.category;
    // [C3] ไม่รีเซ็ต anchor ทิ้ง (เดิมยอดย้อนหลังใน Dashboard หายหมด) — ใช้ตารางหลายช่วงแบบเดียวกับกลุ่ม
    if (dayChanged) Object.assign(s, rescheduleCycles(s, todayTH(), { day: input._billing_day, cycle, chosenDate: input.billing_date }));
    write<Subscription>('subscription', subs);
    return s;
  },
  async endSubscription(subId: string): Promise<boolean> {
    const subs = read<Subscription>('subscription');
    const s = subs.find(x => x.sub_id === subId && x.user_id === me().user_id && !x.end_date);
    if (!s) return false;
    s.end_date = todayTH();
    write<Subscription>('subscription', subs);
    return true;
  },
  async markSubscriptionPaid(subId: string): Promise<Subscription | null> {
    const subs = read<Subscription>('subscription');
    const s = subs.find(x => x.sub_id === subId && x.user_id === me().user_id && !x.end_date);
    if (!s) return null;
    const today = todayTH();
    if (soloPayStatus(s, today).state === 'unpaid') { s.paid_through = today; write<Subscription>('subscription', subs); }
    return s;
  },
  async unmarkSubscriptionPaid(subId: string): Promise<Subscription | null> {
    const subs = read<Subscription>('subscription');
    const s = subs.find(x => x.sub_id === subId && x.user_id === me().user_id && !x.end_date);
    if (!s) return null;
    const today = todayTH();
    const cur = currentCycleStart(s, today);
    if (cur && soloPayStatus(s, today).state === 'paid') { s.paid_through = addDays(cur, -1); write<Subscription>('subscription', subs); }
    return s;
  },

  /* ---------------- Dashboard [C1] ---------------- */
  async getDashboard(year?: number): Promise<DashboardData> {
    runDailyJobs();
    const today = todayTH();
    const nowIdx = monthIndex(today);
    const y = year ?? parts(today).y;
    const lastIdx = Math.min(y * 12 + 11, nowIdx);
    const from = monthStartOf(Math.min(nowIdx - 1, y * 12));
    // [S3] นับเฉพาะยอดที่ถึงวันแล้ว (รอบที่ยังไม่ถึงไม่นับ กันผู้ใช้งง)
    const to = today;
    const charges = myCharges(from, to);

    const month: Record<Category, number> = { Entertainment: 0, Music: 0, Productivity: 0, Other: 0 };
    let monthS = 0, prevS = 0, yearS = 0;
    for (const { c, category } of charges) {
      const idx = monthIndex(c.date);
      const s = toSatang(c.amount);
      if (idx === nowIdx) { month[category] += s; monthS += s; }
      if (idx === nowIdx - 1) prevS += s;
      if (idx >= y * 12 && idx <= lastIdx) yearS += s;
    }

    // ภาระเฉลี่ยต่อเดือนของรายการที่ใช้งานอยู่ (รายปี ÷ 12) — ใช้ในหน้า "บริการ"
    let avgS = 0;
    const uid = me().user_id;
    const groups = read<Group>('group');
    for (const m of read<Member>('member').filter(x => x.user_id === uid && !x.left_date && x.status === 'Active')) {
      const g = groups.find(x => x.group_id === m.group_id && isOpen(x));
      if (!g) continue;
      const sh = sharesAt(g, today);
      avgS += Math.round((m.role === 'Host' ? sh.host : sh.member) / cycleMonths(g._billing_cycle));
    }
    for (const s of read<Subscription>('subscription').filter(x => x.user_id === uid && !x.end_date)) {
      avgS += Math.round(toSatang(s.price) / cycleMonths(s._billing_cycle));
    }

    const byCategory = CATEGORY_ORDER.map(c => ({
      category: c, label: CATEGORY_LABEL[c], amount: fromSatang(month[c]),
      percent: monthS > 0 ? Math.round((month[c] / monthS) * 100) : 0,
    }));
    return {
      monthTotal: fromSatang(monthS), yearTotal: fromSatang(yearS), prevMonthTotal: fromSatang(prevS),
      monthlyAverage: fromSatang(avgS), byCategory,
    };
  },

  async getSpendingHistory(): Promise<{ month: string; total: number }[]> {
    runDailyJobs();
    const today = todayTH();
    const nowIdx = monthIndex(today);
    const totals = bucketByMonth(myCharges(monthStartOf(nowIdx - 5), today).map(x => x.c)); // [S3] ถึงวันนี้
    const out: { month: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const idx = nowIdx - i;
      out.push({ month: TH_MON[((idx % 12) + 12) % 12], total: Math.round(totals.get(idx) ?? 0) });
    }
    return out;
  },

  /** [D2] เหมือน backend getSpendingTrend */
  async getSpendingTrend(mode: TrendMode): Promise<SpendingTrend> {
    runDailyJobs();
    const today = todayTH();
    const { from, to } = trendRange(mode, today);
    return buildTrend(myCharges(from, to), today, mode);
  },
};

/** ผู้ใช้จำลองตอนไม่มี LIFF (npm run dev) */
export const DEV_PROFILE: LineProfile = { userId: 'Ume000000', displayName: 'ฉัน' };
