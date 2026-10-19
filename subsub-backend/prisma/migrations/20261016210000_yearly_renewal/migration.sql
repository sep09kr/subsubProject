-- [Y1] รายปี: ยืนยันต่ออายุ
ALTER TABLE "group_member" ADD COLUMN "renew_confirmed_for" DATE;

-- แจ้งเตือนช่วงยืนยันต่ออายุ (ข้อความรออนุมัติ)
ALTER TYPE "NotificationType" ADD VALUE 'RENEW_OPEN';
ALTER TYPE "NotificationType" ADD VALUE 'RENEW_LAST_DAY';
ALTER TYPE "NotificationType" ADD VALUE 'RENEW_SUMMARY';
