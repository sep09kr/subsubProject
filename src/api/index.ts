/* =====================================================================
   SubSub · จุดเข้าชั้นข้อมูลจุดเดียว · api/index.ts                 [C4]
   ---------------------------------------------------------------------
   • ไม่ได้ตั้ง VITE_API_URL → ใช้ localStorage (api/local.ts) เหมือนเดิม
   • ตั้ง VITE_API_URL=https://<backend>   → เรียก Backend จริง (api/http.ts)
   หน้าเว็บ import { api } จากไฟล์นี้เท่านั้น — สลับ backend ได้โดยไม่แก้หน้าใดเลย
   ===================================================================== */
import type { DataSource } from './types';
import { localSource } from './local';
import { createHttpSource } from './http';

export const API_URL: string = import.meta.env.VITE_API_URL ?? '';
export const api: DataSource = API_URL ? createHttpSource(API_URL) : localSource;

export type { DataSource, MemberGroupRow, MemberCardState, MyMembershipView, LineProfile } from './types';
export { ApiError, errorMessage } from './errors';
export { DEV_PROFILE } from './local';
