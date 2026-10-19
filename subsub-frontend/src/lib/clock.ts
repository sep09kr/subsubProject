/* =====================================================================
   SubSub · นาฬิกากลางของแอป · lib/clock.ts                        [B6/B11]
   ---------------------------------------------------------------------
   ทุกที่ที่ต้องรู้ "ตอนนี้/วันนี้" ให้เรียกผ่านไฟล์นี้เท่านั้น
     • Production : เวลาจริงเสมอ (import.meta.env.DEV = false → โค้ดเลื่อนเวลาถูกตัดทิ้งตอน build)
     • Dev        : เลื่อนวันจำลองได้จาก DevPanel (ทดสอบขึ้นรอบใหม่/ค้างชำระ/เตะออก โดยไม่ต้องรอจริง)
   ===================================================================== */
import { toISODateTH } from '../shared/date';
import type { ISODate } from '../shared/types';

/** key ที่ DevPanel ใช้เก็บจำนวนวันที่เลื่อน (dev เท่านั้น) */
export const DEV_CLOCK_KEY = 'subsub_dev_day_offset';

function devOffsetDays(): number {
  // ต่อ backend จริง → ใช้วันจริงเสมอ (backend ไม่รู้วันที่เลื่อนไว้ฝั่งหน้าเว็บ)
  if (!__DEV_TOOLS__ || import.meta.env.VITE_API_URL) return 0;
  try { return Number(localStorage.getItem(DEV_CLOCK_KEY) || 0) || 0; }
  catch { return 0; }
}

/* [T1] ต่อ backend จริง → ใช้เวลาเดียวกับ backend (DEMO_MODE / DEMO_NOW ใน .env ของ backend) */
let serverOffsetMs = 0;

/** ดึงวันของระบบจาก backend (GET /api/clock) — เรียกครั้งเดียวตอนเปิดแอป · ล้มเหลว = ใช้เวลาจริง */
export async function syncServerClock(baseUrl: string): Promise<void> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    const res = await fetch(baseUrl.replace(/\/+$/, '') + '/api/clock', { signal: ctl.signal });
    clearTimeout(t);
    if (!res.ok) return;
    const { offsetMs } = (await res.json()) as { offsetMs?: number };
    serverOffsetMs = Number.isFinite(offsetMs) ? Number(offsetMs) : 0;
    if (serverOffsetMs) console.warn('[TEST CLOCK] ใช้วันจำลองจาก backend:', toISODateTH(now()));
  } catch { /* ใช้เวลาจริง */ }
}

/** เวลาปัจจุบัน (instant) */
export function now(): Date {
  const off = devOffsetDays();
  if (off) return new Date(Date.now() + off * 86_400_000);
  return serverOffsetMs ? new Date(Date.now() + serverOffsetMs) : new Date();
}

/** วันนี้ตามปฏิทินไทย 'YYYY-MM-DD' */
export const todayTH = (): ISODate => toISODateTH(now());

/** timestamp ปัจจุบัน (ISO/UTC — เป็นจุดเวลาที่แน่นอน แสดงผลด้วย fmtDateTimeTH) */
export const nowStamp = (): string => now().toISOString();
