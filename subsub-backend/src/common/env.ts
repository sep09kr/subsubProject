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

/** ตัดช่องว่าง/ขึ้นบรรทัด/เครื่องหมายคำพูดที่ติดมาจากช่องกรอกค่า (เช่น Render) */
const clean = (v: string | undefined): string => (v ?? '').trim().replace(/^["']|["']$/g, '').trim();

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
  /** LIFF ID สำหรับลิงก์ในข้อความแจ้งเตือน LINE (เว้นว่าง = ไม่ใส่ลิงก์) */
  liffId: process.env.LIFF_ID ?? '2010743300-aL31Gvq4',
  /** Supabase Storage สำหรับรูปสลิป (เว้นว่าง = เก็บในโฟลเดอร์ uploads/ ของเครื่องแทน) */
  supabaseUrl: (process.env.SUPABASE_URL ?? '').replace(/\/+$/, ''),
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  supabaseBucket: process.env.SUPABASE_BUCKET ?? 'slips',
  /** [T1] โหมดเดโม: true = ใช้เวลาจาก DEMO_NOW + รันงานรายวัน/ส่งแจ้งเตือนทันทีตอนเปิด server · ใช้งานจริง = false */
  demoMode: clean(process.env.DEMO_MODE).toLowerCase() === 'true',
  /** [T1] เวลาเริ่มของนาฬิกาเดโม (เวลาไทย 'YYYY-MM-DD HH:MM') — นาฬิกาเดินต่อจากตอนเปิด server */
  demoNow: clean(process.env.DEMO_NOW),
};
