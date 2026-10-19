/* =====================================================================
   SubSub · วันที่/เวลาตามเวลาไทย (พอร์ตจาก frontend lib/date.ts) [B6]
   Pure — ไม่ขึ้นกับ timezone ของเครื่อง (คำนวณด้วย Date.UTC)
   ===================================================================== */

import { env } from '../env';

export type ISODate = string; // 'YYYY-MM-DD' ตามปฏิทินไทย

export const TZ = 'Asia/Bangkok';
const DAY_MS = 86_400_000;

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const pad2 = (n: number): string => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number): ISODate => `${y}-${pad2(m)}-${pad2(d)}`;

/** เวลา (instant) → วันที่ตามปฏิทินไทย 'YYYY-MM-DD' */
export function toISODateTH(d: Date): ISODate {
  let y = 0,
    m = 0,
    day = 0;
  for (const p of partsFmt.formatToParts(d)) {
    if (p.type === 'year') y = Number(p.value);
    else if (p.type === 'month') m = Number(p.value);
    else if (p.type === 'day') day = Number(p.value);
  }
  return ymd(y, m, day);
}

/* ---------- [T1] นาฬิกาเดโม (DEMO_MODE / DEMO_NOW ใน .env) ----------
   ทุกที่ที่ต้องรู้ "ตอนนี้/วันนี้" ให้เรียก nowDate() / todayTH() / nowStamp() เท่านั้น */
let offsetMs: number | null = null;

/** จำนวน ms ที่เลื่อนจากเวลาจริง (คำนวณครั้งแรกที่เรียก แล้วคงที่จนรีสตาร์ต server) */
export function clockOffsetMs(): number {
  if (offsetMs !== null) return offsetMs;
  offsetMs = 0;
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2})[:.](\d{2}))?$/.exec(env.demoNow);
  if (env.demoMode && m) {
    // DEMO_NOW เป็นเวลาไทย (UTC+7)
    const demo = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0) - 7, +(m[5] ?? 0));
    offsetMs = demo - Date.now();
  }
  return offsetMs;
}

/** เวลาปัจจุบันของระบบ (รวมการเลื่อนวันทดสอบ) */
export const nowDate = (): Date => new Date(Date.now() + clockOffsetMs());

/** วันนี้ตามเวลาไทย */
export const todayTH = (): ISODate => toISODateTH(nowDate());

/** เวลาปัจจุบันเป็น ISO timestamp */
export const nowStamp = (): string => nowDate().toISOString();

/** แยก 'YYYY-MM-DD' (หรือ timestamp เต็ม) เป็นตัวเลข (m = 1–12) */
export function parts(iso: string): { y: number; m: number; d: number } {
  const s = iso.length > 10 ? toISODateTH(new Date(iso)) : iso;
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** สร้างวันที่ — เดือนเกิน 12 ทบปี, วันเกินเดือน → วันสุดท้ายของเดือน [B7] */
export function makeDate(y: number, m: number, day: number): ISODate {
  const m0 = m - 1;
  const yy = y + Math.floor(m0 / 12);
  const mm = (((m0 % 12) + 12) % 12) + 1;
  return ymd(yy, mm, Math.min(Math.max(1, day), daysInMonth(yy, mm)));
}

const utcMs = (iso: ISODate): number => {
  const p = parts(iso);
  return Date.UTC(p.y, p.m - 1, p.d);
};

export function addDays(iso: ISODate, n: number): ISODate {
  const t = new Date(utcMs(iso) + n * DAY_MS);
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** จำนวนวันจาก from → to (to - from) */
export const diffDays = (from: ISODate, to: ISODate): number =>
  Math.round((utcMs(to) - utcMs(from)) / DAY_MS);

/** บวกเดือนโดยยึดวันเดิม (anchorDay) — 31 ม.ค. → 28/29 ก.พ. → 31 มี.ค. [B7] */
export function addMonthsKeepDay(iso: ISODate, months: number, anchorDay?: number): ISODate {
  const p = parts(iso);
  return makeDate(p.y, p.m + months, anchorDay ?? p.d);
}

/** ดัชนีเดือน (ปี*12 + เดือน0) */
export const monthIndex = (iso: ISODate): number => {
  const p = parts(iso);
  return p.y * 12 + p.m - 1;
};

/** Date → ISODate (วันที่ล้วน) สำหรับค่าที่อ่านจาก Prisma (@db.Date) */
export const dateToISO = (d: Date | null | undefined): ISODate | null =>
  d ? toISODateTH(d) : null;

/** ISODate → Date (เที่ยงคืน UTC) สำหรับเขียนลง Prisma @db.Date */
export function isoToDate(iso: ISODate): Date {
  const p = parts(iso);
  return new Date(Date.UTC(p.y, p.m - 1, p.d));
}

/** วันแรก / วันสุดท้ายของเดือนจากดัชนีเดือน (ปี*12 + เดือน0) — ใช้ใน dashboard [C1] */
export const monthStartOf = (idx: number): ISODate =>
  ymd(Math.floor(idx / 12), (((idx % 12) + 12) % 12) + 1, 1);
export const monthEndOf = (idx: number): ISODate => {
  const y = Math.floor(idx / 12),
    m = (((idx % 12) + 12) % 12) + 1;
  return ymd(y, m, daysInMonth(y, m));
};
