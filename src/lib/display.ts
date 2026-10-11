/* =====================================================================
   SubSub · ข้อความ/ป้ายที่ใช้แสดงผล (ไม่ขึ้นกับแหล่งข้อมูล) · lib/display.ts
   ---------------------------------------------------------------------
   แยกออกจาก db.ts เดิม เพื่อให้ใช้ได้ทั้งตอนใช้ localStorage และ Backend จริง
   ===================================================================== */
import type { Category, MemberWithDetail, UiStatus } from '../shared/types';
import { isYearly } from '../shared/billing';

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
