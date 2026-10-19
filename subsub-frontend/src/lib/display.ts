/* =====================================================================
   SubSub · ข้อความ/ป้ายที่ใช้แสดงผล (ไม่ขึ้นกับแหล่งข้อมูล) · lib/display.ts
   ---------------------------------------------------------------------
   แยกออกจาก db.ts เดิม เพื่อให้ใช้ได้ทั้งตอนใช้ localStorage และ Backend จริง
   ===================================================================== */
import type { Category, MemberWithDetail, UiStatus } from '../shared/types';
import { isYearly, type SoloPay } from '../shared/billing';

/* หมวดหมู่ (อังกฤษใน DB) → label ไทย */
export const CATEGORY_LABEL: Record<Category, string> = {
  Entertainment: 'บันเทิง',
  Music: 'เพลง',
  Productivity: 'ทำงาน',
  Other: 'อื่น ๆ',
};

/** หน่วยของราคาตามรอบบิล [C1] — 'เดือน' / 'ปี' */
export const cycleUnit = (cycle?: string): string => (isYearly(cycle) ? 'ปี' : 'เดือน');

/* สถานะสำหรับหน้า Host (map จาก BillStatus ตัวเดียวกับฝั่ง Member) [B5] */
export function deriveStatus(m: MemberWithDetail): UiStatus {
  const b = m.bill;
  if (b.slip === 'Waiting' && b.phase !== 'settled') return 'review';
  if (b.phase === 'overdue') return 'overdue';
  if (b.phase === 'due') return b.slip === 'Rejected' ? 'rejected' : 'unpaid';
  if (b.phase === 'window') return b.slip === 'Rejected' ? 'rejected' : 'upcoming';
  if (b.phase === 'leaving' || m.leaving) return 'leaving';
  return 'paid';
}

/* [S1] ป้ายสถานะรายการเดี่ยว — วันครบกำหนดยังไม่จ่าย → ยังไม่จ่าย · เลยกำหนด → ค้างชำระ วันที่ n */
export const soloBadge = (p: SoloPay): { cls: string; text: string } | null =>
  p.state === 'unpaid'
    ? (p.days === 0
        ? { cls: 'gbadge-wait', text: 'ยังไม่จ่าย' }
        : { cls: 'gbadge-overdue', text: `ค้างชำระ วันที่ ${p.days}` + (p.rounds > 1 ? ` · ${p.rounds} รอบ` : '') })
    : p.state === 'paid' ? { cls: 'gbadge-active', text: 'จ่ายแล้ว' } : null;

/** [S2] วันตัดรอบใหม่ที่โฮสต์ตั้งไว้ (มีผลรอบถัดไป) → ข้อความแจ้ง หรือ null ถ้าไม่มี */
export function scheduleChangeText(
  g: { billing_date: string; _billing_day?: number; _billing_cycle?: string; _cycle_history?: { until: string | null }[] },
  today: string, fmt: (iso: string) => string,
): string | null {
  const lastUntil = (g._cycle_history ?? []).reduce<string | null>((a, s) => (s.until && (!a || s.until > a) ? s.until : a), null);
  if (!(g.billing_date > today && lastUntil === g.billing_date)) return null;
  return isYearly(g._billing_cycle)
    ? `รอบบิลใหม่เริ่ม ${fmt(g.billing_date)}`
    : `วันตัดรอบเปลี่ยนเป็นทุกวันที่ ${g._billing_day ?? Number(g.billing_date.slice(8, 10))} · เริ่ม ${fmt(g.billing_date)}`;
}
