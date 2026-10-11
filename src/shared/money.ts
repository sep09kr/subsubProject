/* =====================================================================
   SubSub · คำนวณเงินแบบ "สตางค์" (integer) · shared/money.ts      [M-money]
   ---------------------------------------------------------------------
   ปัญหาเดิม: หารด้วย float แล้วปัด 2 ตำแหน่ง → 100 ÷ 3 = 33.33 × 3 = 99.99
             โฮสต์ขาด 0.01 บาททุกรอบ และผลบวกหลายรายการเพี้ยนสะสม
   กติกาใหม่ (ใช้ทั้ง frontend และ backend):
     • คำนวณภายในเป็นสตางค์ (จำนวนเต็ม) เสมอ แปลงเป็นบาทตอนแสดงผลเท่านั้น
     • ส่วนแบ่งสมาชิก = round(ราคาเต็ม ÷ จำนวนช่อง)  (ปัดครึ่งขึ้น)
     • เศษสตางค์ทั้งหมดตกเป็นของโฮสต์: hostShare = ราคาเต็ม − ส่วนแบ่ง × (ช่อง − 1)
       → ผลรวมของทุกคน = ราคาเต็มพอดีเสมอ
   ===================================================================== */

export type Satang = number;

/** แปลงบาท (string DECIMAL เช่น '419.00' หรือ number) → สตางค์ แบบไม่ผ่าน float ถ้าเป็น string */
export function toSatang(v: string | number | null | undefined): Satang {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Math.round(v * 100);
  const m = /^\s*(-)?(\d*)(?:\.(\d{0,}))?\s*$/.exec(v);
  if (!m) return Math.round(Number(v) * 100) || 0;
  const [, neg, int = '', frac = ''] = m;
  const f = (frac + '00').slice(0, 2);
  const roundUp = frac.length > 2 && Number(frac[2]) >= 5 ? 1 : 0;
  const s = Number(int || '0') * 100 + Number(f) + roundUp;
  return neg ? -s : s;
}

/** สตางค์ → บาท (number) สำหรับแสดงผล */
export const fromSatang = (s: Satang): number => s / 100;

/** สตางค์ → string DECIMAL(10,2) สำหรับบันทึก เช่น 41900 → '419.00' */
export const satangToDecimal = (s: Satang): string => {
  const neg = s < 0; const a = Math.abs(s);
  return (neg ? '-' : '') + Math.floor(a / 100) + '.' + String(a % 100).padStart(2, '0');
};

/** แบ่งราคาเต็มเป็นส่วนของสมาชิก 1 คน และส่วนของโฮสต์ (รับเศษ) */
export function splitShare(total: Satang, slots: number): { member: Satang; host: Satang } {
  const n = Math.max(1, Math.floor(slots));
  const member = Math.round(total / n);
  return { member, host: total - member * (n - 1) };
}

/** คูณสัดส่วน (pro-rata) แล้วปัดเป็นสตางค์ */
export const prorate = (s: Satang, num: number, den: number): Satang =>
  den <= 0 ? s : Math.round((s * num) / den);

/** ปัดบาทเป็น 2 ตำแหน่ง (คงไว้ให้โค้ดเดิม) */
export const round2 = (n: number): number => Math.round(n * 100) / 100;
