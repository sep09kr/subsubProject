/* =====================================================================
   SubSub · TypeScript types · shared/types.ts
   ---------------------------------------------------------------------
   นิยามชนิดข้อมูลกลางของระบบ — ใช้ร่วมกันทั้ง frontend และ backend
   (โฟลเดอร์ src/shared/ ห้าม import React / Vite / DOM / localStorage
    เพื่อให้ย้ายไปเป็น packages/shared ใน monorepo ได้ทันที)
   ---------------------------------------------------------------------
   ชื่อช่องตรงกับ Data Dictionary v5 (ชีต "ชื่อในโค้ด frontend")
   ช่องที่ขึ้นต้นด้วย _ = ช่องที่เพิ่มหลังเล่ม — backend map เป็นชื่อ DB ตาม Dictionary
   ---------------------------------------------------------------------
   วันที่ทั้งระบบ:
     • ISODate   = 'YYYY-MM-DD' ตาม "ปฏิทินไทย" (Asia/Bangkok, UTC+7)
     • timestamp = ISO เต็ม เช่น submitted_at (เก็บเป็น UTC แต่แสดงผลเป็นเวลาไทยเสมอ)
   ===================================================================== */

/* ---------- ค่าคงที่ที่เป็นชุดตายตัว (union type) ---------- */
export type Role          = 'Host' | 'Member';
/** Inactive ถูกตัดออก (Dictionary ประเด็น #5) — คนที่ออกแล้วดูจาก left_date */
export type MemberStatus  = 'Active' | 'Pending';
export type PaymentStatus = 'Verified' | 'Waiting' | 'Rejected';
export type Category      = 'Entertainment' | 'Music' | 'Productivity' | 'Other';
/** รอบบิลที่ระบบรองรับ (ตัด quarter/half ที่ไม่มีใน Dictionary ออก) */
export type BillingCycleKind = 'monthly' | 'yearly';
/** สถานะเงินประกันรายคน (Dictionary: Group_Member.deposit_status) */
export type DepositStatus = 'HELD' | 'USED' | 'FORFEITED';
/** ประเภทการจ่าย: join = แรกเข้า (pro-rata + เงินประกัน), cycle = ค่าบริการรายรอบ */
export type PaymentKind   = 'join' | 'cycle';

/** 'YYYY-MM-DD' ตามปฏิทินไทย */
export type ISODate = string;

/* สถานะที่ UI ฝั่ง Host ใช้แสดง (map มาจาก BillStatus ด้วย deriveStatus) */
export type UiStatus = 'paid' | 'review' | 'rejected' | 'upcoming' | 'unpaid' | 'overdue' | 'leaving';

/* เหตุผลที่สมาชิกหลุดจากกลุ่ม (ปล่อย slot)
   [H5] ตัด 'host' ออก — โฮสต์ไม่มีสิทธิ์นำสมาชิกออกจากกลุ่ม */
export type LeftReason = 'overdue' | 'left' | 'closed' | 'cancelled';

/* ---------- ช่วงตารางรอบบิลในอดีต [C3 · ทางเลือก A] ----------
   เมื่อโฮสต์เปลี่ยนวันตัดรอบ/ประเภทรอบ ตารางเดิมจะ "ปิด" ที่ until (ไม่รวม until)
   รอบสุดท้ายของตารางเดิมที่ถูกตัดสั้นลง = "รอบเชื่อม" คิดเงินตามสัดส่วนวัน */
export interface CycleSegment {
  anchor: ISODate;            // วันเริ่มรอบแรกของตารางนั้น
  day: number;                // วันตัดรอบ 1–31
  cycle: BillingCycleKind;
  until: ISODate;             // วันเริ่มตารางถัดไป (exclusive)
}

/* ---------- ตาราง User ---------- */
export interface User {
  user_id: string;
  line_uid: string;
  display_name: string;
  pic_user: string;
}

