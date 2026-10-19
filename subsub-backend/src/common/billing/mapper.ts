/* =====================================================================
   แปลง row จาก Prisma → ชนิดกลาง (Group/Member/Payment/...) ที่ billing.engine ใช้
   และเป็นรูปแบบเดียวกับที่ frontend (src/shared/types.ts) คาดหวังจาก API
   เก็บ logic การแปลงไว้ที่เดียว ใช้ซ้ำได้ทุก service
   ===================================================================== */
import type {
  Group,
  Member,
  Payment,
  CycleSegment,
  ISODate,
  Subscription,
  User,
} from './types';
import { toISODateTH } from './date.util';
import { satangToDecimal, toSatang } from './money';

/** DECIMAL(10,2) จาก Prisma → '149.00' (ทศนิยม 2 ตำแหน่งเสมอ) */
export const dec2 = (v: unknown): string => satangToDecimal(toSatang(String(v as string | number)));
const iso = (d: Date): ISODate => toISODateTH(d);

/** Prisma User → User (shared) */
export function toApiUser(u: {
  id: string;
  lineUid: string;
  displayName: string;
  picUser: string | null;
}): User {
  return {
    user_id: u.id,
    line_uid: u.lineUid,
    display_name: u.displayName,
    pic_user: u.picUser ?? '',
  };
}

/** Prisma Group (+ pricing[]) → Group (shared) */
export function toEngineGroup(g: {
  id: string;
  hostId: string;
  serviceName: string;
  totalPrice: unknown;
  maxSlots: number;
  billingDate: Date;
  billingCycle: string;
  billingDay: number;
  inviteCode: string;
  inviteCycle?: Date | null;
  category: string;
  bankName: string;
  bankAccount: string;
  accountHolder: string;
  cycleHistory?: unknown;
  createdAt?: Date;
  deletedAt?: Date | null;
  pricing?: { from: Date; price: unknown; maxSlots: number }[];
}): Group {
  return {
    group_id: g.id,
    user_id: g.hostId,
    service_name: g.serviceName,
    total_price: dec2(g.totalPrice),
    max_slots: g.maxSlots,
    billing_date: iso(g.billingDate),
    invite_code: g.inviteCode,
    _invite_cycle: g.inviteCycle ? iso(g.inviteCycle) : undefined,
    category: g.category as Group['category'],
    bank_name: g.bankName,
    bank_account: g.bankAccount,
    account_holder: g.accountHolder,
    _billing_cycle: g.billingCycle as Group['_billing_cycle'],
    _billing_day: g.billingDay,
    _cycle_history: Array.isArray(g.cycleHistory) ? (g.cycleHistory as CycleSegment[]) : [],
    _created_at: g.createdAt ? iso(g.createdAt) : undefined,
    _closed_at: g.deletedAt ? iso(g.deletedAt) : null,
    _pricing_history: [...(g.pricing ?? [])]
      .sort((a, b) => a.from.getTime() - b.from.getTime())
      .map((h) => ({ from: iso(h.from), price: dec2(h.price), max_slots: h.maxSlots })),
  };
}

/** Prisma GroupMember → Member (shared) */
export function toEngineMember(m: {
  id: string;
  groupId: string;
  userId: string;
  role: string;
  status: string;
  joinedDate: Date;
  approvedAt?: Date | null;
  depositAmount?: unknown;
  depositStatus?: string | null;
  leaving: boolean;
  leaveRequestedAt?: Date | null;
  leaveEffective: Date | null;
  waivedCycles: unknown;
  removedReason?: string | null;
  remindedAt?: Date | null;
  leftDate?: Date | null;
  renewConfirmedFor?: Date | null;
}): Member {
  return {
    member_id: m.id,
    group_id: m.groupId,
    user_id: m.userId,
    role: m.role as Member['role'],
    status: m.status as Member['status'],
    joined_date: iso(m.joinedDate),
    approved_at: m.approvedAt ? m.approvedAt.toISOString() : null,
    deposit_amount: m.depositAmount != null ? dec2(m.depositAmount) : null,
    deposit_status: (m.depositStatus as Member['deposit_status']) ?? null,
    leaving: m.leaving,
    _leave_at: m.leaveRequestedAt ? iso(m.leaveRequestedAt) : undefined,
    _leave_effective: m.leaveEffective ? iso(m.leaveEffective) : undefined,
    _waived_cycles: Array.isArray(m.waivedCycles) ? (m.waivedCycles as ISODate[]) : undefined,
    _reminded_at: m.remindedAt ? m.remindedAt.toISOString() : undefined,
    _removed_reason: (m.removedReason as Member['_removed_reason']) ?? undefined,
    left_date: m.leftDate ? iso(m.leftDate) : null,
    _renew_confirmed: m.renewConfirmedFor ? iso(m.renewConfirmedFor) : undefined,
  };
}

/** Prisma Payment (+ cycle) → Payment (shared) */
export function toEnginePayment(p: {
  id: string;
  groupId: string;
  userId: string;
  kind: string;
  cycle?: { startedAt: Date } | null;
  status: string;
  submittedAt: Date;
  reviewedAt: Date | null;
  rejectReason?: string | null;
  slipUrl?: string;
  amount: unknown;
}): Payment {
  return {
    payment_id: p.id,
    group_id: p.groupId,
    user_id: p.userId,
    amount: dec2(p.amount),
    slip_url: p.slipUrl ?? '',
    status: p.status as Payment['status'],
    submitted_at: p.submittedAt.toISOString(),
    _kind: p.kind === 'JOIN' ? 'join' : 'cycle',
    _cycle: p.cycle ? iso(p.cycle.startedAt) : undefined,
    _reject_reason: p.rejectReason ?? undefined,
    reviewed_at: p.reviewedAt ? p.reviewedAt.toISOString() : undefined,
  };
}

/** Prisma Subscription → Subscription (shared) */
export function toApiSubscription(s: {
  id: string;
  userId: string;
  serviceName: string;
  price: unknown;
  billingCycle: string;
  billingDate: Date;
  billingDay: number;
  category: string;
  endDate: Date | null;
  cycleHistory: unknown;
  paidThrough: Date | null;
}): Subscription {
  return {
    sub_id: s.id,
    user_id: s.userId,
    service_name: s.serviceName,
    price: dec2(s.price),
    billing_date: iso(s.billingDate),
    category: s.category as Subscription['category'],
    _billing_cycle: s.billingCycle as Subscription['_billing_cycle'],
    _billing_day: s.billingDay,
    _cycle_history: Array.isArray(s.cycleHistory) ? (s.cycleHistory as CycleSegment[]) : [],
    end_date: s.endDate ? iso(s.endDate) : null,
    paid_through: s.paidThrough ? iso(s.paidThrough) : null,
  };
}
