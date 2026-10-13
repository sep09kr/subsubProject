/* =====================================================================
   SubSub · เก็บรูปสลิป · data/slip-storage.service.ts
   ---------------------------------------------------------------------
   frontend ส่งรูปเป็น multipart field "slip" (ย่อรูปแล้วฝั่งเครื่องผู้ใช้)
   → อัปโหลด แล้วเก็บแค่ slip_url ใน DB (ชื่อไฟล์สุ่มด้วย UUID เดาไม่ได้)
     • ตั้ง SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (service_role หรือ secret key sb_secret_...)
       → เก็บบน Supabase Storage
       (bucket แบบ public ชื่อ SUPABASE_BUCKET, ค่าเริ่มต้น "slips") — ทุกเครื่องเปิดรูปได้
     • ไม่ตั้ง → เก็บในโฟลเดอร์ uploads/slips/ ของเครื่องที่รัน backend
       (main.ts เปิดให้โหลดที่ /api/uploads/...)
   ใช้ global fetch เรียก Storage REST API — ไม่ต้องลง @supabase/supabase-js
   ===================================================================== */
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from '../common/env';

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
  private readonly logger = new Logger(SlipStorageService.name);

  /** คืน URL ของสลิป หรือ null ถ้าไฟล์ว่าง/ไม่ใช่รูป/อัปโหลดไม่สำเร็จ */
  async save(file: UploadedSlip | undefined): Promise<string | null> {
    if (!file || !file.buffer || file.size === 0) return null;
    const ext = EXT[file.mimetype];
    if (!ext) return null;
    const name = `${randomUUID()}.${ext}`;
    return env.supabaseUrl && env.supabaseServiceKey
      ? this.saveSupabase(name, file)
      : this.saveLocal(name, file);
  }

  private async saveSupabase(name: string, file: UploadedSlip): Promise<string | null> {
    const path = `slips/${name}`;
    const base = `${env.supabaseUrl}/storage/v1/object`;
    try {
      const res = await fetch(`${base}/${env.supabaseBucket}/${path}`, {
        method: 'POST',
        headers: {
          apikey: env.supabaseServiceKey,
          // key แบบเก่า (service_role, เป็น JWT) ต้องส่ง Authorization ด้วย
          // key แบบใหม่ (sb_secret_...) ส่งแค่ apikey — gateway ของ Supabase แปลงให้เอง
          ...(env.supabaseServiceKey.startsWith('eyJ')
            ? { Authorization: `Bearer ${env.supabaseServiceKey}` }
            : {}),
          'Content-Type': file.mimetype,
          'x-upsert': 'false',
        },
        body: new Uint8Array(file.buffer),
      });
      if (!res.ok) throw new Error(`status ${res.status}: ${await res.text()}`);
      return `${base}/public/${env.supabaseBucket}/${path}`;
    } catch (e) {
      this.logger.error(`อัปโหลดสลิปขึ้น Supabase ไม่สำเร็จ — ${(e as Error).message}`);
      return null;
    }
  }

  private async saveLocal(name: string, file: UploadedSlip): Promise<string> {
    const dir = join(UPLOAD_ROOT, 'slips');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), file.buffer);
    return `${UPLOAD_URL_PREFIX}slips/${name}`;
  }
}
