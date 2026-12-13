/* =====================================================================
   SubSub · ข้อความแจ้งเตือน LINE ทั้งหมด · notifications/messages.ts
   ---------------------------------------------------------------------
   ข้อความตามไฟล์ SubSub_LINE_Notifications_review.xlsx + _more.xlsx (ทีมอนุมัติ 14 ต.ค. 2569)
   สไตล์: ไม่มีคำลงท้าย ครับ/ค่ะ
   แก้ถ้อยคำที่นี่ที่เดียว — service อื่นเรียกใช้ผ่านฟังก์ชันด้านล่าง
   ลิงก์ = LIFF URL + path ในแอป (กดแล้วเปิดหน้านั้นใน LINE ทันที)
   ===================================================================== */
import { env } from '../common/env';
import { parts } from '../common/billing/date.util';
import type { ISODate } from '../common/billing/types';

const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** '2026-10-20' → '20 ต.ค. 2569' */
export function thDate(iso: ISODate | null | undefined): string {
  if (!iso) return '-';
  const p = parts(iso);
  return `${p.d} ${TH_MON[p.m - 1]} ${p.y + 543}`;
}

/** 1234.5 → '1,234.50' */
export const baht = (n: number | string): string =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ลิงก์เปิดแอปผ่าน LIFF ไปที่ path ที่กำหนด ('' ถ้าไม่ได้ตั้ง LIFF_ID) */
export const liffLink = (path: string): string =>
  env.liffId ? `https://liff.line.me/${env.liffId}${path}` : '';

/** หน้าในแอป */
export const page = {
  hostGroup: (gid: string) => `/group/${gid}`,
  memberGroup: (gid: string) => `/member/group/${gid}`,
  sub: (sid: string) => `/sub/${sid}`,
};

/** บรรทัด "👉 ป้าย: ลิงก์" — ถ้าไม่มีลิงก์ (null) ก็ไม่ใส่บรรทัดนี้ */
const go = (label: string, path: string): string | null => {
  const url = liffLink(path);
  return url ? `👉 ${label}: ${url}` : null;
};