/* ---------- ตาราง Group ---------- */
export interface Group {
  group_id: string;
  user_id: string;            // host (Dictionary แนะนำชื่อ DB = host_id)
  service_name: string;
  total_price: string;        // DECIMAL(10,2) เก็บเป็น string กันปัญหาทศนิยม
  max_slots: number;
  billing_date: string;       // ISODate — anchor ของ "ตารางรอบบิลปัจจุบัน"
  invite_code: string;
  _invite_cycle?: string;     // [#12] รอบบิลที่รหัสเชิญนี้ใช้ได้
  category: Category;
  bank_name: string;
  bank_account: string;
  account_holder: string;
  _billing_cycle?: BillingCycleKind;
  _billing_day?: number;      // [B7] วันที่ตัดรอบที่ Host เลือก (1–31)
  _cycle_history?: CycleSegment[]; // [C3] ตารางรอบบิลก่อนเปลี่ยนวันตัดรอบ
  _created_at?: string;       // ISODate วันที่สร้างกลุ่ม
  _closed_at?: string | null; // ปิดกลุ่ม (soft delete) — Dictionary: deleted_at
  /* [M7/B12] ประวัติราคา/ช่อง — from = ISODate "วันเริ่มรอบบิล" แรกที่ราคานี้มีผล */
  _pricing_history?: { from: string; price: string; max_slots: number }[];
}

/* ---------- ตาราง Group_Member ---------- */
export interface Member {
  member_id: string;
  group_id: string;
  user_id: string;
  joined_date: string;        // ISODate วันที่กดขอเข้า (ใช้คิด pro-rata)
  approved_at?: string | null;// [C2] timestamp ที่โฮสต์อนุมัติเข้ากลุ่ม — เส้นตายค้างชำระนับจากวันนี้ถ้าอนุมัติช้า
  role: Role;
  status: MemberStatus;
  deposit_amount?: string | null;      // ยอดเงินประกันที่วางไว้ (รายเดือน = 1 ส่วนแบ่ง, รายปี = 0)
  deposit_status?: DepositStatus | null;
  leaving?: boolean;          // [M4] แจ้งประสงค์ออกแล้ว
  _leave_at?: string;         // ISODate วันที่กดแจ้งออก (Dictionary: leave_requested_at)
  _leave_effective?: string;  // ISODate วันที่ออกจริง (Dictionary: leave_effective_date)
  _waived_cycles?: string[];  // รอบบิลที่ใช้เงินประกันจ่ายแทน
  _reminded_at?: string;      // timestamp ที่ Host กดแจ้งเตือนล่าสุด [B5]
  _removed_reason?: LeftReason;
  left_date?: string | null;  // ISODate วันที่ออกจากกลุ่ม — null = ยังอยู่
}

/* ---------- ตาราง Payment ---------- */
export interface Payment {
  payment_id: string;
  group_id: string;
  user_id: string;
  amount: string;
  slip_url: string;
  status: PaymentStatus;
  submitted_at: string;       // timestamp ที่ส่งสลิป
  _kind?: PaymentKind;        // Dictionary: type (JOIN / CYCLE)
  _cycle?: string;            // ISODate วันเริ่มรอบบิลที่สลิปนี้จ่าย (backend: cycle_id FK)
  _reject_reason?: string;
  reviewed_at?: string;       // timestamp ที่ Host อนุมัติ/ปฏิเสธ
}

/* ---------- ตาราง Billing_Cycle [M2] ---------- */
export interface BillingCycle {
  cycle_id: string;
  group_id: string;
  period: number;
  started_at: string;
  price: string;
}

/* ---------- สถานะการชำระของสมาชิก 1 คน (ใช้ร่วมกันทั้ง Host และ Member) ---------- */
export type BillPhase =
  | 'host'      // โฮสต์ (ไม่ต้องจ่าย)
  | 'pending'   // แรกเข้า รอโฮสต์อนุมัติ
  | 'settled'   // จ่ายรอบปัจจุบันแล้ว / ยังไม่ถึงช่วงจ่าย
  | 'window'    // ช่วงจ่ายล่วงหน้า 3 วันก่อนครบกำหนด
  | 'due'       // ถึงกำหนดแล้ว ยังไม่จ่าย (D0–D+4)
  | 'overdue'   // ค้างชำระ (D+5–D+9)
  | 'leaving';  // แจ้งออกแล้ว ไม่มีรอบที่ต้องจ่าย

