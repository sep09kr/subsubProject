/* =====================================================================
   SubSub · ข้อผิดพลาดของชั้นข้อมูล · api/errors.ts                  [C4]
   ---------------------------------------------------------------------
   ทุก error จาก backend / storage ถูกแปลงเป็น ApiError ที่นี่ที่เดียว
   หน้าเว็บแสดงข้อความด้วย errorMessage(e) → ผู้ใช้ไม่เจอ "สำเร็จ" ปลอมอีก
   (บั๊กวิกฤต-4 localStorage เต็มแบบเงียบ: เมื่อเปลี่ยนไปใช้ backend
    error จะไหลผ่านช่องทางนี้อัตโนมัติ — ตอนนี้ local.ts ยังเป็น best-effort ตามที่ตกลง)
   ===================================================================== */
export type ApiErrorCode =
  | 'network' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict'
  | 'validation' | 'storage_full' | 'server' | 'unknown';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  constructor(status: number, code: ApiErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function codeFromStatus(status: number): ApiErrorCode {
  if (status === 0) return 'network';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 400 || status === 422) return 'validation';
  if (status >= 500) return 'server';
  return 'unknown';
}

const MSG: Record<ApiErrorCode, string> = {
  network: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาลองใหม่อีกครั้ง',
  unauthorized: 'เซสชันหมดอายุ กรุณาปิดแล้วเปิดหน้านี้ใหม่จาก LINE',
  forbidden: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  not_found: 'ไม่พบข้อมูล (อาจถูกลบไปแล้ว)',
  conflict: 'ข้อมูลมีการเปลี่ยนแปลง กรุณาโหลดใหม่แล้วลองอีกครั้ง',
  validation: 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
  storage_full: 'พื้นที่จัดเก็บในเครื่องเต็ม บันทึกไม่สำเร็จ',
  server: 'ระบบขัดข้องชั่วคราว กรุณาลองใหม่ภายหลัง',
  unknown: 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง',
};

/** ข้อความภาษาไทยสำหรับแสดงผู้ใช้ */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.code === 'validation' && e.message !== e.code ? e.message : MSG[e.code];
  return MSG.unknown;
}
