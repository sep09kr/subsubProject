/* =====================================================================
   SubSub · กฎรอบบิล / ค้างชำระ / ราคา · shared/billing.ts
   ---------------------------------------------------------------------
   Pure functions ล้วน (ไม่อ่าน localStorage, ไม่อ่านนาฬิกาเอง — รับ today เข้ามา)
   → frontend และ backend (NestJS) ใช้ไฟล์นี้ไฟล์เดียวกัน กฎจึงตรงกันเสมอ

   นิยาม "รอบบิล" (cycle) — ตัวอย่างตัดรอบวันที่ 20:
     รอบเริ่ม 20 ม.ค. ครอบคลุม 20 ม.ค. – 19 ก.พ.  (รอบถัดไปเริ่ม 20 ก.พ.)
     วันเริ่มรอบ = วันครบกำหนดชำระของรอบนั้น (D0)

   ตารางรอบบิลแบบหลายช่วง [C3 · ทางเลือก A]:
     เมื่อโฮสต์เปลี่ยนวันตัดรอบ ตารางเดิมยังเดินต่อจนถึงวันเริ่มตารางใหม่
     รอบสุดท้ายของตารางเดิมที่ถูกตัดสั้น = "รอบเชื่อม" คิดเงินตามสัดส่วนวัน
     → ไม่มีช่วงเวลาที่ไม่มีใครจ่าย (เดิมโฮสต์ต้องแบกเอง) และไม่มีหนี้รอบปัจจุบันหายไป

   Timeline การชำระ 1 รอบ:                                         [B2/B3]
     D-3 … D-1  ช่วงจ่ายล่วงหน้า (phase 'window')   — อัปโหลดได้
     D0  … D+4  ถึงกำหนด ยังไม่จ่าย (phase 'due')    — อัปโหลดได้
     D+5 … D+9  ค้างชำระ (phase 'overdue')          — อัปโหลดได้ + นับถอยหลัง 5…1
     D+10       ถูกนำออกอัตโนมัติ (slot ว่าง, ยึดเงินประกัน)
     * ถ้าโฮสต์อนุมัติเข้ากลุ่ม "หลัง" วันเริ่มรอบ → D0 ของรอบนั้น = วันที่อนุมัติ [C2]
   ===================================================================== */
import type { Group, Member, Payment, BillStatus, ISODate, CycleSegment, BillingCycleKind, Category } from './types.ts';
import { addDays, addMonthsKeepDay, diffDays, makeDate, monthIndex, monthStartOf, monthEndOf, parts, toISODateTH } from './date.ts';
import { toSatang, fromSatang, splitShare, prorate, round2, type Satang } from './money.ts';

export { round2 };

export const UPLOAD_OPEN_BEFORE_DAYS = 3;   // [B3] เปิดให้ส่งสลิปล่วงหน้า 3 วัน
export const OVERDUE_AFTER_DAYS = 5;        // [B2] เลยกำหนด 5 วัน → "ค้างชำระ"
export const KICK_AFTER_DAYS = 10;          // [B2] เลยกำหนด 10 วัน → นำออกอัตโนมัติ
export const LEAVE_CANCEL_WINDOW_DAYS = 7;  // ยกเลิกการแจ้งออกได้ภายใน 7 วันนับจากวันแจ้ง

/* =====================================================================
   ตารางรอบบิล
   ===================================================================== */

/** จำนวนเดือนต่อรอบ — ระบบรองรับเฉพาะ monthly / yearly */
export function cycleMonths(cycle?: string): number {
  return (cycle ?? '').toLowerCase().startsWith('year') ? 12 : 1;
}
export const isYearly = (cycle?: string): boolean => cycleMonths(cycle) === 12;
export const normalizeCycle = (cycle?: string): BillingCycleKind => (isYearly(cycle) ? 'yearly' : 'monthly');

/** ข้อมูลขั้นต่ำที่ใช้คำนวณรอบ (ใช้ได้ทั้ง Group และ Subscription) */
export interface CycleSource {
  billing_date: string;      // anchor ของตารางปัจจุบัน
  _billing_day?: number;
  _billing_cycle?: string;
  _cycle_history?: CycleSegment[];
}

export const billingDayOf = (s: CycleSource): number => s._billing_day ?? parts(s.billing_date).d;

/** [B7] วันเริ่มรอบบิลแรก = "วันที่ที่เลือก" ครั้งแรกที่ ≥ วันอ้างอิง */
export function firstBillingDate(createdISO: ISODate, billingDay: number): ISODate {
  const c = parts(createdISO);
  const cand = makeDate(c.y, c.m, billingDay);
  return cand >= createdISO ? cand : makeDate(c.y, c.m + 1, billingDay);
}

