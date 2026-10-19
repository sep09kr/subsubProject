-- [S1] รายการเดี่ยว: วันที่ที่จ่ายครอบคลุมถึง (รอบที่เริ่มก่อนหรือตรงวันนี้ = จ่ายแล้ว)
ALTER TABLE "subscription" ADD COLUMN "paid_through" DATE;

-- รายการเดิม: ถือว่ารอบปัจจุบันจ่ายแล้ว (ยอดย้อนหลังใน Dashboard ไม่หาย)
UPDATE "subscription" SET "paid_through" = (now() AT TIME ZONE 'Asia/Bangkok')::date;
