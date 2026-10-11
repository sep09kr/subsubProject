/* =====================================================================
   SubSub · ผู้ใช้ที่ล็อกอินอยู่ (ตัวเดียวทั้งแอป) · api/session.ts        [H1]
   ---------------------------------------------------------------------
   ตั้งค่าครั้งเดียวตอน bootstrap (main.tsx) หลัง liff.init() + signIn()
   เดิม ME ถูก hardcode เป็น 'u-me' ใน db.ts ตั้งแต่ตอน import
   ===================================================================== */
import type { User } from '../shared/types';

let current: User | null = null;

export const session = {
  set(u: User): void { current = u; },
  me(): User {
    if (!current) throw new Error('session: ยังไม่ได้ signIn — ต้องเรียก bootstrap ใน main.tsx ก่อน');
    return current;
  },
  isSignedIn(): boolean { return current !== null; },
};
