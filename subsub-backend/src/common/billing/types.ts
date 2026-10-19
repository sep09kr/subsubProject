/* =====================================================================
   SubSub · ชนิดข้อมูลกลางสำหรับ billing engine (พอร์ตจาก frontend shared/types.ts v5)
   ---------------------------------------------------------------------
   ใช้รูปเดียวกับ frontend เป๊ะ เพื่อให้ billing.engine.ts เป็นไฟล์เดียวกับฝั่ง frontend
   service จะ map Prisma row → ชนิดเหล่านี้ด้วย mapper.ts
   ===================================================================== */

export type ISODate = string; // 'YYYY-MM-DD' ตามปฏิทินไทย

export type Role = 'Host' | 'Member';
export type MemberStatus = 'Active' | 'Pending';
export type PaymentStatus = 'Verified' | 'Waiting' | 'Rejected';
export type Category = 'Entertainment' | 'Music' | 'Productivity' | 'Other';
export type BillingCycleKind = 'monthly' | 'yearly';
export type DepositStatus = 'HELD' | 'USED' | 'FORFEITED';
export type PaymentKind = 'join' | 'cycle';
export type LeftReason = 'overdue' | 'left' | 'closed' | 'cancelled';

/* ช่วงตารางรอบบิลในอดีต [C3] — ตารางเดิมปิดที่ until (ไม่รวม until) */
export interface CycleSegment {
  anchor: ISODate; // วันเริ่มรอบแรกของตารางนั้น
  day: number; // วันตัดรอบ 1–31
  cycle: BillingCycleKind;
  until: ISODate; // วันเริ่มตารางถัดไป (exclusive)
}

export interface Group {
  group_id: string;
  user_id: string;
  service_name: string;
  total_price: string; // DECIMAL(10,2) เก็บเป็น string
  max_slots: number;
  billing_date: string; // ISODate anchor ของตารางปัจจุบัน
  invite_code: string;
  _invite_cycle?: string;
  category: Category;
  bank_name: string;
  bank_account: string;
  account_holder: string;
  _billing_cycle?: BillingCycleKind;
  _billing_day?: number;
  _cycle_history?: CycleSegment[];
  _created_at?: string;
  _closed_at?: string | null;
  _pricing_history?: { from: string; price: string; max_slots: number }[];
}

export interface Member {
  member_id: string;
  group_id: string;
  user_id: string;
  joined_date: string;
  approved_at?: string | null;
  role: Role;
  status: MemberStatus;
  deposit_amount?: string | null;
  deposit_status?: DepositStatus | null;
  leaving?: boolean;
  _leave_at?: string;
  _leave_effective?: string;
  _waived_cycles?: string[];
  _reminded_at?: string;
  _removed_reason?: LeftReason;
  left_date?: string | null;
  _renew_confirmed?: string; // [Y1] รายปี: วันต่ออายุที่กดยืนยันอยู่ต่อแล้ว (ISODate)
}

export interface Payment {
  payment_id: string;
  group_id: string;
  user_id: string;
  amount: string;
  slip_url: string;
  status: PaymentStatus;
  submitted_at: string;
  _kind?: PaymentKind;
  _cycle?: string; // ISODate วันเริ่มรอบบิล (backend: cycle_id FK)
  _reject_reason?: string;
  reviewed_at?: string;
}

export type BillPhase =
  | 'host'
  | 'pending'
  | 'settled'
  | 'window'
  | 'due'
  | 'overdue'
  | 'leaving';

export interface BillStatus {
  phase: BillPhase;
  slip: PaymentStatus | null;
  payment: Payment | null;
  target: ISODate | null;
  dueDate: ISODate | null;
  daysUntilDue: number | null;
  daysLate: number;
  kickInDays: number | null;
  kickDate: ISODate | null;
  canUpload: boolean;
  amount: number;
  leaveEffective: ISODate | null;
}

/* =====================================================================
   รูปแบบข้อมูลที่ API คืนให้ frontend — ตรงกับ subsub-frontend
   src/shared/types.ts + src/api/types.ts (สัญญาของ api/http.ts)
   ===================================================================== */
export interface User {
  user_id: string;
  line_uid: string;
  display_name: string;
  pic_user: string;
}

export interface GroupRow extends Group {
  role: Role;
  status: MemberStatus;
  memberCount: number;
}

export interface MemberWithDetail extends Member {
  user: User;
  currentPayment: Payment | null;
  bill: BillStatus;
  payments: Payment[];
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
  billing_day: number;
  billing_date_full?: string;
  category: Category;
  bank_name: string;
  bank_account: string;
  account_holder: string;
  billing_cycle: BillingCycleKind;
}

export interface Subscription {
  sub_id: string;
  user_id: string;
  service_name: string;
  price: string;
  billing_date: string;
  category: Category;
  _billing_cycle?: BillingCycleKind;
  _billing_day?: number;
  _cycle_history?: CycleSegment[];
  end_date?: string | null;
  paid_through?: string | null; // [S1] รอบที่เริ่ม ≤ วันนี้ = จ่ายแล้ว
}

export interface SubscriptionInput {
  service_name: string;
  price: string;
  category: Category;
  _billing_cycle: BillingCycleKind;
  _billing_day: number;
  billing_date?: string;
}

export interface DashboardData {
  monthTotal: number;
  yearTotal: number;
  prevMonthTotal: number;
  monthlyAverage: number;
  byCategory: { category: Category; label: string; amount: number; percent: number }[];
}

export type JoinResult = 'ok' | 'full' | 'already' | 'notfound' | 'noslip';
export type JoinStatus = 'ok' | 'full' | 'already' | 'notfound';

export type MemberCardState = 'pending' | 'rejected' | 'joined' | 'due' | 'overdue' | 'leaving';

export interface MemberGroupRow {
  group_id: string;
  service_name: string;
  category: Category;
  billing_cycle: 'monthly' | 'yearly';
  fullPrice: number;
  slots: number;
  share: number;
  memberCount: number;
  max_slots: number;
  status: 'Active' | 'Pending';
  state: MemberCardState;
  bill: BillStatus;
  dueText: string;
  dueUrgent: boolean;
}

export interface MyMembershipView {
  group: GroupDetail | null;
  bill: BillStatus | null;
  ended: { reason: LeftReason; date: ISODate; depositForfeited: boolean } | null;
  reminder: string | null;
  latestSlip: string | null;
  canCancelLeave: boolean;
  /** [Y1] รายปี: อยู่ในช่วงยืนยันต่ออายุและยังไม่ตอบ → แสดง pop-up อยู่ต่อ/แจ้งออก */
  renew: { renewal: ISODate; close: ISODate; amount: number } | null;
  /** [Y1] รายปี: ยืนยันอยู่ต่อรอบนี้แล้ว (วันต่ออายุ) */
  renewConfirmed: ISODate | null;
  /** [Y1] รายปี: ระบบแจ้งออกให้อัตโนมัติเพราะไม่ตอบในช่วงยืนยัน */
  autoLeft: boolean;
}

export type ApproveResult = 'ok' | 'notfound' | 'not_waiting' | 'full' | 'forbidden';
export type RejectResult = 'ok' | 'notfound' | 'not_waiting' | 'forbidden';
export type SubmitSlipResult = 'ok' | 'not_allowed' | 'noslip';
export type CancelLeaveResult = 'ok' | 'expired' | 'not_leaving';