/** [B7] รอบรายปี: วันที่ที่เลือก → เลื่อนทีละ 12 เดือนจนถึง ≥ วันอ้างอิง */
export function firstYearlyDate(createdISO: ISODate, chosenISO: ISODate): ISODate {
  const day = parts(chosenISO).d;
  let d = chosenISO, guard = 0;
  while (d < createdISO && guard++ < 200) d = addMonthsKeepDay(d, 12, day);
  return d;
}

/* ---------- ช่วงตาราง (segment) ---------- */
interface Seg { anchor: ISODate; day: number; months: number; until: ISODate | null }
const MAX_CYCLES = 2400;

function segmentsOf(s: CycleSource): Seg[] {
  const hist = [...(s._cycle_history ?? [])]
    .sort((a, b) => (a.anchor < b.anchor ? -1 : 1))
    .map(h => ({ anchor: h.anchor, day: h.day, months: cycleMonths(h.cycle), until: h.until }));
  return [...hist, { anchor: s.billing_date, day: billingDayOf(s), months: cycleMonths(s._billing_cycle), until: null }];
}
const segStart = (g: Seg, k: number): ISODate => addMonthsKeepDay(g.anchor, k * g.months, g.day);
function segCount(g: Seg): number {
  if (g.until === null) return Infinity;
  let k = 0;
  while (k < MAX_CYCLES && segStart(g, k) < g.until) k++;
  return k;
}
function segIndexAt(g: Seg, date: ISODate): number {
  if (date < g.anchor) return -1;
  let n = Math.max(0, Math.floor((monthIndex(date) - monthIndex(g.anchor)) / g.months));
  while (segStart(g, n + 1) <= date) n++;
  while (n > 0 && segStart(g, n) > date) n--;
  return n;
}

/** ตำแหน่งของรอบที่ n (global) */
function locate(s: CycleSource, n: number): { seg: Seg; k: number } {
  let base = 0;
  const segs = segmentsOf(s);
  for (const seg of segs) {
    const c = segCount(seg);
    if (n - base < c) return { seg, k: n - base };
    base += c;
  }
  const last = segs[segs.length - 1];
  return { seg: last, k: n - base };
}

/** วันเริ่มรอบที่ n (n = 0 คือรอบแรกสุดของกลุ่ม) — คำนวณจาก anchor ทุกครั้ง จึงไม่มีการไหลของวันที่ */
export function cycleStart(s: CycleSource, n: number): ISODate {
  const { seg, k } = locate(s, Math.max(0, n));
  return segStart(seg, k);
}

/** ช่วงของรอบที่ n: end = วันเริ่มรอบถัดไปจริง, naturalEnd = วันสิ้นสุดถ้าไม่ถูกตัด (ใช้คิดสัดส่วน) */
export function cycleInfo(s: CycleSource, n: number): { start: ISODate; end: ISODate; naturalEnd: ISODate; partial: boolean } {
  const { seg, k } = locate(s, Math.max(0, n));
  const start = segStart(seg, k);
  const naturalEnd = segStart(seg, k + 1);
  const end = seg.until !== null && naturalEnd > seg.until ? seg.until : naturalEnd;
  return { start, end, naturalEnd, partial: end < naturalEnd };
}

/** ดัชนีรอบที่ครอบคลุมวันที่ date (-1 = ก่อนรอบแรก) */
export function cycleIndexAt(s: CycleSource, date: ISODate): number {
  let base = 0;
  for (const seg of segmentsOf(s)) {
    if (seg.until !== null && date >= seg.until) { base += segCount(seg); continue; }
    const i = segIndexAt(seg, date);
    return i < 0 ? base - 1 : base + i;
  }
  return base - 1;
}

/** วันเริ่มรอบปัจจุบัน (null = ยังไม่ถึงรอบแรก) */
export function currentCycleStart(s: CycleSource, date: ISODate): ISODate | null {
  const i = cycleIndexAt(s, date);
  return i < 0 ? null : cycleStart(s, i);
}

/** วันเริ่มรอบถัดไป (> date เสมอ) */
export function nextCycleStart(s: CycleSource, date: ISODate): ISODate {
  return cycleStart(s, cycleIndexAt(s, date) + 1);
}

