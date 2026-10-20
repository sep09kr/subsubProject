/* =====================================================================
   SubSub · แปลงข้อความแจ้งเตือนเป็นการ์ด LINE Flex Message · notifications/flex.ts   [F1]
   ---------------------------------------------------------------------
   ข้อความยังเขียนที่ messages.ts ที่เดียว (ถ้อยคำเดิมที่อนุมัติแล้ว) — ไฟล์นี้แค่จัดหน้าตา:
     • บรรทัดแรก              → หัวการ์ด (สีตามประเภทแจ้งเตือน + โลโก้)
     • "ป้าย: ค่า"            → แถวข้อมูล (บรรทัดที่ป้ายมีคำว่า "ยอด" = ตัวเลขใหญ่)
     • "👉 ป้าย: https://…"   → ปุ่มกด (ปุ่มแรก = ปุ่มหลัก)
     • บรรทัดอื่น              → ย่อหน้า · บรรทัดว่าง → เว้นช่วง
   ref: https://developers.line.biz/en/docs/messaging-api/using-flex-messages/
   ===================================================================== */
import type { NotificationType } from '@prisma/client';

type Tone = 'brand' | 'success' | 'warn' | 'danger';

/** สีหัวการ์ดตามประเภท (อิงสีโลโก้ SUBSUB! เขียว/เหลือง) */
const TONE_OF: Partial<Record<NotificationType, Tone>> = {
  JOIN_APPROVED: 'success', SLIP_VERIFIED: 'success', GROUP_FULL: 'success', LEAVE_CANCELLED: 'success',
  BILL_DUE_3D: 'warn', BILL_DUE_TODAY: 'warn', BILL_DUE_7D: 'warn', HOST_REMIND: 'warn', SLIP_PENDING: 'warn',
  LEAVE_REQUEST: 'warn', SUB_OVERDUE_1D: 'warn', RENEW_OPEN: 'warn', RENEW_LAST_DAY: 'warn',
  BILL_OVERDUE: 'danger', REMOVED_OVERDUE: 'danger', SLIP_REJECTED: 'danger', JOIN_REJECTED: 'danger',
  SUB_OVERDUE_7D: 'danger', SUB_OVERDUE_ROUND: 'danger', SUB_STILL_USING: 'warn', GROUP_CLOSED: 'danger',
};
const PALETTE: Record<Tone, { bg: string; fg: string; accent: string }> = {
  brand: { bg: '#00B85C', fg: '#FFFFFF', accent: '#00A352' },
  success: { bg: '#00B85C', fg: '#FFFFFF', accent: '#00A352' },
  warn: { bg: '#FFD84D', fg: '#3A2E00', accent: '#00A352' },
  danger: { bg: '#E5484D', fg: '#FFFFFF', accent: '#E5484D' },
};

