/* =====================================================================
   SubSub · ชั้นอ่าน/เขียนข้อมูล (Prisma ↔ รูปแบบ shared) · data/store.service.ts
   ---------------------------------------------------------------------
   service ทุกตัวทำงานกับชนิดกลาง (Group/Member/Payment/...) แบบเดียวกับ
   frontend api/local.ts แล้วให้ไฟล์นี้แปลงไป-กลับกับฐานข้อมูล
   → ตรรกะฝั่ง backend อ่านเทียบกับ local.ts ได้บรรทัดต่อบรรทัด
   ===================================================================== */
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ensureCycleId } from '../common/billing/cycle.util';
import { isoToDate, nowDate, todayTH } from '../common/billing/date.util';
import { memberBillStatus } from '../common/billing/billing.engine';
import {
  toApiSubscription,
  toApiUser,
  toEngineGroup,
  toEngineMember,
  toEnginePayment,
} from '../common/billing/mapper';
import type {
  Group,
  GroupDetail,
  ISODate,
  LeftReason,
  Member,
  MemberWithDetail,
  Payment,
  Subscription,
  User,
} from '../common/billing/types';

const byNewest = (a: Payment, b: Payment) => (a.submitted_at < b.submitted_at ? 1 : -1);
const dateOrNull = (d: ISODate | null | undefined) => (d ? isoToDate(d) : null);
const stampOrNull = (s: string | null | undefined) => (s ? new Date(s) : null);
const jsonOrNull = (v: unknown[] | undefined) =>
  v && v.length ? (v as Prisma.InputJsonValue) : Prisma.DbNull;

@Injectable()
export class StoreService {
  constructor(private readonly prisma: PrismaService) {}

