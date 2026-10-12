-- CreateEnum
CREATE TYPE "Role" AS ENUM ('Host', 'Member');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('Pending', 'Active');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('Waiting', 'Verified', 'Rejected');

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('JOIN', 'MONTHLY');

-- CreateEnum
CREATE TYPE "BillingCycleType" AS ENUM ('monthly', 'yearly');

-- CreateEnum
CREATE TYPE "Category" AS ENUM ('Entertainment', 'Music', 'Productivity', 'Other');

-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('HELD', 'USED', 'FORFEITED');

-- CreateEnum
CREATE TYPE "RemovedReason" AS ENUM ('overdue', 'left', 'closed', 'cancelled');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('BILL_DUE_3D', 'BILL_DUE_TODAY', 'JOIN_REQUEST', 'SLIP_SUBMITTED', 'LEAVE_REQUEST', 'LEAVE_CANCELLED', 'JOIN_APPROVED', 'JOIN_REJECTED', 'SLIP_VERIFIED', 'SLIP_REJECTED', 'HOST_REMIND', 'GROUP_CLOSED');

-- CreateTable
CREATE TABLE "user" (
    "user_id" TEXT NOT NULL,
    "line_uid" VARCHAR(50) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "pic_user" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "group" (
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "service_name" VARCHAR(100) NOT NULL,
    "total_price" DECIMAL(10,2) NOT NULL,
    "max_slots" INTEGER NOT NULL,
    "billing_date" DATE NOT NULL,
    "billing_cycle" "BillingCycleType" NOT NULL DEFAULT 'monthly',
    "billing_day" INTEGER NOT NULL,
    "invite_code" VARCHAR(6) NOT NULL,
    "invite_cycle" DATE,
    "category" "Category" NOT NULL DEFAULT 'Other',
    "bank_name" VARCHAR(50) NOT NULL,
    "bank_account" VARCHAR(20) NOT NULL,
    "account_holder" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "group_pkey" PRIMARY KEY ("group_id")
);

-- CreateTable
CREATE TABLE "group_pricing" (
    "pricing_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "from" DATE NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "max_slots" INTEGER NOT NULL,

    CONSTRAINT "group_pricing_pkey" PRIMARY KEY ("pricing_id")
);

-- CreateTable
CREATE TABLE "group_member" (
    "member_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "joined_date" DATE NOT NULL,
    "approved_at" TIMESTAMP(3),
    "role" "Role" NOT NULL DEFAULT 'Member',
    "status" "MemberStatus" NOT NULL DEFAULT 'Pending',
    "leaving" BOOLEAN NOT NULL DEFAULT false,
    "leave_requested_at" DATE,
    "leave_effective_date" DATE,
    "deposit_amount" DECIMAL(10,2),
    "deposit_status" "DepositStatus",
    "waived_cycles" JSONB,
    "left_date" DATE,
    "removed_reason" "RemovedReason",
    "reminded_at" TIMESTAMP(3),

    CONSTRAINT "group_member_pkey" PRIMARY KEY ("member_id")
);

-- CreateTable
CREATE TABLE "billing_cycle" (
    "cycle_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "cycle_start" DATE NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "max_slots" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_cycle_pkey" PRIMARY KEY ("cycle_id")
);

-- CreateTable
CREATE TABLE "payment" (
    "payment_id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "cycle_start" DATE,
    "cycle_id" TEXT,
    "kind" "PaymentKind" NOT NULL DEFAULT 'MONTHLY',
    "amount" DECIMAL(10,2) NOT NULL,
    "slip_url" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'Waiting',
    "reject_reason" VARCHAR(200),
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "payment_pkey" PRIMARY KEY ("payment_id")
);

-- CreateTable
CREATE TABLE "subscription" (
    "sub_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "service_name" VARCHAR(100) NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "billing_cycle" "BillingCycleType" NOT NULL DEFAULT 'monthly',
    "billing_date" DATE NOT NULL,
    "billing_day" INTEGER NOT NULL,
    "category" "Category" NOT NULL DEFAULT 'Other',
    "end_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_pkey" PRIMARY KEY ("sub_id")
);

-- CreateTable
CREATE TABLE "notification" (
    "noti_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "group_id" TEXT,
    "message_type" "NotificationType" NOT NULL,
    "payload" JSONB,
    "sent" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("noti_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_line_uid_key" ON "user"("line_uid");

-- CreateIndex
CREATE UNIQUE INDEX "group_invite_code_key" ON "group"("invite_code");

-- CreateIndex
CREATE INDEX "group_user_id_idx" ON "group"("user_id");

-- CreateIndex
CREATE INDEX "group_pricing_group_id_from_idx" ON "group_pricing"("group_id", "from");

-- CreateIndex
CREATE INDEX "group_member_group_id_idx" ON "group_member"("group_id");

-- CreateIndex
CREATE INDEX "group_member_user_id_idx" ON "group_member"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "billing_cycle_group_id_cycle_start_key" ON "billing_cycle"("group_id", "cycle_start");

-- CreateIndex
CREATE INDEX "payment_group_id_user_id_idx" ON "payment"("group_id", "user_id");

-- CreateIndex
CREATE INDEX "payment_cycle_start_idx" ON "payment"("cycle_start");

-- CreateIndex
CREATE INDEX "subscription_user_id_idx" ON "subscription"("user_id");

-- CreateIndex
CREATE INDEX "notification_user_id_idx" ON "notification"("user_id");

-- AddForeignKey
ALTER TABLE "group" ADD CONSTRAINT "group_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_pricing" ADD CONSTRAINT "group_pricing_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group"("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group"("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_cycle" ADD CONSTRAINT "billing_cycle_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group"("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group"("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "billing_cycle"("cycle_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "group"("group_id") ON DELETE SET NULL ON UPDATE CASCADE;
