/* =====================================================================
   SubSub · ประตูเดียวสู่เครื่องมือทดสอบ · dev/index.ts                [B11]
   ---------------------------------------------------------------------
   หน้าจริง import จากไฟล์นี้ไฟล์เดียว:
     • __DEV_TOOLS__ = true  (npm run dev)   → โหลด DevPanel/devDb แบบ lazy
     • __DEV_TOOLS__ = false (npm run build) → ทุกอย่างเป็น null, dynamic import ถูกตัดทิ้ง
       → ไฟล์ DevPanel.tsx / devDb.ts / mock.ts ไม่ถูก bundle เลย
   ===================================================================== */
import { lazy } from 'react';
import type { Group } from '../shared/types';

/* เครื่องมือทดสอบเขียนข้อมูลลง localStorage (โหมด mock) เท่านั้น
   → ตอนตั้ง VITE_API_URL (ใช้ backend จริง) ปิดทิ้ง ไม่งั้นกดแล้วไม่มีอะไรเปลี่ยนในแอป
   อยากใช้ข้อมูลสาธิต: npm run dev:mock (อ่าน .env.mock — ไม่ใช้ backend / ไม่ใช้ LIFF) */
const USE_BACKEND = !!import.meta.env.VITE_API_URL;

export const DEV_TOOLS: boolean = __DEV_TOOLS__ && !USE_BACKEND;

export const DevPanels = __DEV_TOOLS__ && !USE_BACKEND
  ? {
      Services:    lazy(() => import('./DevPanel').then(m => ({ default: m.ServicesDevPanel }))),
      MemberGroup: lazy(() => import('./DevPanel').then(m => ({ default: m.MemberGroupDevPanel }))),
      Detail:      lazy(() => import('./DevPanel').then(m => ({ default: m.DetailDevPanel }))),
      Dashboard:   lazy(() => import('./DevPanel').then(m => ({ default: m.DashboardDevPanel }))),
    }
  : null;

/** รหัสเชิญสาธิต (DISNEY-99 / NFLX-2026 / SPOTIFY-7) — production คืน null เสมอ */
export function resolveDemoCode(normalized: string): Promise<Group | null> {
  return __DEV_TOOLS__ && !USE_BACKEND
    ? import('./devDb').then(m => m.resolveDemoCode(normalized))
    : Promise.resolve(null);
}
