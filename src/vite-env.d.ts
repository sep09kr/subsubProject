/// <reference types="vite/client" />

/* ประกาศชนิดให้ import ไฟล์รูป (.png/.svg/...) ใน TypeScript ได้ */
declare module '*.png' {
  const src: string;
  export default src;
}
declare module '*.svg' {
  const src: string;
  export default src;
}
declare module '*.jpg' {
  const src: string;
  export default src;
}

/* ตัวแปรสภาพแวดล้อมที่แอปใช้ (ดู .env.example) */
interface ImportMetaEnv {
  readonly VITE_LIFF_ID?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_DEV_TOOLS?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/* [B11] true เฉพาะตอน dev/staging — ตั้งค่าใน vite.config.ts (production = false เสมอ) */
declare const __DEV_TOOLS__: boolean;
