/* =====================================================================
   SubSub · เก็บรูปสลิป · data/slip-storage.service.ts
   ---------------------------------------------------------------------
   frontend ส่งรูปเป็น multipart field "slip" (ย่อรูปแล้วฝั่งเครื่องผู้ใช้)
   → บันทึกลงโฟลเดอร์ uploads/slips/ ของ backend แล้วเก็บแค่ slip_url ใน DB
   main.ts เปิดให้โหลดรูปที่ /api/uploads/... (ชื่อไฟล์สุ่มด้วย UUID เดาไม่ได้)
   ตอน deploy จริงเปลี่ยนเป็น cloud storage ได้โดยแก้แค่ไฟล์นี้
   ===================================================================== */
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** ไฟล์ที่ FileInterceptor (multer, memory storage) ส่งมา — ใช้เฉพาะช่องที่ต้องการ */
export interface UploadedSlip {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export const UPLOAD_ROOT = join(process.cwd(), 'uploads');
export const UPLOAD_URL_PREFIX = '/api/uploads/';
export const SLIP_MAX_BYTES = 5 * 1024 * 1024;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

@Injectable()
export class SlipStorageService {
  /** คืน URL ของสลิป หรือ null ถ้าไฟล์ว่าง/ไม่ใช่รูป */
  async save(file: UploadedSlip | undefined): Promise<string | null> {
    if (!file || !file.buffer || file.size === 0) return null;
    const ext = EXT[file.mimetype];
    if (!ext) return null;
    const dir = join(UPLOAD_ROOT, 'slips');
    await mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await writeFile(join(dir, name), file.buffer);
    return `${UPLOAD_URL_PREFIX}slips/${name}`;
  }
}