/** ต่อบรรทัด (null = ข้ามบรรทัดนั้น) แล้วตัดบรรทัดว่างที่เกิน */
const join = (...lines: (string | null)[]): string =>
  lines
    .filter((l): l is string => l !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/* =====================================================================
   ถึงโฮสต์
   ===================================================================== */

/** 1 · JOIN_REQUEST — มีคนขอเข้ากลุ่ม + แนบสลิปแรกเข้า */
export const joinRequest = (p: {
  name: string;
  group: string;
  amount: number;
  /** [Y2] แยกยอด: รายเดือนมีเงินประกัน · รายปีไม่มี (deposit = 0) */
  first: number;
  deposit: number;
  gid: string;
}) =>
  join(
    'มีสมาชิกใหม่ขอเข้ากลุ่ม! ตรวจสลิปด่วน',
    '',
    `คุณ ${p.name} ขอเข้ากลุ่ม ${p.group} และแนบสลิปค่าแรกเข้ามาแล้ว`,
    '',
    `ยอดเงิน: ${baht(p.amount)} บาท`,
    p.deposit > 0
      ? `ประกอบด้วย: ค่าบริการ ${baht(p.first)} + เงินประกัน ${baht(p.deposit)} บาท`
      : `ประกอบด้วย: ค่าบริการ ${baht(p.first)} บาท (ไม่มีเงินประกัน)`,
    go('ดูสลิปและยืนยัน', page.hostGroup(p.gid)),
    '',
    'อย่าลืมเข้าไปตรวจความถูกต้องนะ น้อง SUBSUB รอเช็กอยู่!',
  );

/** 2 · SLIP_SUBMITTED — สมาชิกส่งสลิปรอบบิล */
export const slipSubmitted = (p: { name: string; group: string; amount: number; gid: string }) =>
  join(
    'มีเงินเข้าแล้ว! ตรวจสอบสลิปด่วน',
    '',
    `คุณ ${p.name} จากกลุ่ม ${p.group} แจ้งชำระเงินเข้ามาแล้ว`,
    '',
    `ยอดเงิน: ${baht(p.amount)} บาท`,
    go('ดูสลิปและยืนยัน', page.hostGroup(p.gid)),
    '',
    'อย่าลืมเข้าไปตรวจความถูกต้องนะ น้อง SUBSUB รอเช็กอยู่!',
  );

/** 3 · LEAVE_REQUEST — สมาชิกแจ้งขอออก */
export const leaveRequest = (p: {
  name: string;
  group: string;
  effective: ISODate;
  waived: ISODate | null;
  gid: string;
}) =>
  join(
    'สมาชิกแจ้งขอออกจากกลุ่ม',
    '',
    `คุณ ${p.name} แจ้งขอออกจากกลุ่ม ${p.group}`,
    '',
    `มีผลวันที่: ${thDate(p.effective)}`,
    `สถานะการเงิน: ${
      p.waived
        ? `รอบสุดท้าย (${thDate(p.waived)}) ใช้เงินประกันจ่ายแทน ไม่ต้องเก็บเพิ่ม`
        : 'ใช้งานถึงสิ้นรอบที่จ่ายไว้ ไม่ต้องเก็บเพิ่ม'
    }`,
    '',
    'ไม่ต้องกดยืนยันอะไรนะ ระบบจะนำออกให้อัตโนมัติในวันที่มีผล (สมาชิกยกเลิกได้ภายใน 7 วัน)',
    go('ดูรายละเอียดสมาชิก', page.hostGroup(p.gid)),
  );

/** 4 · LEAVE_CANCELLED — สมาชิกยกเลิกการแจ้งออก */
export const leaveCancelled = (p: { name: string; group: string; gid: string }) =>
  join(
    'เปลี่ยนใจแล้ว อยู่ต่อจ้า',
    '',
    `คุณ ${p.name} ยกเลิกการแจ้งออกจากกลุ่ม ${p.group} แล้ว`,
    'จากนี้จะเรียกเก็บค่าบริการตามรอบปกติเหมือนเดิม',
    '',
    go('ดูรายละเอียดกลุ่ม', page.hostGroup(p.gid)),
  );

/** 13b · REMOVED_OVERDUE (ถึงโฮสต์) */
export const removedOverdueHost = (p: { name: string; group: string; gid: string; deposit: boolean }) =>
  join(
    'สมาชิกถูกนำออกอัตโนมัติ',
    '',
    `คุณ ${p.name} ค้างชำระกลุ่ม ${p.group} ครบ 10 วัน ระบบจึงนำออกจากกลุ่ม${p.deposit ? 'และยึดเงินประกัน' : ''}แล้ว`,
    'ตอนนี้มีที่ว่าง 1 ที่ ชวนเพื่อนใหม่เข้ากลุ่มได้เลย',
    '',
    go('ดูกลุ่ม/รหัสเชิญ', page.hostGroup(p.gid)),
  );

/** 14b · MEMBER_LEFT (ถึงโฮสต์) */
export const memberLeftHost = (p: { name: string; group: string; gid: string }) =>
  join(
    `คุณ ${p.name} ออกจากกลุ่ม ${p.group} เรียบร้อยแล้ว`,
    '',
    'ตอนนี้มีที่ว่าง 1 ที่ ชวนเพื่อนใหม่เข้ากลุ่มได้เลย',
    '',
    go('ดูกลุ่ม/รหัสเชิญ', page.hostGroup(p.gid)),
  );

/* =====================================================================
   ถึงสมาชิก
   ===================================================================== */

/** 5 · JOIN_APPROVED */
export const joinApproved = (p: { group: string; gid: string }) =>
  join(
    'เข้าร่วมกลุ่มสำเร็จ',
    '',
    `คำขอเข้าร่วมกลุ่ม ${p.group} ของคุณได้รับการอนุมัติแล้ว เริ่มใช้งานได้เลย และดูกำหนดชำระรอบถัดไปได้ในแอป`,
    '',
    go('ตรวจสอบรายละเอียด', page.memberGroup(p.gid)),
  );

/** 6 · SLIP_VERIFIED */
export const slipVerified = (p: { group: string }) =>
  join(
    'เย้! โฮสต์ยืนยันยอดเงินให้แล้ว',
    '',
    `รายการชำระเงินของคุณในกลุ่ม ${p.group} ได้รับการตรวจสอบและยืนยันเรียบร้อยแล้ว`,
    '',
    'สถานะ: จ่ายแล้ว ✅',
    '',
    'ขอบคุณที่ชำระนะ น้อง SUBSUB แฮปปี้มาก!',
  );

/** 7 · JOIN_REJECTED / SLIP_REJECTED */
export const slipRejected = (p: { group: string; reason: string; gid: string }) =>
  join(
    'อ๊ะ... สลิปใบนี้มีปัญหาเล็กน้อย',
    '',
    `รายการชำระเงินของกลุ่ม ${p.group} ถูกปฏิเสธ`,
    `เหตุผล: ${p.reason}`,
    '',
    'รบกวนตรวจสอบแล้ว "อัปโหลดสลิปใหม่อีกครั้ง" นะ ถ้ามีข้อสงสัย ทักถามโฮสต์ได้โดยตรงเลย',
    '',
    go('อัปโหลดสลิปใหม่', page.memberGroup(p.gid)),
  );

/** 8 · HOST_REMIND */
export const hostRemind = (p: { group: string; amount: number; due: ISODate | null; gid: string }) =>
  join(
    'โฮสต์ฝากเตือนมาจ้า',
    '',
    `ถึงเวลาชำระค่าบริการกลุ่ม ${p.group} แล้ว`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    p.due ? `ครบกำหนด: ${thDate(p.due)}` : null,
    go('ชำระเงินและแนบสลิป', page.memberGroup(p.gid)),
    '',
    'จ่ายแล้วกลุ่มก็แฮปปี้ น้อง SUBSUB ก็แฮปปี้!',
  );

/** 9 · BILL_DUE_3D (กลุ่ม) */
export const billDue3d = (p: { group: string; amount: number; due: ISODate; gid: string }) =>
  join(
    'อีก 3 วัน จะถึงกำหนดชำระค่าบริการ',
    '',
    `ค่าบริการของกลุ่ม ${p.group} ของคุณจะครบกำหนดในวันที่ ${thDate(p.due)}`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    go('ชำระล่วงหน้าได้เลย', page.memberGroup(p.gid)),
  );

/** 10 · BILL_DUE_TODAY (กลุ่ม) */
export const billDueToday = (p: { group: string; amount: number; account: string; gid: string }) =>
  join(
    'วันนี้ครบกำหนดชำระเงินแล้ว!',
    '',
    `ถึงเวลาชำระค่าบริการของกลุ่ม ${p.group} ประจำรอบนี้แล้ว เพื่อความสะดวกของทุกคนในกลุ่ม รบกวนชำระเงินภายในวันนี้นะ`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    `โอนเข้า: ${p.account}`,
    go('ชำระเงินและแนบสลิป', page.memberGroup(p.gid)),
  );

/** 11 · GROUP_CLOSED */
export const groupClosed = (p: { group: string; deposit: boolean }) =>
  join(
    `กลุ่ม ${p.group} ปิดแล้ว`,
    '',
    'โฮสต์ได้ปิดกลุ่มนี้แล้ว จะไม่มีการเรียกเก็บค่าบริการรอบถัดไปอีก',
    'ประวัติค่าใช้จ่ายที่ผ่านมายังดูได้ในหน้าภาพรวม',
    '',
    p.deposit
      ? 'หากมีเรื่องเงินประกันหรือยอดคงค้าง ทักคุยกับโฮสต์ได้โดยตรงเลย'
      : 'หากมียอดคงค้าง ทักคุยกับโฮสต์ได้โดยตรงเลย',
  );

/** 12 · BILL_OVERDUE — เลยกำหนด 5 วัน */
export const billOverdue = (p: {
  group: string;
  amount: number;
  daysLate: number;
  kickDate: ISODate | null;
  gid: string;
  deposit: boolean;
}) =>
  join(
    'ค่าบริการค้างชำระ',
    '',
    `ค่าบริการกลุ่ม ${p.group} เลยกำหนดมาแล้ว ${p.daysLate} วัน`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    p.kickDate
      ? `⚠️ ถ้ายังไม่ชำระภายในวันที่ ${thDate(p.kickDate)} ระบบจะนำคุณออกจากกลุ่มอัตโนมัติ${p.deposit ? ' และยึดเงินประกัน' : ''}`
      : `⚠️ ถ้ายังไม่ชำระ ระบบจะนำคุณออกจากกลุ่มอัตโนมัติ${p.deposit ? ' และยึดเงินประกัน' : ''}`,
    go('ชำระเงินและแนบสลิป', page.memberGroup(p.gid)),
  );

/** 13 · REMOVED_OVERDUE (ถึงสมาชิก) */
export const removedOverdueMember = (p: { group: string; deposit: boolean }) =>
  join(
    `คุณถูกนำออกจากกลุ่ม ${p.group}`,
    '',
    `เนื่องจากค้างชำระครบ 10 วัน ระบบจึงนำออกจากกลุ่มอัตโนมัติ${p.deposit ? ' และยึดเงินประกัน' : ''}แล้ว`,
    'ถ้าอยากกลับเข้ากลุ่ม ขอรหัสเชิญใหม่จากโฮสต์ได้เลย',
  );

/** 14 · MEMBER_LEFT (ถึงสมาชิก) */
export const memberLeftMember = (p: { group: string }) =>
  join(
    `ออกจากกลุ่ม ${p.group} เรียบร้อยแล้ว`,
    '',
    'ขอบคุณที่แชร์กันมานะ ประวัติค่าใช้จ่ายยังดูได้ในหน้าภาพรวม',
    'ไว้เจอกันใหม่ น้อง SUBSUB รออยู่!',
  );

/* =====================================================================
   SUB! ส่วนตัว
   ===================================================================== */

/** 15 · BILL_DUE_3D (ส่วนตัว) */
export const subDue3d = (p: { service: string; amount: number; due: ISODate; sid: string }) =>
  join(
    'อีก 3 วัน จะถึงกำหนดชำระค่าบริการ',
    '',
    `บริการ ${p.service} ของคุณจะครบกำหนดชำระในวันที่ ${thDate(p.due)}`,
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    go('จ่ายเงินแล้ว', page.sub(p.sid)),
  );

/** 16 · BILL_DUE_TODAY (ส่วนตัว) */
export const subDueToday = (p: { service: string; amount: number; sid: string }) =>
  join(
    'วันนี้! ครบกำหนดชำระค่าบริการ',
    '',
    `วันนี้เป็นวันครบกำหนดชำระค่าบริการ ${p.service} ของคุณ`,
    `ยอดที่ต้องชำระ: ${baht(p.amount)} บาท`,
    go('จ่ายเงินแล้ว', page.sub(p.sid)),
  );

/* =====================================================================
   ชุดเพิ่มเติม (A–G)
   ===================================================================== */

/** A · GROUP_UPDATED — โฮสต์แก้ราคา/จำนวนคน/วันตัดรอบ (ถึงสมาชิก) */
export const groupUpdated = (p: {
  group: string;
  price?: { before: number; after: number; from: ISODate } | null;
  schedule?: { day: number; from: ISODate } | null;
  gid: string;
}) =>
  join(
    'โฮสต์อัปเดตรายละเอียดกลุ่ม',
    '',
    `กลุ่ม ${p.group} มีการเปลี่ยนแปลง`,
    '',
    p.price
      ? `ค่าบริการต่อคน: ${baht(p.price.before)} → ${baht(p.price.after)} บาท (มีผลรอบ ${thDate(p.price.from)})`
      : null,
    p.schedule ? `วันตัดรอบใหม่: ทุกวันที่ ${p.schedule.day} (เริ่ม ${thDate(p.schedule.from)})` : null,
    '',
    'รอบปัจจุบันยังจ่ายยอดเดิมตามปกตินะ',
    go('ดูรายละเอียดกลุ่ม', page.memberGroup(p.gid)),
  );

/** B · SLIP_PENDING — สลิปรอตรวจเกิน 24 ชม. (ถึงโฮสต์) */
export const slipPending = (p: {
  names: string[];
  group: string;
  since: string; // timestamp ISO ของสลิปที่ค้างนานสุด
  amount: number; // ยอดรวมของสลิปที่ค้าง
  gid: string;
}) => {
  const th = new Date(new Date(p.since).getTime() + 7 * 3600_000); // เวลาไทย
  const hhmm = `${String(th.getUTCHours()).padStart(2, '0')}:${String(th.getUTCMinutes()).padStart(2, '0')}`;
  const day = thDate(th.toISOString().slice(0, 10));
  const who =
    p.names.length === 1
      ? `สลิปของคุณ ${p.names[0]}`
      : `สลิปของ ${p.names.join(', ')} (${p.names.length} ใบ)`;
  return join(
    'มีสลิปรอตรวจค้างอยู่นะ',
    '',
    `${who} ในกลุ่ม ${p.group} ส่งมาตั้งแต่ ${day} เวลา ${hhmm} น. ยังรอโฮสต์ตรวจอยู่`,
    '',
    `ยอดเงิน${p.names.length > 1 ? 'รวม' : ''}: ${baht(p.amount)} บาท`,
    go('ดูสลิปและยืนยัน', page.hostGroup(p.gid)),
    '',
    'สมาชิกรออยู่น้า น้อง SUBSUB ช่วยเตือนอีกแรง!',
  );
};

/** C · HOST_DUE_SUMMARY — สรุปวันครบกำหนด (ถึงโฮสต์) */
export const hostDueSummary = (p: {
  group: string;
  due: ISODate;
  paid: number;
  total: number;
  waiting: string[];
  unpaid: string[];
  gid: string;
}) =>
  p.paid >= p.total
    ? join(`กลุ่ม ${p.group} รอบ ${thDate(p.due)} ทุกคนจ่ายครบแล้ว เยี่ยมไปเลย`)
    : join(
        `สรุปวันครบกำหนด กลุ่ม ${p.group}`,
        '',
        `วันนี้ครบกำหนดชำระรอบ ${thDate(p.due)} แล้ว`,
        '',
        `✅ จ่ายแล้ว: ${p.paid}/${p.total} คน`,
        p.waiting.length ? `⏳ รอตรวจสลิป: ${p.waiting.join(', ')}` : null,
        p.unpaid.length ? `❌ ยังไม่จ่าย: ${p.unpaid.join(', ')}` : null,
        '',
        p.unpaid.length ? 'กดเตือนสมาชิกที่ยังไม่จ่ายได้ในแอปเลย' : null,
        go('ดูสถานะสมาชิก', page.hostGroup(p.gid)),
      );

/** D · JOIN_CANCELLED — สมาชิกยกเลิกคำขอเข้ากลุ่ม (ถึงโฮสต์) */
export const joinCancelled = (p: { name: string; group: string; gid: string }) =>
  join(
    'คำขอเข้ากลุ่มถูกยกเลิก',
    '',
    `คุณ ${p.name} ยกเลิกคำขอเข้ากลุ่ม ${p.group} แล้ว`,
    'ที่นั่งว่างกลับมา 1 ที่ ชวนเพื่อนคนอื่นต่อได้เลย',
    '',
    'ถ้าได้รับเงินแรกเข้ามาแล้ว อย่าลืมโอนคืนให้สมาชิกด้วยนะ',
    go('ดูกลุ่ม/รหัสเชิญ', page.hostGroup(p.gid)),
  );

/** E · BILL_DUE_7D — อีก 7 วัน รอบรายปี (กลุ่ม) */
export const billDue7d = (p: { group: string; amount: number; due: ISODate; gid: string }) =>
  join(
    'อีก 7 วัน ถึงรอบจ่ายรายปีแล้ว',
    '',
    `ค่าบริการรายปีของกลุ่ม ${p.group} จะครบกำหนดวันที่ ${thDate(p.due)}`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    'เตรียมงบไว้ล่วงหน้าได้เลย (ส่งสลิปได้ตั้งแต่ 3 วันก่อนครบกำหนด)',
    go('ดูรายละเอียด', page.memberGroup(p.gid)),
  );

/** E2 · BILL_DUE_7D — อีก 7 วัน รอบรายปี (ส่วนตัว) */
export const subDue7d = (p: { service: string; amount: number; due: ISODate; sid: string }) =>
  join(
    'อีก 7 วัน ถึงรอบจ่ายรายปีแล้ว',
    '',
    `บริการ ${p.service} ของคุณจะครบกำหนดวันที่ ${thDate(p.due)}`,
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    go('จ่ายเงินแล้ว', page.sub(p.sid)),
  );

/** G · GROUP_FULL — กลุ่มเต็ม (ถึงโฮสต์) */
export const groupFull = (p: { group: string; slots: number; gid: string }) =>
  join(
    'กลุ่มเต็มแล้ว!',
    '',
    `กลุ่ม ${p.group} มีสมาชิกครบ ${p.slots}/${p.slots} คนแล้ว`,
    'ไม่ต้องแจกรหัสเชิญเพิ่มแล้ว ทุกคนเริ่มหารค่าบริการกันได้เลย',
    '',
    go('ดูรายละเอียดกลุ่ม', page.hostGroup(p.gid)),
  );

/* =====================================================================
   [S1] ค้างชำระ รายการเดี่ยว (ทีมอนุมัติ 16 ต.ค. 2569)
   ===================================================================== */

/** H1 · SUB_OVERDUE_1D — เลยกำหนด 1 วัน ยังไม่กด "จ่ายเงินแล้ว" */
export const subOverdue1d = (p: { service: string; amount: number; due: ISODate; sid: string }) =>
  join(
    'เลยกำหนดชำระมา 1 วันแล้วนะ',
    '',
    `บริการ ${p.service} ของคุณครบกำหนดชำระเมื่อวันที่ ${thDate(p.due)}`,
    '',
    `ยอดชำระ: ${baht(p.amount)} บาท`,
    go('กดจ่ายเงินแล้ว', page.sub(p.sid)),
    '',
    'จ่ายแล้วอย่าลืมกด "จ่ายเงินแล้ว" ในแอปนะ น้อง SUBSUB จะได้ไม่เตือนซ้ำ!',
  );

/** H2 · SUB_OVERDUE_7D — ค้างชำระครบ 7 วัน */
export const subOverdue7d = (p: { service: string; since: ISODate; rounds: number; total: number; sid: string }) =>
  join(
    'ค้างชำระมา 7 วันแล้ว!',
    '',
    `บริการ ${p.service} ของคุณยังไม่ได้กดจ่ายตั้งแต่วันที่ ${thDate(p.since)}`,
    '',
    `ค้างชำระ: ${p.rounds} รอบ`,
    `ยอดรวม: ${baht(p.total)} บาท`,
    go('ดูรายละเอียด', page.sub(p.sid)),
    '',
    'จ่ายแล้วกด "จ่ายเงินแล้ว" ได้เลย ถ้าเลิกใช้บริการนี้แล้ว ลบรายการออกได้ในหน้ารายละเอียดนะ',
  );

/** H3 · SUB_OVERDUE_ROUND — ขึ้นรอบใหม่ทั้งที่ยังค้าง (รอบที่ 2, 3) */
export const subOverdueRound = (p: { service: string; since: ISODate; rounds: number; total: number; sid: string }) =>
  join(
    `ค้างชำระ ${p.rounds} รอบแล้ว!`,
    '',
    `บริการ ${p.service} ของคุณยังไม่ได้กดจ่ายตั้งแต่วันที่ ${thDate(p.since)}`,
    '',
    `ค้างชำระ: ${p.rounds} รอบ`,
    `ยอดรวม: ${baht(p.total)} บาท`,
    go('ดูรายละเอียด', page.sub(p.sid)),
    '',
    'ลืมกดหรือเปล่า? จ่ายแล้วกด "จ่ายเงินแล้ว" ได้เลย น้อง SUBSUB จะได้ไม่เตือนซ้ำ',
  );

/** H4 · SUB_STILL_USING — ค้างครบ 4 รอบ ถามครั้งเดียวว่ายังใช้อยู่ไหม */
export const subStillUsing = (p: { service: string; since: ISODate; rounds: number; total: number; sid: string }) =>
  join(
    'ยังใช้บริการนี้อยู่ไหม?',
    '',
    `บริการ ${p.service} ของคุณค้างชำระมา ${p.rounds} รอบแล้ว`,
    '',
    `ค้างตั้งแต่: ${thDate(p.since)}`,
    `ยอดรวม: ${baht(p.total)} บาท`,
    go('ดูรายละเอียด', page.sub(p.sid)),
    '',
    'จ่ายแล้วกด "จ่ายเงินแล้ว" ได้เลย ถ้าเลิกใช้แล้ว ลบรายการออกได้ในหน้ารายละเอียด น้อง SUBSUB จะได้ไม่เตือนซ้ำ',
  );

/* =====================================================================
   [Y1] รายปี: ยืนยันต่ออายุ (ทีมอนุมัติ 16 ต.ค. 2569)
   ===================================================================== */

/** RENEW_OPEN — เปิดช่วงยืนยันต่ออายุ (ถึงสมาชิก) */
export const renewOpen = (p: { group: string; renewal: ISODate; close: ISODate; amount: number; gid: string }) =>
  join(
    'ถึงเวลายืนยันต่ออายุรายปีแล้ว',
    '',
    `กลุ่ม ${p.group} จะต่ออายุรอบใหม่วันที่ ${thDate(p.renewal)}`,
    '',
    `ยอดรอบปีหน้า: ${baht(p.amount)} บาท`,
    go('อยู่ต่อหรือแจ้งออก', page.memberGroup(p.gid)),
    '',
    `กดตอบในแอปภายใน ${thDate(p.close)} นะ ถ้าไม่ตอบ ระบบจะแจ้งออกให้อัตโนมัติ`,
  );

/** RENEW_LAST_DAY — วันสุดท้ายของช่วงยืนยัน (ถึงสมาชิกที่ยังไม่ตอบ) */
export const renewLastDay = (p: { group: string; renewal: ISODate; gid: string }) =>
  join(
    'วันนี้วันสุดท้ายแล้วนะ!',
    '',
    `คุณยังไม่ได้ยืนยันต่ออายุกลุ่ม ${p.group} (รอบ ${thDate(p.renewal)})`,
    'ถ้าไม่ตอบภายในวันนี้ ระบบจะแจ้งออกให้อัตโนมัติ และต้องขอรหัสเชิญใหม่ถ้าอยากกลับมา',
    '',
    go('ตอบเลย', page.memberGroup(p.gid)),
    '',
    'น้อง SUBSUB ไม่อยากให้พลาดนะ!',
  );

/** RENEW_SUMMARY — สรุปผลหลังปิดช่วงยืนยัน (ถึงโฮสต์) */
export const renewSummary = (p: { group: string; renewal: ISODate; stay: string[]; leave: string[]; gid: string }) =>
  join(
    `สรุปการต่ออายุ กลุ่ม ${p.group}`,
    '',
    `รอบใหม่เริ่ม ${thDate(p.renewal)}`,
    '',
    p.stay.length ? `✅ อยู่ต่อ: ${p.stay.join(', ')} (${p.stay.length} คน)` : '✅ อยู่ต่อ: - (0 คน)',
    ...(p.leave.length
      ? [`🚪 ออก: ${p.leave.join(', ')}`, '', `มีที่ว่าง ${p.leave.length} ที่ ชวนเพื่อนใหม่เข้ากลุ่มได้เลย`]
      : ['ทุกคนอยู่ต่อครบ 🎉']),
    go('ดูกลุ่ม/รหัสเชิญ', page.hostGroup(p.gid)),
  );
