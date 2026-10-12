/* อ่านค่า environment โดยไม่ต้องใช้ @nestjs/config (ไม่ลงแพ็กเกจเพิ่ม) */
// โหลดไฟล์ .env เข้า process.env (Node 20.12+/22+) — ไม่ต้องลง dotenv
const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
if (typeof proc.loadEnvFile === 'function') {
  try {
    proc.loadEnvFile();
  } catch {
    /* ไม่มีไฟล์ .env ก็ข้าม ใช้ค่าจากระบบแทน */
  }
}

export const env = {
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  lineLoginChannelId: process.env.LINE_LOGIN_CHANNEL_ID ?? '',
  lineMessagingToken: process.env.LINE_MESSAGING_ACCESS_TOKEN ?? '',
  devAuthBypass: process.env.DEV_AUTH_BYPASS === 'true',
  /** รหัสลับสำหรับเรียก POST /api/billing/reconcile จากภายนอก (เว้นว่าง = ปิด ยกเว้นโหมด dev) */
  cronSecret: process.env.CRON_SECRET ?? '',
};