/** วันเริ่มรอบทั้งหมดในช่วง [from, to] (รวมปลายทั้งสองข้าง) */
export function cycleStartsBetween(s: CycleSource, from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  let n = Math.max(0, cycleIndexAt(s, from));
  for (let guard = 0; guard < MAX_CYCLES; guard++, n++) {
    const d = cycleStart(s, n);
    if (d > to) break;
    if (d >= from) out.push(d);
  }
  return out;
}

/** สัดส่วนของรอบที่เริ่มวัน start (1 = เต็มรอบ, < 1 = รอบเชื่อมที่ถูกตัดสั้น) */
export function cycleFraction(s: CycleSource, start: ISODate): { num: number; den: number } {
  const n = cycleIndexAt(s, start);
  if (n < 0) return { num: 1, den: 1 };
  const info = cycleInfo(s, n);
  if (!info.partial) return { num: 1, den: 1 };
  return { num: diffDays(info.start, info.end), den: Math.max(1, diffDays(info.start, info.naturalEnd)) };
}

/** วันครบกำหนดที่ใกล้ที่สุด: วันนี้ถ้าวันนี้เป็นวันตัดรอบ ไม่งั้นรอบถัดไป */
export function upcomingDue(s: CycleSource, date: ISODate): { date: ISODate; days: number } {
  const cur = currentCycleStart(s, date);
  if (cur === date) return { date, days: 0 };
  const nx = nextCycleStart(s, date);
  return { date: nx, days: diffDays(date, nx) };
}

/** [S1] สถานะจ่ายของรายการเดี่ยว — paid_through: รอบที่เริ่มก่อนหรือตรงวันนี้ถือว่าจ่ายแล้ว
    unpaid: days 0 = ครบกำหนดวันนี้ (ยังไม่จ่าย), n ≥ 1 = ค้างชำระวันที่ n นับจากรอบแรกที่ยังไม่จ่าย
            rounds = จำนวนรอบที่ค้าง (ขึ้นรอบใหม่แล้วยังไม่จ่าย → นับวันต่อ + รอบเพิ่ม) */
export type SoloPay =
  | { state: 'none'; due: ISODate }
  | { state: 'paid'; due: ISODate }
  | { state: 'unpaid'; since: ISODate; days: number; rounds: number };
export function soloPayStatus(s: CycleSource & { paid_through?: string | null }, today: ISODate): SoloPay {
  const cur = currentCycleStart(s, today);
  if (cur === null) return { state: 'none', due: nextCycleStart(s, today) };
  const since = s.paid_through ? nextCycleStart(s, s.paid_through) : cycleStart(s, 0);
  if (since > today) return { state: 'paid', due: nextCycleStart(s, today) };
  return { state: 'unpaid', since, days: diffDays(since, today), rounds: cycleStartsBetween(s, since, today).length };
}

/** [C3] เปลี่ยนวันตัดรอบ/ประเภทรอบ — คืนค่าตารางใหม่ (ไม่แก้ object เดิม)
    ตารางเดิมเดินต่อจนถึง anchor ใหม่ (anchor ใหม่ = วันที่เลือกครั้งแรกที่ ≥ วันเริ่มรอบถัดไปของตารางเดิม)
    รอบสุดท้ายของตารางเดิมที่สั้นกว่าปกติ = รอบเชื่อม (pro-rata)
    * ใช้กติกาเดียวแม้ยังไม่ถึงรอบแรก เพราะสมาชิกที่เข้ามาก่อนจ่ายแรกเข้าถึง "วันเริ่มรอบแรกเดิม" ไปแล้ว */
export function rescheduleCycles(
  s: CycleSource, today: ISODate,
  next: { day: number; cycle: BillingCycleKind; chosenDate?: ISODate },
): Pick<CycleSource, 'billing_date' | '_billing_day' | '_billing_cycle' | '_cycle_history'> {
  const anchorFrom = (from: ISODate) =>
    next.cycle === 'yearly' && next.chosenDate ? firstYearlyDate(from, next.chosenDate) : firstBillingDate(from, next.day);
  const hist = [...(s._cycle_history ?? [])].sort((a, b) => (a.anchor < b.anchor ? -1 : 1));
  const newAnchor = anchorFrom(nextCycleStart(s, today));
  if (s.billing_date < newAnchor) {
    hist.push({ anchor: s.billing_date, day: billingDayOf(s), cycle: normalizeCycle(s._billing_cycle), until: newAnchor });
  } else if (hist.length) {
    // ตารางปัจจุบันยังไม่เริ่มสักรอบ → ทิ้ง แล้วยืดตารางก่อนหน้าให้ต่อถึง anchor ใหม่
    hist[hist.length - 1] = { ...hist[hist.length - 1], until: newAnchor };
  }
  return { billing_date: newAnchor, _billing_day: next.day, _billing_cycle: next.cycle, _cycle_history: hist };
}

