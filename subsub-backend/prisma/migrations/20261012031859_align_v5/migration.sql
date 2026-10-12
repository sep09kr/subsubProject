-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('SENT', 'FAILED');

-- AlterEnum
ALTER TABLE "payment" DROP COLUMN "kind";
DROP TYPE "PaymentKind";
CREATE TYPE "PaymentKind" AS ENUM ('JOIN', 'CYCLE');

-- DropIndex
DROP INDEX "billing_cycle_group_id_cycle_start_key";

-- DropIndex
DROP INDEX "group_pricing_group_id_from_idx";

-- DropIndex
DROP INDEX "payment_cycle_start_idx";

-- AlterTable
ALTER TABLE "billing_cycle" DROP COLUMN "created_at",
DROP COLUMN "cycle_start",
ADD COLUMN     "ends_at" DATE NOT NULL,
ADD COLUMN     "natural_ends_at" DATE NOT NULL,
ADD COLUMN     "period" INTEGER NOT NULL,
ADD COLUMN     "started_at" DATE NOT NULL;

-- AlterTable
ALTER TABLE "group" ADD COLUMN     "cycle_history" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "group_pricing" DROP COLUMN "from",
DROP COLUMN "price",
ADD COLUMN     "effective_from" DATE NOT NULL,
ADD COLUMN     "total_price" DECIMAL(10,2) NOT NULL;

-- AlterTable
ALTER TABLE "notification" DROP COLUMN "created_at",
DROP COLUMN "payload",
DROP COLUMN "sent",
ADD COLUMN     "ref_date" DATE,
ADD COLUMN     "status" "NotificationStatus" NOT NULL DEFAULT 'SENT',
ADD COLUMN     "sub_id" TEXT,
ALTER COLUMN "sent_at" SET NOT NULL,
ALTER COLUMN "sent_at" SET DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "payment" DROP COLUMN "cycle_start",
ADD COLUMN     "type" "PaymentKind" NOT NULL DEFAULT 'CYCLE';

-- AlterTable
ALTER TABLE "subscription" ADD COLUMN     "cycle_history" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "is_following" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "billing_cycle_group_id_period_key" ON "billing_cycle"("group_id", "period");

-- CreateIndex
CREATE UNIQUE INDEX "group_pricing_group_id_effective_from_key" ON "group_pricing"("group_id", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "notification_user_id_message_type_group_id_ref_date_key" ON "notification"("user_id", "message_type", "group_id", "ref_date");

-- CreateIndex
CREATE INDEX "payment_cycle_id_idx" ON "payment"("cycle_id");

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_sub_id_fkey" FOREIGN KEY ("sub_id") REFERENCES "subscription"("sub_id") ON DELETE SET NULL ON UPDATE CASCADE;