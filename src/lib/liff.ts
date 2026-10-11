/* =====================================================================
   SubSub · เชื่อม LINE LIFF · lib/liff.ts                           [H1]
   ---------------------------------------------------------------------
   • ต้องเรียก initLiff() ให้เสร็จ "ก่อน" สร้าง Router (main.tsx)
     liff.init() จะจัดการ query liff.state (deep link) ให้ แล้ว Router จึงอ่าน URL ที่ถูกต้อง
   • ไม่ได้ตั้ง VITE_LIFF_ID → คืน null (โหมด dev ใช้ผู้ใช้จำลอง)
   • import @line/liff แบบ dynamic → ไม่ตั้ง LIFF ID ก็ไม่โหลด SDK
   ===================================================================== */
import type { LineProfile } from '../api/types';

let idToken: string | null = null;

export const LIFF_ID: string = import.meta.env.VITE_LIFF_ID ?? '';

/** เริ่ม LIFF แล้วคืนโปรไฟล์ LINE · ถ้ายังไม่ล็อกอินจะ redirect ไปหน้า login ของ LINE (Promise ไม่ resolve) */
export async function initLiff(): Promise<LineProfile | null> {
  if (!LIFF_ID) return null;
  const { default: liff } = await import('@line/liff');
  await liff.init({ liffId: LIFF_ID });
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: window.location.href });
    return new Promise<never>(() => { /* กำลัง redirect */ });
  }
  idToken = liff.getIDToken();
  const p = await liff.getProfile();
  return { userId: p.userId, displayName: p.displayName, pictureUrl: p.pictureUrl };
}

/** ID token ปัจจุบัน (null ถ้าไม่ได้ใช้ LIFF) — api/client.ts แนบไปกับทุกคำขอ */
export const getIdToken = (): string | null => idToken;