/** ข้อความ "ครบกำหนด" มาตรฐานเดียว */
export function dueText(days: number): { text: string; urgent: boolean; days: number } {
  if (days < 0) return { days, urgent: true, text: `เลยกำหนดชำระ ${Math.abs(days)} วัน` };
  if (days === 0) return { days, urgent: true, text: 'ครบกำหนดชำระวันนี้' };
  if (days < 30) return { days, urgent: days <= UPLOAD_OPEN_BEFORE_DAYS, text: `ครบกำหนด อีก ${days} วัน` };
  const mo = Math.floor(days / 30); const rem = days % 30;
  return { days, urgent: false, text: rem > 0 ? `ครบกำหนด อีก ${mo} เดือน ${rem} วัน` : `ครบกำหนด อีก ${mo} เดือน` };
}

/* =====================================================================
   ราคา (B12: มีผลตาม "รอบบิล" ไม่ใช่เดือนปฏิทิน) — คิดเป็นสตางค์ [M-money]
   ===================================================================== */

/** from แบบเก่า 'YYYY-MM' → 'YYYY-MM-01' */
export const normalizeFrom = (from: string): ISODate => (from.length === 7 ? from + '-01' : from);

/** ราคา/ช่องที่มีผล ณ วันที่ date */
export function pricingAt(g: Group, date: ISODate): { price: number; slots: number } {
  const hist = (g._pricing_history ?? [])
    .map(h => ({ ...h, from: normalizeFrom(h.from) }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  if (hist.length) {
    let chosen = hist[0];
    for (const h of hist) if (h.from <= date) chosen = h;
    return { price: fromSatang(toSatang(chosen.price)), slots: Math.max(1, chosen.max_slots) };
  }
  return { price: fromSatang(toSatang(g.total_price)), slots: Math.max(1, g.max_slots) };
}

/** ส่วนแบ่งต่อหัว (สตางค์) ณ วันที่ date — สมาชิก / โฮสต์ (โฮสต์รับเศษ) */
export function sharesAt(g: Group, date: ISODate): { member: Satang; host: Satang } {
  const p = pricingAt(g, date);
  return splitShare(toSatang(p.price), p.slots);
}

/** ส่วนแบ่งต่อหัวของสมาชิก (บาท) */
export const shareAt = (g: Group, date: ISODate): number => fromSatang(sharesAt(g, date).member);

/** ราคาตอนนี้ + ราคาที่ตั้งไว้ให้มีผลรอบถัดไป (ถ้ามี) */
export function priceInfo(g: Group, today: ISODate): {
  now: number; slotsNow: number; share: number; upcoming: { from: ISODate; price: number; slots: number } | null;
} {
  const cur = pricingAt(g, today);
  const future = (g._pricing_history ?? [])
    .map(h => ({ ...h, from: normalizeFrom(h.from) }))
    .filter(h => h.from > today)
    .sort((a, b) => (a.from < b.from ? -1 : 1))[0];
  return {
    now: cur.price, slotsNow: cur.slots, share: shareAt(g, today),
    upcoming: future ? { from: future.from, price: Number(future.price), slots: future.max_slots } : null,
  };
}

/** ยอดที่สมาชิกต้องจ่ายของรอบ start (รอบเชื่อม = คิดตามสัดส่วนวัน) */
export function cycleAmount(g: Group, start: ISODate): number {
  const f = cycleFraction(g, start);
  return fromSatang(prorate(sharesAt(g, start).member, f.num, f.den));
}

/** ยอดของโฮสต์ (ส่วนแบ่ง + เศษ) ของรอบ start */
export function hostCycleAmount(g: Group, start: ISODate): number {
  const f = cycleFraction(g, start);
  return fromSatang(prorate(sharesAt(g, start).host, f.num, f.den));
}

/* =====================================================================
   ยอดแรกเข้า (pro-rata)
   ===================================================================== */

export interface MemberQuote {
  share: number;         // ราคาหารต่อหัวเต็มรอบ
  deposit: number;       // เงินประกัน (รายเดือน = share, รายปี = 0)
  firstAmount: number;   // ค่าบริการรอบแรก (คิดตามสัดส่วนวันถ้าเข้ากลางรอบ)
  totalDue: number;
  fullPrice: number;
  slots: number;
  prorated: boolean;
  usedDays: number;
  daysInCycle: number;   // ความยาวรอบปกติ (วัน)
  nextDue: ISODate;      // วันเริ่มรอบถัดไป
}

/** เข้าตรงวันตัดรอบ = จ่ายเต็มส่วนแบ่ง, เข้ากลางรอบ = share × วันที่เหลือ ÷ วันในรอบ — บวกเงินประกัน */
export function memberQuote(g: Group, today: ISODate): MemberQuote {
  const p = pricingAt(g, today);
  const share = sharesAt(g, today).member;
  const deposit = isYearly(g._billing_cycle) ? 0 : share;   // รายปีไม่เก็บเงินประกัน
  const cur = cycleIndexAt(g, today);
  let nextDue: ISODate, len: number, used: number;
  if (cur < 0) {
    // ก่อนรอบแรกของกลุ่ม: คิดช่วงวันนี้ → วันเริ่มรอบแรก เทียบกับความยาวรอบปกติ
    nextDue = cycleStart(g, 0);
    const first = segmentsOf(g)[0];
    const prevStart = addMonthsKeepDay(nextDue, -first.months, first.day);
    len = Math.max(1, diffDays(prevStart, nextDue));
    used = Math.min(len, diffDays(today, nextDue));
  } else {
    const info = cycleInfo(g, cur);
    nextDue = info.end;
    len = Math.max(1, diffDays(info.start, info.naturalEnd));
    used = Math.min(len, diffDays(today, info.end));
  }
  const prorated = used < len;
  const first = prorated ? prorate(share, used, len) : share;
  return {
    share: fromSatang(share), deposit: fromSatang(deposit), firstAmount: fromSatang(first),
    totalDue: fromSatang(first + deposit), fullPrice: p.price, slots: p.slots,
    prorated, usedDays: used, daysInCycle: len, nextDue,
  };
}

/* =====================================================================
   สถานะการชำระของสมาชิก (หัวใจของ B2/B3/B4/B5)
   ===================================================================== */

/** รอบนี้สมาชิกต้องจ่ายไหม */
export function cycleRequired(m: Member, start: ISODate): boolean {
  if (start <= m.joined_date) return false;
  if (m._waived_cycles?.includes(start)) return false;
  if (m._leave_effective && start >= m._leave_effective) return false;
  return true;
}

export function paymentForCycle(payments: Payment[], start: ISODate): Payment | null {
  const list = payments.filter(p => p._kind !== 'join' && p._cycle === start)
    .sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1));
  return list.find(p => p.status === 'Verified') ?? list[0] ?? null;
}

