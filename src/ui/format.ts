/* SubSub · ฟอร์แมตเงินสำหรับแสดงผล · ui/format.ts */
export const baht = (n: string | number) =>
  Number(n).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const baht2 = (n: string | number) =>
  Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ยอดเงิน 2 ตำแหน่ง (ใช้ฝั่ง Member) */
export const th2 = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2 });
