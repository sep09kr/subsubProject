/* =====================================================================
   SubSub · ตรวจและย่อรูปสลิปก่อนส่ง · lib/slip.ts
   ===================================================================== */

/* ---------- ย่อรูปสลิปเป็น JPEG (Blob) ก่อนส่ง ----------
   คืน Blob เพื่อให้ส่งแบบ multipart ไป backend ได้ตรง ๆ (api/http.ts)
   local mode แปลงเป็น data URL เองใน api/local.ts — null = อ่านรูปไม่ได้ */
export const compressImage = (file: File, max = 900, quality = 0.7): Promise<Blob | null> =>
  new Promise(resolve => {
    if (!file.type.startsWith('image/')) { resolve(null); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) { resolve(null); return; }
      ctx.drawImage(img, 0, 0, w, h);
      try { cv.toBlob(b => resolve(b && b.size > 0 ? b : null), 'image/jpeg', quality); } catch { resolve(null); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });

/* ---------- ตรวจไฟล์สลิป: ชนิด + ขนาด ----------
   [B8] รับเฉพาะรูป (JPG/PNG) — ระบบย่อรูปก่อนส่งให้ Host เปิดดูได้ */
export const SLIP_ACCEPT = 'image/jpeg,image/png';
export const SLIP_MAX_MB = 5;
export function validateSlip(file: File | null): { ok: boolean; reason?: string } {
  if (!file) return { ok: false, reason: 'กรุณาแนบไฟล์สลิปก่อนส่งหลักฐาน' };
  const allowed = ['image/jpeg', 'image/png'];
  if (!allowed.includes(file.type)) {
    return { ok: false, reason: 'รองรับเฉพาะไฟล์ JPG หรือ PNG เท่านั้น กรุณาเลือกไฟล์ใหม่' };
  }
  if (file.size > SLIP_MAX_MB * 1024 * 1024) {
    return { ok: false, reason: `ไฟล์มีขนาดใหญ่เกินไป (สูงสุด ${SLIP_MAX_MB}MB) กรุณาเลือกไฟล์ที่เล็กลง` };
  }
  return { ok: true };
}