export interface BillStatus {
  phase: BillPhase;
  slip: PaymentStatus | null;
  payment: Payment | null;
  target: ISODate | null;         // รอบบิลที่ต้องจ่าย (วันเริ่มรอบ)
  dueDate: ISODate | null;        // วันครบกำหนด (= วันเริ่มรอบ หรือวันที่อนุมัติถ้าอนุมัติช้า [C2])
  daysUntilDue: number | null;
  daysLate: number;
  kickInDays: number | null;
  kickDate: ISODate | null;
  canUpload: boolean;
  amount: number;
  leaveEffective: ISODate | null;
}

/* ---------- รูปแบบข้อมูลที่ API คืนกลับ (join แล้ว) ---------- */

export interface GroupRow extends Group {
  role: Role;
  status: MemberStatus;     // สถานะของฉันในกลุ่มนี้ (Pending = ยังไม่นับเป็นค่าใช้จ่าย) [H3]
  memberCount: number;      // ที่นั่งที่ถูกใช้/จอง (Active + Pending) [B9]
}

export interface MemberWithDetail extends Member {
  user: User;
  currentPayment: Payment | null;
  bill: BillStatus;
  payments: Payment[];      // ประวัติสลิปทั้งหมด (ใหม่ → เก่า) [B8]
}

export interface GroupDetail extends Group {
  members: MemberWithDetail[];
  requests: MemberWithDetail[];
  seatsUsed: number;
}

export interface BillingInfo {
  billing_date: string;
  next_due: string;
  days_until: number;
  reminder: 'due_today' | 'due_in_3days' | null;
}

export interface CreateGroupInput {
  service_name: string;
  total_price: string;
  max_slots: number;
  billing_day: number;      // [B7] วันที่ 1–31 ที่ Host เลือก
  billing_date_full?: string; // รายปี: วันที่ที่เลือกจากปฏิทิน
  category: Category;
  bank_name: string;
  bank_account: string;
  account_holder: string;
  billing_cycle: BillingCycleKind;
}

/* ---------- ตาราง Subscription (รายจ่ายส่วนตัว) ---------- */
export interface Subscription {
  sub_id: string;
  user_id: string;
  service_name: string;
  price: string;
  billing_date: string;      // ISODate anchor ของตารางรอบบิลปัจจุบัน
  category: Category;
  _billing_cycle?: BillingCycleKind;
  _billing_day?: number;
  _cycle_history?: CycleSegment[]; // [C3] ตารางก่อนเปลี่ยนวันตัดรอบ (ไม่ทำให้ยอดย้อนหลังหาย)
  end_date?: string | null;
}

export interface SubscriptionInput {
  service_name: string;
  price: string;
  category: Category;
  _billing_cycle: BillingCycleKind;
  _billing_day: number;
  billing_date?: string;     // รายปีเท่านั้น: วันที่เลือกจากปฏิทิน
}

/* ---------- ข้อมูลสรุปสำหรับ Dashboard ---------- */
export interface DashboardData {
  monthTotal: number;        // ยอดที่ถูกเรียกเก็บจริงในเดือนนี้ (รายปีนับเฉพาะเดือนที่ตัดรอบ) [C1]
  yearTotal: number;         // ยอดสะสมของปีนี้ถึงสิ้นเดือนปัจจุบัน
  prevMonthTotal: number;
  monthlyAverage: number;    // ภาระเฉลี่ยต่อเดือน (รายปี ÷ 12) ของรายการที่ใช้งานอยู่
  byCategory: { category: Category; label: string; amount: number; percent: number }[];
}

/** ผลการส่ง/ยกเลิก — ใช้ร่วมกันทุก action ของสมาชิก */
export type JoinResult = 'ok' | 'full' | 'already' | 'notfound' | 'noslip';
export type JoinStatus = 'ok' | 'full' | 'already' | 'notfound';