  /* ---------------- ผู้ใช้ ---------------- */
  async users(ids: string[]): Promise<User[]> {
    const rows = await this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } } });
    return rows.map(toApiUser);
  }

  /* ---------------- กลุ่ม ---------------- */
  async group(id: string, openOnly = true): Promise<Group | null> {
    const g = await this.prisma.group.findUnique({ where: { id }, include: { pricing: true } });
    if (!g || (openOnly && g.deletedAt)) return null;
    return toEngineGroup(g);
  }

  async groupsByIds(ids: string[]): Promise<Group[]> {
    const rows = await this.prisma.group.findMany({
      where: { id: { in: [...new Set(ids)] } },
      include: { pricing: true },
    });
    return rows.map(toEngineGroup);
  }

  async openGroups(): Promise<Group[]> {
    const rows = await this.prisma.group.findMany({
      where: { deletedAt: null },
      include: { pricing: true },
    });
    return rows.map(toEngineGroup);
  }

  async groupByCode(code: string): Promise<Group | null> {
    const g = await this.prisma.group.findFirst({
      where: { inviteCode: code, deletedAt: null },
      include: { pricing: true },
    });
    return g ? toEngineGroup(g) : null;
  }

  async inviteCodeTaken(code: string): Promise<boolean> {
    return !!(await this.prisma.group.findUnique({ where: { inviteCode: code } }));
  }

  async createGroup(g: Omit<Group, 'group_id'>): Promise<Group> {
    const row = await this.prisma.group.create({
      data: {
        hostId: g.user_id,
        serviceName: g.service_name,
        totalPrice: g.total_price,
        maxSlots: g.max_slots,
        billingDate: isoToDate(g.billing_date),
        billingCycle: g._billing_cycle ?? 'monthly',
        billingDay: g._billing_day ?? 1,
        inviteCode: g.invite_code,
        inviteCycle: dateOrNull(g._invite_cycle),
        category: g.category,
        bankName: g.bank_name,
        bankAccount: g.bank_account,
        accountHolder: g.account_holder,
        cycleHistory: (g._cycle_history ?? []) as unknown as Prisma.InputJsonValue,
        pricing: {
          create: (g._pricing_history ?? []).map((h) => ({
            from: isoToDate(h.from),
            price: h.price,
            maxSlots: h.max_slots,
          })),
        },
      },
      include: { pricing: true },
    });
    return toEngineGroup(row);
  }

  /** บันทึกทุกช่องของกลุ่ม (รวมประวัติราคา — ลบแล้วสร้างใหม่ทั้งชุด) */
  async saveGroup(g: Group): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.group.update({
        where: { id: g.group_id },
        data: {
          serviceName: g.service_name,
          totalPrice: g.total_price,
          maxSlots: g.max_slots,
          billingDate: isoToDate(g.billing_date),
          billingCycle: g._billing_cycle ?? 'monthly',
          billingDay: g._billing_day ?? 1,
          inviteCode: g.invite_code,
          inviteCycle: dateOrNull(g._invite_cycle),
          category: g.category,
          bankName: g.bank_name,
          bankAccount: g.bank_account,
          accountHolder: g.account_holder,
          cycleHistory: (g._cycle_history ?? []) as unknown as Prisma.InputJsonValue,
          deletedAt: g._closed_at ? isoToDate(g._closed_at) : null,
        },
      }),
      this.prisma.groupPricing.deleteMany({ where: { groupId: g.group_id } }),
      this.prisma.groupPricing.createMany({
        data: (g._pricing_history ?? []).map((h) => ({
          groupId: g.group_id,
          from: isoToDate(h.from),
          price: h.price,
          maxSlots: h.max_slots,
        })),
      }),
    ]);
  }

  /** เปลี่ยนรหัสเชิญอย่างเดียว (งานรายวัน) */
  async setInvite(groupId: string, code: string, cycle: ISODate): Promise<void> {
    await this.prisma.group.update({
      where: { id: groupId },
      data: { inviteCode: code, inviteCycle: isoToDate(cycle) },
    });
  }

  /* ---------------- สมาชิก ---------------- */
  async membersOfGroup(groupId: string): Promise<Member[]> {
    const rows = await this.prisma.groupMember.findMany({ where: { groupId } });
    return rows.map(toEngineMember);
  }

  async membersOfUser(userId: string): Promise<Member[]> {
    const rows = await this.prisma.groupMember.findMany({ where: { userId } });
    return rows.map(toEngineMember);
  }

  async activeMembersAll(): Promise<Member[]> {
    const rows = await this.prisma.groupMember.findMany({
      where: { leftDate: null, group: { deletedAt: null } },
    });
    return rows.map(toEngineMember);
  }

  /** แถวสมาชิกที่ยังอยู่ (ไม่มี left_date) ของ user ในกลุ่ม */
  async currentMember(groupId: string, userId: string): Promise<Member | null> {
    const row = await this.prisma.groupMember.findFirst({
      where: { groupId, userId, leftDate: null },
    });
    return row ? toEngineMember(row) : null;
  }

  async seatsUsed(groupId: string): Promise<number> {
    return this.prisma.groupMember.count({ where: { groupId, leftDate: null } });
  }

  async createMember(m: Omit<Member, 'member_id'>): Promise<Member> {
    const row = await this.prisma.groupMember.create({
      data: {
        groupId: m.group_id,
        userId: m.user_id,
        joinedDate: isoToDate(m.joined_date),
        approvedAt: stampOrNull(m.approved_at),
        role: m.role,
        status: m.status,
      },
    });
    return toEngineMember(row);
  }

  /** บันทึกทุกช่องที่เปลี่ยนได้ของสมาชิก */
  async saveMember(m: Member): Promise<void> {
    await this.prisma.groupMember.update({
      where: { id: m.member_id },
      data: {
        approvedAt: stampOrNull(m.approved_at),
        role: m.role,
        status: m.status,
        leaving: !!m.leaving,
        leaveRequestedAt: dateOrNull(m._leave_at),
        leaveEffective: dateOrNull(m._leave_effective),
        depositAmount: m.deposit_amount ?? null,
        depositStatus: m.deposit_status ?? null,
        waivedCycles: jsonOrNull(m._waived_cycles),
        leftDate: dateOrNull(m.left_date),
        removedReason: m._removed_reason ?? null,
        remindedAt: stampOrNull(m._reminded_at),
        renewConfirmedFor: dateOrNull(m._renew_confirmed),
      },
    });
  }

  /** ปล่อยสมาชิกออกจากกลุ่ม (soft: ใส่ left_date — slot ว่าง, ประวัติยังอยู่) */
  release(m: Member, date: ISODate, reason: LeftReason): void {
    m.left_date = date;
    m._removed_reason = reason;
    m.leaving = false;
  }

  /* ---------------- การชำระเงิน ---------------- */
  /** สลิปของกลุ่ม (ถ้าระบุ userId = ของคนนั้น) เรียงใหม่ → เก่า */
  async payments(groupId: string, userId?: string): Promise<Payment[]> {
    const rows = await this.prisma.payment.findMany({
      where: { groupId, ...(userId ? { userId } : {}) },
      include: { cycle: true },
    });
    return rows.map(toEnginePayment).sort(byNewest);
  }

  async paymentsOfUser(userId: string): Promise<Payment[]> {
    const rows = await this.prisma.payment.findMany({ where: { userId }, include: { cycle: true } });
    return rows.map(toEnginePayment).sort(byNewest);
  }

  async payment(paymentId: string): Promise<Payment | null> {
    const row = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { cycle: true },
    });
    return row ? toEnginePayment(row) : null;
  }

  async createPayment(g: Group, p: Omit<Payment, 'payment_id' | 'submitted_at'>): Promise<void> {
    const cycleId = p._cycle ? await ensureCycleId(this.prisma, g.group_id, g, p._cycle) : null;
    await this.prisma.payment.create({
      data: {
        groupId: p.group_id,
        userId: p.user_id,
        cycleId,
        kind: p._kind === 'join' ? 'JOIN' : 'CYCLE',
        amount: p.amount,
        slipUrl: p.slip_url,
        status: p.status,
        submittedAt: nowDate(), // [T1] ใช้นาฬิการะบบ (สลิปรอตรวจเกิน 24 ชม. นับถูกตอนทดสอบเลื่อนวัน)
      },
    });
  }

  async reviewPayment(
    paymentId: string,
    status: 'Verified' | 'Rejected',
    rejectReason?: string,
  ): Promise<void> {
    await this.prisma.payment.update({
      where: { id: paymentId },
      data: { status, reviewedAt: nowDate(), rejectReason: rejectReason ?? null },
    });
  }

  async deletePayment(paymentId: string): Promise<void> {
    await this.prisma.payment.delete({ where: { id: paymentId } });
  }

  /* ---------------- รายจ่ายส่วนตัว ---------------- */
  async subscriptions(userId: string): Promise<Subscription[]> {
    const rows = await this.prisma.subscription.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toApiSubscription);
  }

  /** รายการส่วนตัวที่ยังใช้งานอยู่ของทุกคน (ใช้ส่งแจ้งเตือนรายวัน) */
  async activeSubscriptionsAll(): Promise<Subscription[]> {
    const rows = await this.prisma.subscription.findMany({ where: { endDate: null } });
    return rows.map(toApiSubscription);
  }

  async createSubscription(s: Omit<Subscription, 'sub_id'>): Promise<Subscription> {
    const row = await this.prisma.subscription.create({
      data: {
        userId: s.user_id,
        serviceName: s.service_name,
        price: s.price,
        billingCycle: s._billing_cycle ?? 'monthly',
        billingDate: isoToDate(s.billing_date),
        billingDay: s._billing_day ?? 1,
        category: s.category,
        cycleHistory: (s._cycle_history ?? []) as unknown as Prisma.InputJsonValue,
      },
    });
    return toApiSubscription(row);
  }

  async saveSubscription(s: Subscription): Promise<void> {
    await this.prisma.subscription.update({
      where: { id: s.sub_id },
      data: {
        serviceName: s.service_name,
        price: s.price,
        billingCycle: s._billing_cycle ?? 'monthly',
        billingDate: isoToDate(s.billing_date),
        billingDay: s._billing_day ?? 1,
        category: s.category,
        endDate: dateOrNull(s.end_date),
        paidThrough: dateOrNull(s.paid_through),
        cycleHistory: (s._cycle_history ?? []) as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /* ---------------- มุมมองที่ใช้ซ้ำ (เหมือน groupDetail/memberDetail ใน local.ts) ---------------- */
  async groupDetail(g: Group, today: ISODate = todayTH()): Promise<GroupDetail> {
    const all = (await this.membersOfGroup(g.group_id)).filter((m) => !m.left_date);
    const users = await this.users(all.map((m) => m.user_id));
    const payments = await this.payments(g.group_id);
    const d = (m: Member): MemberWithDetail => {
      const found = users.find((u) => u.user_id === m.user_id);
      // ไม่ส่ง line_uid ของคนอื่นออกไป (frontend ไม่ได้ใช้)
      const user = found ? { ...found, line_uid: '' } : {
        user_id: m.user_id,
        line_uid: '',
        display_name: 'ผู้ใช้',
        pic_user: '',
      };
      const pays = payments.filter((p) => p.user_id === m.user_id);
      const bill = memberBillStatus(g, m, pays, today);
      return { ...m, user, bill, currentPayment: bill.payment, payments: pays };
    };
    return {
      ...g,
      members: all.filter((m) => m.status !== 'Pending').map(d),
      requests: all.filter((m) => m.status === 'Pending').map(d),
      seatsUsed: all.length,
    };
  }
}