export function joinPayment(payments: Payment[]): Payment | null {
  return payments.filter(p => p._kind === 'join')
    .sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1))[0] ?? null;
}

const EMPTY = (over: Partial<BillStatus>): BillStatus => ({
  phase: 'settled', slip: null, payment: null, target: null, dueDate: null, daysUntilDue: null,
  daysLate: 0, kickInDays: null, kickDate: null, canUpload: false, amount: 0, leaveEffective: null,
  ...over,
});

/** วันที่ (ไทย) ที่โฮสต์อนุมัติเข้ากลุ่ม หรือ null */
export const approvedDayOf = (m: Member): ISODate | null =>
  m.approved_at ? toISODateTH(new Date(m.approved_at)) : null;

/** สถานะการชำระของสมาชิก 1 คน ณ วันที่ today — ใช้ทั้งหน้า Host / Member / ระบบเตะอัตโนมัติ [B5] */
export function memberBillStatus(g: Group, m: Member, payments: Payment[], today: ISODate): BillStatus {
  const leaveEffective = m.leaving ? (m._leave_effective ?? null) : null;

  if (m.role === 'Host') return EMPTY({ phase: 'host' });

  if (m.status === 'Pending') {
    const p = joinPayment(payments);
    return EMPTY({
      phase: 'pending', slip: p?.status ?? null, payment: p,
      canUpload: !p || p.status === 'Rejected',
      amount: p ? Number(p.amount) : memberQuote(g, today).totalDue,
    });
  }

  /* 1) รอบที่ "ถึงกำหนดแล้วแต่ยังไม่ได้รับการยืนยัน" รอบแรกสุด */
  const approvedDay = approvedDayOf(m);
  const firstIdx = Math.max(0, cycleIndexAt(g, m.joined_date) + 1);
  const curIdx = cycleIndexAt(g, today);
  for (let i = firstIdx; i <= curIdx; i++) {
    const start = cycleStart(g, i);
    if (!cycleRequired(m, start)) continue;
    const p = paymentForCycle(payments, start);
    if (p?.status === 'Verified') continue;

    // [C2] รอบที่เริ่มก่อนโฮสต์อนุมัติ: นับวันครบกำหนดจากวันที่อนุมัติ (ก่อนหน้านั้นสมาชิกส่งสลิปรอบนี้ไม่ได้)
    const due = approvedDay && approvedDay > start ? approvedDay : start;
    const late = Math.max(0, diffDays(due, today));
    let kickDate = addDays(due, KICK_AFTER_DAYS);
    if (p?.status === 'Rejected' && p.reviewed_at) {
      const grace = addDays(toISODateTH(new Date(p.reviewed_at)), 1);
      if (grace > kickDate) kickDate = grace;
    }
    const waiting = p?.status === 'Waiting';
    return EMPTY({
      phase: late >= OVERDUE_AFTER_DAYS ? 'overdue' : 'due',
      slip: p?.status ?? null, payment: p, target: start, dueDate: due,
      daysUntilDue: -late, daysLate: late,
      kickInDays: waiting ? null : Math.max(0, diffDays(today, kickDate)),
      kickDate: waiting ? null : kickDate,
      canUpload: !waiting,
      amount: cycleAmount(g, start),
      leaveEffective,
    });
  }

  /* 2) ไม่มีค้าง → ดูรอบถัดไป: อยู่ในช่วงจ่ายล่วงหน้า 3 วันไหม */
  const next = nextCycleStart(g, today);
  const until = diffDays(today, next);
  if (cycleRequired(m, next) && until <= UPLOAD_OPEN_BEFORE_DAYS) {
    const p = paymentForCycle(payments, next);
    if (p?.status !== 'Verified') {
      return EMPTY({
        phase: 'window', slip: p?.status ?? null, payment: p, target: next, dueDate: next,
        daysUntilDue: until, canUpload: p?.status !== 'Waiting',
        amount: cycleAmount(g, next), leaveEffective,
      });
    }
  }

  /* 3) จ่ายครบแล้ว */
  const lastVerified = payments.filter(p => p.status === 'Verified')
    .sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1))[0] ?? null;
  let due: ISODate | null = next;
  if (leaveEffective) {
    let n = next, guard = 0;
    while (!cycleRequired(m, n) && n < leaveEffective && guard++ < 24) n = nextCycleStart(g, n);
    due = cycleRequired(m, n) ? n : null;
  }
  return EMPTY({
    phase: m.leaving && !due ? 'leaving' : 'settled',
    slip: lastVerified ? 'Verified' : null, payment: lastVerified,
    dueDate: due, daysUntilDue: due ? diffDays(today, due) : null,
    amount: due ? cycleAmount(g, due) : 0, leaveEffective,
  });
}

