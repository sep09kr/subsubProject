/* ข้อมูลสาธิตเล็ก ๆ สำหรับทดสอบ (รัน: npm run db:seed)
   ⚠️ DATABASE_URL ชี้ไป Supabase ที่ทีมใช้ร่วมกัน → ข้อมูลสาธิตจะไปโผล่ให้ทุกคนเห็น
      ใช้กับ DB ในเครื่องเท่านั้น · รันซ้ำได้ (มีกลุ่ม DEMO12 อยู่แล้วจะข้าม) */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function iso(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

async function main() {
  const host = await prisma.user.upsert({
    where: { lineUid: 'demo-host' },
    update: {},
    create: { lineUid: 'demo-host', displayName: 'โฮสต์สาธิต' },
  });
  const memberA = await prisma.user.upsert({
    where: { lineUid: 'demo-member-a' },
    update: {},
    create: { lineUid: 'demo-member-a', displayName: 'สมาชิก A' },
  });

  const anchor = '2026-10-20';
  if (await prisma.group.findUnique({ where: { inviteCode: 'DEMO12' } })) {
    // eslint-disable-next-line no-console
    console.log('seed: มีกลุ่ม DEMO12 อยู่แล้ว — ข้าม');
    return;
  }
  const group = await prisma.group.create({
    data: {
      hostId: host.id,
      serviceName: 'Netflix (สาธิต)',
      totalPrice: 419,
      maxSlots: 4,
      billingDate: iso(anchor),
      billingCycle: 'monthly',
      billingDay: 20,
      inviteCode: 'DEMO12',
      inviteCycle: iso(anchor),
      category: 'Entertainment',
      bankName: 'กสิกรไทย',
      bankAccount: '123-4-56789-0',
      accountHolder: 'โฮสต์ สาธิต',
      pricing: { create: { from: iso(anchor), price: 419, maxSlots: 4 } },
      members: {
        create: [
          {
            userId: host.id,
            role: 'Host',
            status: 'Active',
            joinedDate: iso(anchor),
            approvedAt: new Date(),
          },
          {
            userId: memberA.id,
            role: 'Member',
            status: 'Active',
            joinedDate: iso(anchor),
            approvedAt: new Date(),
            depositAmount: 104.75,
            depositStatus: 'HELD',
          },
        ],
      },
    },
  });

  const cycle = await prisma.billingCycle.create({
    data: {
      groupId: group.id,
      period: 1,
      startedAt: iso(anchor),
      endsAt: iso('2026-11-20'),
      naturalEndsAt: iso('2026-11-20'),
      price: 419,
      maxSlots: 4,
    },
  });

  await prisma.payment.create({
    data: {
      groupId: group.id,
      userId: memberA.id,
      kind: 'CYCLE',
      cycleId: cycle.id,
      amount: 104.75,
      slipUrl: 'https://example.com/slip-demo.jpg',
      status: 'Verified',
      reviewedAt: new Date(),
    },
  });

  // eslint-disable-next-line no-console
  console.log('seeded: group', group.inviteCode, 'host', host.displayName);
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
