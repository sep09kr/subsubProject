/* SubSub · shared core — จุด export เดียว (พร้อมย้ายเป็น packages/shared ใน monorepo)
   กติกา: ไฟล์ใน src/shared/ ห้าม import React / Vite (import.meta.env, __DEV_TOOLS__) / DOM / localStorage */
export * from './types.ts';
export * from './date.ts';
export * from './money.ts';
export * from './billing.ts';