/** [B9.2] แจ้งออก: จ่ายรอบปัจจุบันตามปกติ, รอบถัดไปใช้เงินประกัน, ออกจริงวันเริ่มรอบถัดจากนั้น */
export function planLeave(g: Group, m: Member, payments: Payment[], today: ISODate): { waived: ISODate | null; effective: ISODate } {
  if (isYearly(g._billing_cycle)) {
    // [Y1] ยืนยันอยู่ต่อแล้วและเลยช่วงยืนยัน → ผูกพันรอบปีหน้าแล้ว ออกได้ตอนต่ออายุครั้งถัดไป
    const w = renewalWindow(g, today);
    if (w && m._renew_confirmed === w.renewal && today > w.close) return { waived: null, effective: nextCycleStart(g, w.renewal) };
    return { waived: null, effective: nextCycleStart(g, today) };
  }
  let waived = nextCycleStart(g, today);
  if (paymentForCycle(payments, waived)?.status === 'Verified') waived = nextCycleStart(g, waived);
  if (waived <= m.joined_date) waived = nextCycleStart(g, m.joined_date);
  return { waived, effective: nextCycleStart(g, waived) };
}

/* =====================================================================
   [Y1] รายปี: ยืนยันต่ออายุ (ไม่เก็บเงินประกัน)
   ช่วงยืนยัน = 39 → 32 วันก่อนวันต่ออายุ (รอบ 1 ม.ค. → 23–30 พ.ย.)
   ไม่ตอบจนปิดช่วง = แจ้งออกอัตโนมัติ ออกวันต่ออายุ (ยกเลิกไม่ได้ ต้องขอรหัสเข้าใหม่)
   ===================================================================== */
