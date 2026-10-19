-- เพิ่มประเภทแจ้งเตือน: ค้างชำระ / ถูกนำออกเพราะค้างชำระ / ออกจากกลุ่มแล้ว
ALTER TYPE "NotificationType" ADD VALUE 'BILL_OVERDUE';
ALTER TYPE "NotificationType" ADD VALUE 'REMOVED_OVERDUE';
ALTER TYPE "NotificationType" ADD VALUE 'MEMBER_LEFT';