/* [F2] โรลของผู้รับ + เม็ดสถานะ (ดีไซน์ที่อนุมัติ 20 ต.ค. 2569) */
export type CardRole = 'host' | 'member' | 'personal';
export interface CardContext { role: CardRole; name: string }
const ROLE: Record<CardRole, { label: string; sub: string; bg: string; fg: string }> = {
  host: { label: 'HOST', sub: 'คุณเป็นเจ้าของกลุ่ม', bg: '#FBF3D6', fg: '#8A6508' },
  member: { label: 'MEMBER', sub: 'คุณเป็นสมาชิก', bg: '#E8EEF7', fg: '#3B5C86' },
  personal: { label: 'ส่วนตัว', sub: 'คุณจ่ายเอง', bg: '#EEF0F2', fg: '#4A5560' },
};
type Level = 'red' | 'amber' | 'green' | 'info';
const LEVEL: Record<Level, { bg: string; fg: string }> = {
  red: { bg: '#FDECEC', fg: '#C62828' },
  amber: { bg: '#FFF1CC', fg: '#8A5A00' },
  green: { bg: '#E5F5EA', fg: '#1E7B3A' },
  info: { bg: '#EEF1F4', fg: '#4A5560' },
};
const STATUS: Partial<Record<NotificationType, [Level, string]>> = {
  JOIN_REQUEST: ['amber', 'มีคำขอเข้ากลุ่ม'], SLIP_SUBMITTED: ['amber', 'รอตรวจสลิป'],
  LEAVE_REQUEST: ['info', 'แจ้งออก'], LEAVE_CANCELLED: ['green', 'อยู่ต่อ'],
  JOIN_APPROVED: ['green', 'เข้ากลุ่มแล้ว'], SLIP_VERIFIED: ['green', 'จ่ายแล้ว'],
  SLIP_REJECTED: ['red', 'สลิปถูกปฏิเสธ'], JOIN_REJECTED: ['red', 'สลิปถูกปฏิเสธ'],
  HOST_REMIND: ['amber', 'โฮสต์ฝากเตือน'], BILL_DUE_3D: ['amber', 'อีก 3 วัน'],
  BILL_DUE_TODAY: ['amber', 'ครบกำหนดวันนี้'], BILL_DUE_7D: ['amber', 'อีก 7 วัน'],
  GROUP_CLOSED: ['red', 'ปิดกลุ่มแล้ว'], BILL_OVERDUE: ['red', 'ค้างชำระ'],
  REMOVED_OVERDUE: ['red', 'ถูกนำออก'], MEMBER_LEFT: ['info', 'ออกจากกลุ่ม'],
  GROUP_UPDATED: ['info', 'กลุ่มเปลี่ยนแปลง'], SLIP_PENDING: ['amber', 'สลิปรอตรวจ'],
  HOST_DUE_SUMMARY: ['info', 'สรุปรอบบิล'], JOIN_CANCELLED: ['info', 'ยกเลิกคำขอ'],
  GROUP_FULL: ['green', 'กลุ่มเต็ม'], SUB_OVERDUE_1D: ['red', 'ค้างชำระ'],
  SUB_OVERDUE_7D: ['red', 'ค้างชำระ 7 วัน'], RENEW_OPEN: ['amber', 'ยืนยันต่ออายุ'],
  RENEW_LAST_DAY: ['red', 'วันสุดท้าย'], RENEW_SUMMARY: ['info', 'สรุปการต่ออายุ'],
};
/** [S2] จำนวนรอบที่ค้าง อ่านจากบรรทัด "ค้างชำระ: n รอบ" / "ค้างชำระมา n รอบ" */
const roundsIn = (text: string): string => /ค้างชำระ(?::|มา) (\d+) รอบ/.exec(text)?.[1] ?? '';
const statusOf = (type: NotificationType, role: CardRole, text = ''): [Level, string] | null =>
  type === 'SUB_OVERDUE_ROUND' || type === 'SUB_STILL_USING' ? ['red', `ค้าง ${roundsIn(text)} รอบ`] :
  type === 'REMOVED_OVERDUE' && role === 'host' ? ['info', 'สมาชิกถูกนำออก'] : STATUS[type] ?? null;

/** ลบอีโมจิออกจากหัวข้อ (รวมตัวต่อเนื่อง เช่น ⚠️ 👋🏻) */
const stripEmoji = (t: string): string =>
  t.replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim();

/** ประมาณความกว้างข้อความขนาด xs (px) */
const estWidth = (t: string): number =>
  [...t].reduce((w, ch) => w + (/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(ch) ? 0 : /[A-Z]/.test(ch) ? 8.5 : /\s/.test(ch) ? 3.5 : 7), 0);

/** เม็ด (ป้ายมุมมน) */
const chip = (bg: string, parts: Record<string, unknown>[]) => ({
  type: 'box', layout: 'baseline', spacing: 'sm', backgroundColor: bg, cornerRadius: '20px',
  paddingStart: '10px', paddingEnd: '12px', paddingTop: '3px', paddingBottom: '3px', flex: 0, contents: parts,
});
/** ชื่อกลุ่ม + เม็ดโรล + เม็ดสถานะ (ยาวเกินแถวเดียว → แยก 2 แถว เพราะ Flex ตัดบรรทัด box ให้ไม่ได้) */
function contextBlock(type: NotificationType, ctx: CardContext, text = ''): Record<string, unknown>[] {
  const r = ROLE[ctx.role];
  const st = statusOf(type, ctx.role, text);
  const roleChip = chip(r.bg, [
    { type: 'text', text: r.label, size: 'xs', weight: 'bold', color: r.fg, flex: 0 },
    { type: 'text', text: r.sub, size: 'xs', color: r.fg, flex: 0 },
  ]);
  const chips: Record<string, unknown>[] = [roleChip];
  if (st) {
    const lv = LEVEL[st[0]];
    chips.push(chip(lv.bg, [
      { type: 'text', text: '●', size: 'xxs', color: lv.fg, flex: 0 },
      { type: 'text', text: st[1], size: 'xs', weight: 'bold', color: lv.fg, flex: 0 },
    ]));
  }
  // กว้างพื้นที่การ์ด mega ≈ 268px · ประมาณความกว้างจริง (สระบน/ล่าง วรรณยุกต์ไทยไม่กินที่)
  const oneRow = estWidth(r.label) + estWidth(r.sub) + 28 + (st ? estWidth(st[1]) + 40 : 0) <= 260;
  const rows = oneRow
    ? [{ type: 'box', layout: 'horizontal', spacing: 'sm', margin: 'sm', contents: [...chips, { type: 'filler' }] }]
    : chips.map((c, i) => ({ type: 'box', layout: 'horizontal', margin: i ? 'xs' : 'sm', contents: [c, { type: 'filler' }] }));
  return [
    { type: 'text', text: ctx.name || 'SUBSUB!', size: 'lg', weight: 'bold', color: '#1D2433', wrap: true },
    ...rows,
    { type: 'separator', margin: 'lg' },
  ];
}