export const RENEW_OPEN_BEFORE_DAYS = 39;
export const RENEW_CLOSE_BEFORE_DAYS = 32;

/** ช่วงยืนยันของรอบต่ออายุถัดไป (null = ไม่ใช่กลุ่มรายปี) */
export function renewalWindow(g: Group, today: ISODate): { renewal: ISODate; open: ISODate; close: ISODate } | null {
  if (!isYearly(g._billing_cycle)) return null;
  const renewal = nextCycleStart(g, today);
  return { renewal, open: addDays(renewal, -RENEW_OPEN_BEFORE_DAYS), close: addDays(renewal, -RENEW_CLOSE_BEFORE_DAYS) };
}

/** สมาชิกคนนี้ต้องยืนยันต่ออายุไหม — phase 'open' = อยู่ในช่วงยืนยัน, 'closed' = เลยช่วงแล้วยังไม่ตอบ (→ แจ้งออกอัตโนมัติ) */
export function renewNeeded(
  g: Group, m: Member, today: ISODate,
): { renewal: ISODate; open: ISODate; close: ISODate; phase: 'open' | 'closed' } | null {
  const w = renewalWindow(g, today);
  if (!w || m.role === 'Host' || m.status !== 'Active' || m.left_date || m.leaving) return null;
  if (m.joined_date >= w.open) return null;           // เข้ากลุ่มช่วงยืนยันหรือหลังจากนั้น = ตั้งใจอยู่ต่อแล้ว
  if (m._renew_confirmed === w.renewal) return null;  // ยืนยันแล้ว
  if (today < w.open) return null;
  return { ...w, phase: today <= w.close ? 'open' : 'closed' };
}

/** ยกเลิกการแจ้งออกได้ไหม: ภายใน 7 วันหลังแจ้ง · รายปีต้องไม่เลยช่วงยืนยันของรอบที่จะออก */
export function leaveCancellable(g: Group, m: Member, today: ISODate): boolean {
  if (!m.leaving) return false;
  if (m._leave_at && diffDays(m._leave_at, today) > LEAVE_CANCEL_WINDOW_DAYS) return false;
  if (isYearly(g._billing_cycle) && m._leave_effective) {
    return today <= addDays(m._leave_effective, -RENEW_CLOSE_BEFORE_DAYS);
  }
  return true;
}

/* =====================================================================
   ยอดค่าใช้จ่ายจริงต่อเดือน (Dashboard) [C1]
   รายการ "ถูกเรียกเก็บ" เฉพาะวันที่มีรอบบิลเริ่ม → รายปีนับปีละครั้ง ไม่ใช่ทุกเดือน
   ===================================================================== */

export interface Charge { date: ISODate; amount: number }

/** ยอดที่ผู้ใช้ 1 คนจ่ายในกลุ่มนี้ ระหว่าง [from, to]
    joinFirstAmount = ค่าบริการแรกเข้าที่จ่ายจริง (ไม่รวมเงินประกัน) — ถ้าไม่ส่งมาจะคำนวณจากกฎปัจจุบัน */
export function memberCharges(g: Group, m: Member, from: ISODate, to: ISODate, joinFirstAmount?: number): Charge[] {
  const out: Charge[] = [];
  const endBefore = (d: ISODate) => (!m.left_date || d < m.left_date);
  if (m.role === 'Host') {
    for (const d of cycleStartsBetween(g, from, to)) {
      if (d >= m.joined_date && endBefore(d)) out.push({ date: d, amount: hostCycleAmount(g, d) });
    }
    return out;
  }
  if (m.status !== 'Active') return out;              // [H3] Pending/ยกเลิกคำขอ = ยังไม่มีค่าใช้จ่าย
  if (m.joined_date >= from && m.joined_date <= to) {
    out.push({ date: m.joined_date, amount: joinFirstAmount ?? memberQuote(g, m.joined_date).firstAmount });
  }
  for (const d of cycleStartsBetween(g, from, to)) {
    if (d <= m.joined_date || !endBefore(d)) continue;
    if (m._leave_effective && d >= m._leave_effective) continue;
    out.push({ date: d, amount: cycleAmount(g, d) });   // รอบที่ใช้เงินประกันจ่ายแทนก็นับ (เงินถูกใช้จริง)
  }
  return out;
}

