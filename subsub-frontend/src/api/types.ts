/* =====================================================================
   SubSub · สัญญาของชั้นข้อมูล (DataSource) · api/types.ts            [C4/1.4]
   ---------------------------------------------------------------------
   ทุกหน้าเรียกข้อมูลผ่าน interface นี้เท่านั้น (async ทั้งหมด)
   มี 2 implementation:
     • api/local.ts — localStorage (ใช้ตอนนี้ / ตอน dev)
     • api/http.ts  — เรียก Backend จริง (เปิดเมื่อตั้ง VITE_API_URL)
   ตัวเลือกอยู่ที่ api/index.ts — หน้าเว็บไม่ต้องแก้เมื่อสลับไปใช้ backend
   ---------------------------------------------------------------------
   กติกาความปลอดภัย [H2]: เมธอดที่ทำกับ "ตัวฉัน" ไม่รับ userId จาก client
   backend ต้องระบุตัวตนจาก LINE ID token ที่ verify แล้วเท่านั้น
   ===================================================================== */
import type {
  User, Group, GroupRow, GroupDetail, BillStatus, BillingInfo, CreateGroupInput,
  Subscription, SubscriptionInput, DashboardData, ISODate, LeftReason, Category,
  JoinResult, JoinStatus,
} from '../shared/types';
import type { MemberQuote, SpendingTrend, TrendMode } from '../shared/billing';

/** โปรไฟล์จาก LIFF (liff.getProfile) */
export interface LineProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
}

/* สถานะการ์ดกลุ่มฝั่งสมาชิก */
export type MemberCardState = 'pending' | 'rejected' | 'joined' | 'due' | 'overdue' | 'leaving';

/* แถวกลุ่มฝั่งสมาชิก (แท็บ MEMBER) */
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

/** ข้อมูลทั้งหมดของหน้า "กลุ่มที่ฉันเข้าร่วม" ในคำขอเดียว (ลดจำนวน request + กัน race) */
export interface MyMembershipView {
  group: GroupDetail | null;
  bill: BillStatus | null;
  ended: { reason: LeftReason; date: ISODate; depositForfeited: boolean } | null;
  reminder: string | null;       // timestamp ที่โฮสต์กดแจ้งเตือนล่าสุด
  latestSlip: string | null;     // URL รูปสลิปล่าสุดของฉัน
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

export interface DataSource {
  /* ---------- ตัวตน ---------- */
  /** ผูกบัญชี LINE → User ของระบบ (backend: POST /api/auth/line พร้อม ID token) */
  signIn(profile: LineProfile): Promise<User>;
  me(): User;

  /* ---------- กลุ่ม (Host) ---------- */
  getMyGroups(): Promise<GroupRow[]>;
  createGroup(input: CreateGroupInput): Promise<Group>;
  updateGroup(id: string, input: CreateGroupInput): Promise<Group | null>;
  getGroup(id: string): Promise<GroupDetail | null>;
  deleteGroup(id: string): Promise<boolean>;
  billingInfo(groupId: string): Promise<BillingInfo | null>;
  approvePayment(paymentId: string): Promise<ApproveResult>;
  rejectPayment(paymentId: string, reason: string): Promise<RejectResult>;
  /** โฮสต์แจ้งเตือนสมาชิก (userId = สมาชิกเป้าหมาย; ผู้เรียกต้องเป็นโฮสต์ของกลุ่ม) */
  remindMember(groupId: string, userId: string): Promise<boolean>;

  /* ---------- เข้าร่วมกลุ่ม (Member) ---------- */
  findGroupByCode(code: string): Promise<Group | null>;
  getGroupPreview(groupId: string): Promise<Group | null>;
  memberJoinStatus(groupId: string): Promise<JoinStatus>;
  memberQuote(groupId: string): Promise<MemberQuote | null>;
  joinGroupWithSlip(groupId: string, slip: Blob): Promise<JoinResult>;

  /* ---------- สมาชิก: สถานะ/การชำระของฉัน ---------- */
  getMemberGroups(): Promise<MemberGroupRow[]>;
  getMyMembership(groupId: string): Promise<MyMembershipView>;
  submitMemberSlip(groupId: string, slip: Blob): Promise<SubmitSlipResult>;
  cancelSlip(groupId: string): Promise<boolean>;
  cancelJoin(groupId: string): Promise<boolean>;
  requestLeave(groupId: string): Promise<{ waived: ISODate | null; effective: ISODate } | null>;
  /** [Y1] รายปี: ยืนยันอยู่ต่อรอบต่ออายุถัดไป */
  confirmRenew(groupId: string): Promise<boolean>;
  cancelLeave(groupId: string): Promise<CancelLeaveResult>;

  /* ---------- รายจ่ายส่วนตัว ---------- */
  getMySubscriptions(): Promise<Subscription[]>;
  getSubscription(subId: string): Promise<Subscription | null>;
  addSubscription(input: SubscriptionInput): Promise<Subscription>;
  updateSubscription(subId: string, input: SubscriptionInput): Promise<Subscription | null>;
  /** ลบ = ใส่ end_date (ยอดย้อนหลังยังอยู่ใน Dashboard) */
  endSubscription(subId: string): Promise<boolean>;
  /** [S1] กดจ่ายเงินแล้ว / ยกเลิกการจ่ายรอบปัจจุบัน (รายการเดี่ยว) */
  markSubscriptionPaid(subId: string): Promise<Subscription | null>;
  unmarkSubscriptionPaid(subId: string): Promise<Subscription | null>;

  /* ---------- Dashboard ---------- */
  getDashboard(year?: number): Promise<DashboardData>;
  getSpendingHistory(): Promise<{ month: string; total: number }[]>;
  /** [D2] แนวโน้มแยกหมวด รายเดือน 6 เดือน / รายปี 3 ปี */
  getSpendingTrend(mode: TrendMode): Promise<SpendingTrend>;
}
