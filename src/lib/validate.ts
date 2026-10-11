/* =====================================================================
   SubSub · ตรวจค่าจากฟอร์ม · lib/validate.ts                        [H8]
   ---------------------------------------------------------------------
   เดิม Number('2.5') >= 2 ผ่าน → max_slots = 2.5 / billing_day = 15.5 บันทึกได้
   และ min/max ของ <input> บังคับแค่ใน UI (พิมพ์เกินได้)
   ===================================================================== */

/** จำนวนเต็มในช่วง [lo, hi] จากข้อความในช่องกรอก */
export function intInRange(raw: string, lo: number, hi: number): boolean {
  if (!/^\s*\d+\s*$/.test(raw)) return false;
  const n = Number(raw);
  return Number.isInteger(n) && n >= lo && n <= hi;
}

/** จำนวนเงิน > 0 ทศนิยมไม่เกิน 2 ตำแหน่ง และไม่เกิน DECIMAL(10,2) */
export function validMoney(raw: string): boolean {
  if (!/^\s*\d+(\.\d{1,2})?\s*$/.test(raw)) return false;
  const n = Number(raw);
  return n > 0 && n < 100_000_000;
}

export const MAX_SLOTS = 20;
