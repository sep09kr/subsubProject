/* =====================================================================
   SubSub · เชื่อม LINE LIFF · lib/liff.ts                           [H1]
   ---------------------------------------------------------------------
   • ต้องเรียก initLiff() ให้เสร็จ "ก่อน" สร้าง Router (main.tsx)
     liff.init() จะจัดการ query liff.state (deep link) ให้ แล้ว Router จึงอ่าน URL ที่ถูกต้อง
   • ไม่ได้ตั้ง VITE_LIFF_ID → คืน null (โหมด dev ใช้ผู้ใช้จำลอง)
   • import @line/liff แบบ dynamic → ไม่ตั้ง LIFF ID ก็ไม่โหลด SDK
   • ID token ของ LINE หมดอายุใน ~1 ชม. และ LIFF เก็บตัวเก่าไว้ในเครื่อง
     → ถ้าหมดอายุ (หรือเหลือไม่ถึง 5 นาที) ให้ logout แล้วขอใหม่อัตโนมัติ
       (ไม่งั้น backend ตอบ 401 → หน้าเว็บขึ้น "เซสชันหมดอายุ")
   ===================================================================== */
import type { LineProfile } from '../api/types';

type Liff = (typeof import('@line/liff'))['default'];

let idToken: string | null = null;
let liffRef: Liff | null = null;

export const LIFF_ID: string = import.meta.env.VITE_LIFF_ID ?? '';

const REFRESH_KEY = 'subsub_liff_refreshing';
const EXPIRY_MARGIN_MS = 5 * 60_000;

function tokenExpired(liff: Liff): boolean {
  const exp = liff.getDecodedIDToken()?.exp;
  return !exp || exp * 1000 - Date.now() < EXPIRY_MARGIN_MS;
}

/** ล้าง token เก่าแล้วขอใหม่ (ในแอป LINE = โหลดหน้าใหม่, เบราว์เซอร์ทั่วไป = login ใหม่) */
function refreshLogin(liff: Liff): Promise<never> {
  try { sessionStorage.setItem(REFRESH_KEY, String(Date.now())); } catch { /* blocked */ }
  liff.logout();
  if (liff.isInClient()) window.location.reload();
  else liff.login({ redirectUri: window.location.href });
  return new Promise<never>(() => { /* กำลัง redirect */ });
}

/** เริ่ม LIFF แล้วคืนโปรไฟล์ LINE · ถ้ายังไม่ล็อกอินจะ redirect ไปหน้า login ของ LINE (Promise ไม่ resolve) */
export async function initLiff(): Promise<LineProfile | null> {
  if (!LIFF_ID) return null;
  const { default: liff } = await import('@line/liff');
  liffRef = liff;
  await liff.init({ liffId: LIFF_ID });
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: window.location.href });
    return new Promise<never>(() => { /* กำลัง redirect */ });
  }
  if (tokenExpired(liff)) {
    // กันวนไม่รู้จบ: ถ้าเพิ่งรีเฟรชไปไม่ถึง 30 วิ ไม่ทำซ้ำ (ปล่อยให้ backend ตอบ 401 ตามปกติ)
    let last = 0;
    try { last = Number(sessionStorage.getItem(REFRESH_KEY) || 0); } catch { /* blocked */ }
    if (Date.now() - last > 30_000) return refreshLogin(liff);
  }
  idToken = liff.getIDToken();
  const p = await liff.getProfile();
  return { userId: p.userId, displayName: p.displayName, pictureUrl: p.pictureUrl };
}

/** ID token ปัจจุบัน (null ถ้าไม่ได้ใช้ LIFF) — api/client.ts แนบไปกับทุกคำขอ
    ถ้าเปิดแอปค้างไว้จนหมดอายุ → ขอ token ใหม่ก่อนส่งคำขอถัดไป */
export const getIdToken = (): string | null => {
  if (liffRef && idToken && tokenExpired(liffRef)) {
    void refreshLogin(liffRef);
    return null;
  }
  return idToken;
};

/** ปิดหน้าต่าง LIFF (กลับไปห้องแชท) · คืน false ถ้าไม่ได้เปิดอยู่ในแอป LINE เช่น dev บนเบราว์เซอร์ */
export function closeLiffWindow(): boolean {
  if (!liffRef || !liffRef.isInClient()) return false;
  liffRef.closeWindow();
  return true;
}
