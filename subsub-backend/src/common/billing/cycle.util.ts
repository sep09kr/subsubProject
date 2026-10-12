/* =====================================================================
   หา/สร้างแถว Billing_Cycle ของรอบบิลหนึ่ง แล้วคืน cycle_id
   v5 ให้ Payment อ้างรอบด้วย cycle_id (ไม่เก็บ cycle_start ใน payment แล้ว)
   period/ends_at/natural_ends_at คำนวณจาก engine (รอบเชื่อม [C3]: ends_at < natural_ends_at)
   ===================================================================== */
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { cycleIndexAt, cycleInfo, cycleStart, pricingAt } from './billing.engine';
import { isoToDate } from './date.util';
import type { Group, ISODate } from './types';

export async function ensureCycleId(
  prisma: PrismaService,
  groupId: string,
  eg: Group,
  cycleISO: ISODate,
): Promise<string> {
  // normalize เป็นวันเริ่มรอบ canonical (idx < 0 = จ่ายแรกเข้าก่อนรอบแรก → อิงรอบแรก period 1)
  const idx = cycleIndexAt(eg, cycleISO);
  const normIdx = Math.max(0, idx);
  const startISO = cycleStart(eg, normIdx);
  const startedAt = isoToDate(startISO);

  const existing = await prisma.billingCycle.findFirst({ where: { groupId, startedAt } });
  if (existing) return existing.id;

  const info = cycleInfo(eg, normIdx);
  const { price, slots } = pricingAt(eg, startISO);
  const data = {
    groupId,
    period: normIdx + 1,
    startedAt,
    endsAt: isoToDate(info.end),
    naturalEndsAt: isoToDate(info.naturalEnd),
    price: price.toFixed(2),
    maxSlots: slots,
  };
  try {
    return (await prisma.billingCycle.create({ data })).id;
  } catch (e) {
    // period ชน (ตารางรอบถูกเปลี่ยนหลังสร้างแถวรอบอนาคตไว้แล้ว) → ใช้เลขถัดไปที่ว่าง
    if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    const max = await prisma.billingCycle.aggregate({ where: { groupId }, _max: { period: true } });
    return (await prisma.billingCycle.create({ data: { ...data, period: (max._max.period ?? 0) + 1 } })).id;
  }
}
