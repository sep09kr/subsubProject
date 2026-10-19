/* =====================================================================
   SubSub · รายจ่ายส่วนตัว (จ่ายคนเดียว) · subscriptions.service.ts
   ตรรกะพอร์ตจาก frontend api/local.ts
   ===================================================================== */
import { Injectable } from '@nestjs/common';
import { StoreService } from '../data/store.service';
import {
  billingDayOf,
  currentCycleStart,
  firstBillingDate,
  firstYearlyDate,
  isYearly,
  normalizeCycle,
  rescheduleCycles,
  soloPayStatus,
} from '../common/billing/billing.engine';
import { addDays, todayTH } from '../common/billing/date.util';
import { satangToDecimal, toSatang } from '../common/billing/money';
import type { ISODate, Subscription, SubscriptionInput } from '../common/billing/types';

/** วันอ้างอิงตารางรอบบิลของรายการเดี่ยว [B7] */
function subAnchor(today: ISODate, input: SubscriptionInput): ISODate {
  if (isYearly(input._billing_cycle) && input.billing_date) {
    return firstYearlyDate(today, input.billing_date);
  }
  return firstBillingDate(today, input._billing_day);
}

@Injectable()
export class SubscriptionsService {
  constructor(private readonly store: StoreService) {}

  async list(uid: string): Promise<Subscription[]> {
    return (await this.store.subscriptions(uid)).filter((s) => !s.end_date);
  }

  async get(uid: string, id: string): Promise<Subscription | null> {
    return (await this.store.subscriptions(uid)).find((s) => s.sub_id === id) ?? null;
  }

  add(uid: string, input: SubscriptionInput): Promise<Subscription> {
    const cycle = normalizeCycle(input._billing_cycle);
    return this.store.createSubscription({
      user_id: uid,
      service_name: input.service_name.trim(),
      price: satangToDecimal(toSatang(input.price)),
      category: input.category,
      _billing_cycle: cycle,
      _billing_day: input._billing_day,
      _cycle_history: [],
      billing_date: subAnchor(todayTH(), { ...input, _billing_cycle: cycle }),
      end_date: null,
    });
  }

  async update(uid: string, id: string, input: SubscriptionInput): Promise<Subscription | null> {
    const s = (await this.list(uid)).find((x) => x.sub_id === id);
    if (!s) return null;
    const cycle = normalizeCycle(input._billing_cycle);
    const dayChanged =
      input._billing_day !== billingDayOf(s) ||
      cycle !== normalizeCycle(s._billing_cycle) ||
      (cycle === 'yearly' && !!input.billing_date && input.billing_date !== s.billing_date);
    s.service_name = input.service_name.trim();
    s.price = satangToDecimal(toSatang(input.price));
    s.category = input.category;
    // [C3] ไม่รีเซ็ต anchor ทิ้ง — ใช้ตารางหลายช่วงแบบเดียวกับกลุ่ม (ยอดย้อนหลังไม่หาย)
    if (dayChanged) {
      Object.assign(
        s,
        rescheduleCycles(s, todayTH(), { day: input._billing_day, cycle, chosenDate: input.billing_date }),
      );
    }
    await this.store.saveSubscription(s);
    return s;
  }

  /** ลบ = ใส่ end_date (ยอดย้อนหลังยังอยู่ใน Dashboard) */
  async end(uid: string, id: string): Promise<boolean> {
    const s = (await this.list(uid)).find((x) => x.sub_id === id);
    if (!s) return false;
    s.end_date = todayTH();
    await this.store.saveSubscription(s);
    return true;
  }

  /** [S1] กด "จ่ายเงินแล้ว" — ปิดยอดค้างทุกรอบถึงรอบปัจจุบัน (backend คำนวณรอบเอง) */
  async markPaid(uid: string, id: string): Promise<Subscription | null> {
    const s = (await this.list(uid)).find((x) => x.sub_id === id);
    if (!s) return null;
    const today = todayTH();
    if (soloPayStatus(s, today).state === 'unpaid') {
      s.paid_through = today;
      await this.store.saveSubscription(s);
    }
    return s;
  }

  /** [S1] ยกเลิกการจ่ายรอบปัจจุบัน (กดผิด) — รอบก่อนหน้ายังถือว่าจ่ายแล้ว */
  async unmarkPaid(uid: string, id: string): Promise<Subscription | null> {
    const s = (await this.list(uid)).find((x) => x.sub_id === id);
    if (!s) return null;
    const today = todayTH();
    const cur = currentCycleStart(s, today);
    if (cur && soloPayStatus(s, today).state === 'paid') {
      s.paid_through = addDays(cur, -1);
      await this.store.saveSubscription(s);
    }
    return s;
  }
}