/** ยอดของรายการเดี่ยวระหว่าง [from, to] */
export function subscriptionCharges(
  s: CycleSource & { price: string; end_date?: string | null; paid_through?: string | null }, from: ISODate, to: ISODate,
): Charge[] {
  const price = toSatang(s.price);
  return cycleStartsBetween(s, from, to)
    .filter(d => !s.end_date || d <= s.end_date)
    .filter(d => !!s.paid_through && d <= s.paid_through) // [S1] นับเฉพาะรอบที่กดจ่ายแล้ว
    .map(d => { const f = cycleFraction(s, d); return { date: d, amount: fromSatang(prorate(price, f.num, f.den)) }; });
}

/** รวมยอดตามเดือน: idx (ปี*12+เดือน0) → บาท */
export function bucketByMonth(charges: Charge[]): Map<number, number> {
  const map = new Map<number, number>();
  for (const c of charges) {
    const k = monthIndex(c.date);
    map.set(k, (map.get(k) ?? 0) + toSatang(c.amount));
  }
  for (const [k, v] of map) map.set(k, fromSatang(v));
  return map;
}

export { monthStartOf, monthEndOf };

/* =====================================================================
   [D2] แนวโน้มค่าใช้จ่ายแยกหมวด — โหมดรายเดือน (6 เดือน) / รายปี (3 ปี)
     current  = ช่วงปัจจุบันถึงวันนี้ (นับเฉพาะยอดที่ถึงวันแล้ว [S3])
     previous = ช่วงที่ใช้เทียบ
       รายเดือน: เดือนก่อนทั้งเดือน (ตรงกับป้ายเทียบเดือนก่อนเดิม)
       รายปี:   ปีก่อน ช่วงเดียวกัน (1 ม.ค. – วันเดียวกันของปีก่อน) → เทียบแฟร์
   รับ charges ที่คิดไว้แล้ว (memberCharges / subscriptionCharges) → pure function
   ===================================================================== */
export type TrendMode = 'monthly' | 'yearly';
export type CategoryAmounts = Record<Category, number>;
export interface TrendBucket { label: string; total: number; byCategory: CategoryAmounts }
export interface SpendingTrend { mode: TrendMode; buckets: TrendBucket[]; current: TrendBucket; previous: TrendBucket }

export const TREND_MONTHS = 6;
export const TREND_YEARS = 3;
export const TREND_CATEGORIES: Category[] = ['Entertainment', 'Music', 'Productivity', 'Other'];
const TREND_TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** ช่วงวันที่ต้องดึง charges มาให้ buildTrend */
export function trendRange(mode: TrendMode, today: ISODate): { from: ISODate; to: ISODate } {
  if (mode === 'monthly') return { from: monthStartOf(monthIndex(today) - (TREND_MONTHS - 1)), to: today };
  return { from: monthStartOf((parts(today).y - (TREND_YEARS - 1)) * 12), to: today };
}

export function buildTrend(
  charges: { c: Charge; category: Category }[],
  today: ISODate,
  mode: TrendMode,
): SpendingTrend {
  const zero = (): CategoryAmounts => ({ Entertainment: 0, Music: 0, Productivity: 0, Other: 0 });
  const t = parts(today);
  const nowIdx = monthIndex(today);
  const n = mode === 'monthly' ? TREND_MONTHS : TREND_YEARS;
  const sums: { label: string; s: CategoryAmounts }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    sums.push({
      label: mode === 'monthly' ? TREND_TH_MON[(((nowIdx - i) % 12) + 12) % 12] : String(t.y - i + 543),
      s: zero(),
    });
  }
  const prevSame = zero(); // รายปี: ปีก่อน ช่วงเดียวกัน (สตางค์)
  for (const { c, category } of charges) {
    if (c.date > today) continue;
    const p = parts(c.date);
    const s = toSatang(c.amount);
    const pos = mode === 'monthly' ? n - 1 - (nowIdx - monthIndex(c.date)) : n - 1 - (t.y - p.y);
    if (pos >= 0 && pos < n) sums[pos].s[category] += s;
    if (mode === 'yearly' && p.y === t.y - 1 && (p.m < t.m || (p.m === t.m && p.d <= t.d))) prevSame[category] += s;
  }
  const toBucket = (label: string, s: CategoryAmounts): TrendBucket => {
    const byCategory = zero();
    let tot = 0;
    for (const k of TREND_CATEGORIES) {
      byCategory[k] = fromSatang(s[k]);
      tot += s[k];
    }
    return { label, total: fromSatang(tot), byCategory };
  };
  const buckets = sums.map((x) => toBucket(x.label, x.s));
  return {
    mode,
    buckets,
    current: buckets[n - 1],
    previous: mode === 'monthly' ? buckets[n - 2] : toBucket(String(t.y - 1 + 543), prevSame),
  };
}