const BUTTON_RE = /^👉\s*(.+?):\s*(https:\/\/\S+)\s*$/;
const KV_RE = /^([^:：]{1,24})[:：]\s+(.+)$/;

/** URL สาธารณะของ server (ใช้แสดงโลโก้) — Render ตั้ง RENDER_EXTERNAL_URL ให้เอง */
const publicUrl = (): string =>
  (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');

/** ข้อความสำรอง (ขึ้นในแจ้งเตือนบนหน้าจอล็อก/รายการแชท) — ไม่เกิน 400 ตัวอักษร */
export function altTextOf(text: string): string {
  const plain = text
    .split('\n')
    .filter((l) => !BUTTON_RE.test(l.trim()))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > 400 ? plain.slice(0, 397) + '...' : plain || 'SUBSUB!';
}

/** แปลงข้อความ (จาก messages.ts) เป็น Flex bubble */
export function toFlexBubble(type: NotificationType, text: string, ctx?: CardContext): Record<string, unknown> {
  const tone = TONE_OF[type] ?? 'brand';
  const c = PALETTE[tone];
  const lines = text.split('\n').map((l) => l.trim());
  const title = stripEmoji(lines.shift() || '') || 'SUBSUB!'; // หัวการ์ดไม่ใส่อีโมจิ (ข้อความสำรอง/หน้าจอล็อกยังมีเหมือนเดิม)

  const body: Record<string, unknown>[] = [];
  const buttons: { label: string; uri: string }[] = [];
  let gap = false;
  const push = (box: Record<string, unknown>) => {
    if (gap && body.length) box.margin = 'lg';
    gap = false;
    body.push(box);
  };
  for (const l of lines) {
    if (!l) { gap = true; continue; }
    const b = BUTTON_RE.exec(l);
    if (b) { buttons.push({ label: b[1].slice(0, 40), uri: b[2] }); continue; }
    const kv = KV_RE.exec(l);
    if (kv && !/https?:\/\//.test(l)) {
      const [, label, value] = kv;
      if (/ยอด/.test(label)) {
        push({ type: 'box', layout: 'vertical', contents: [
          { type: 'text', text: label, size: 'xs', color: '#8A8A8A' },
          { type: 'text', text: value, size: 'xxl', weight: 'bold', color: c.accent, wrap: true },
        ] });
      } else {
        push({ type: 'box', layout: 'horizontal', spacing: 'md', contents: [
          { type: 'text', text: label, size: 'sm', color: '#8A8A8A', flex: 2, wrap: true },
          { type: 'text', text: value, size: 'sm', color: '#222222', weight: 'bold', flex: 3, wrap: true, align: 'end' },
        ] });
      }
      continue;
    }
    push({ type: 'text', text: l, size: 'sm', color: '#444444', wrap: true });
  }

  const logo = publicUrl();
  const header: Record<string, unknown> = {
    type: 'box', layout: 'horizontal', spacing: 'md', paddingAll: '16px', backgroundColor: c.bg,
    contents: [
      ...(logo ? [{ type: 'image', url: `${logo}/favicon.png`, size: '40px', aspectMode: 'fit', flex: 0 }] : []),
      { type: 'text', text: title, weight: 'bold', size: 'md', color: c.fg, wrap: true, gravity: 'center' },
    ],
  };
  const bubble: Record<string, unknown> = {
    type: 'bubble', size: 'mega', header,
    body: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '16px',
      contents: ctx
        ? [...contextBlock(type, ctx, text), ...body.map((b, i) => (i === 0 ? { ...b, margin: 'lg' } : b))]
        : body.length ? body : [{ type: 'text', text: ' ', size: 'xs' }] },
  };
  if (buttons.length) {
    bubble.footer = { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '12px',
      contents: buttons.map((x, i) => ({
        type: 'button', height: 'sm', style: i === 0 ? 'primary' : 'link', color: i === 0 ? c.accent : undefined,
        action: { type: 'uri', label: x.label, uri: x.uri },
      })) };
  }
  return bubble;
}

/** ข้อความ Flex พร้อมส่ง (messages[] ของ push API) */
export function toFlexMessage(type: NotificationType, text: string, ctx?: CardContext): Record<string, unknown> {
  // หน้าจอล็อกเห็นแค่ altText → ขึ้นต้นด้วยโรล + ชื่อกลุ่ม เช่น [HOST · Netflix]
  const alt = ctx ? altTextOf(`[${ROLE[ctx.role].label} · ${ctx.name}] ${text}`) : altTextOf(text);
  return { type: 'flex', altText: alt, contents: toFlexBubble(type, text, ctx) };
}

