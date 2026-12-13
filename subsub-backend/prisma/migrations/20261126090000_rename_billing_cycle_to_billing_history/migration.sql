-- เปลี่ยนชื่อตาราง billing_cycle -> billing_history และคอลัมน์ cycle_id -> history_id (ให้ตรง ER Diagram)
-- เปลี่ยนชื่ออย่างเดียว ข้อมูลไม่หาย
ALTER TABLE "billing_cycle" RENAME TO "billing_history";
ALTER TABLE "billing_history" RENAME COLUMN "cycle_id" TO "history_id";
ALTER TABLE "billing_history" RENAME CONSTRAINT "billing_cycle_pkey" TO "billing_history_pkey";
ALTER TABLE "billing_history" RENAME CONSTRAINT "billing_cycle_group_id_fkey" TO "billing_history_group_id_fkey";
ALTER INDEX "billing_cycle_group_id_period_key" RENAME TO "billing_history_group_id_period_key";
ALTER TABLE "payment" RENAME COLUMN "cycle_id" TO "history_id";
ALTER TABLE "payment" RENAME CONSTRAINT "payment_cycle_id_fkey" TO "payment_history_id_fkey";
ALTER INDEX "payment_cycle_id_idx" RENAME TO "payment_history_id_idx";
