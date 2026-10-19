import { Injectable } from '@nestjs/common';
import type { NotificationType } from '@prisma/client';
import { LineService } from '../line/line.service';
import { toFlexMessage, type CardContext } from './flex';
import { PrismaService } from '../prisma/prisma.service';
import { ISODate, isoToDate, nowDate } from '../common/billing/date.util';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly line: LineService,
  ) {}

  /** บันทึกแจ้งเตือน + ส่ง LINE push ให้ user คนนั้น (บันทึก status SENT/FAILED)
   *  refDate = วันครบกำหนดที่แจ้ง ใช้กัน cron ส่งซ้ำ (UNIQUE user+type+group+ref_date) */
  async notify(params: {
    userId: string;
    groupId?: string | null;
    subId?: string | null;
    type: NotificationType;
    text: string;
    refDate?: ISODate | null;
  }): Promise<void> {
    // กัน cron ส่งซ้ำ: ถ้ามี ref_date และเคยแจ้ง user+type+group+ref_date นี้แล้ว → ข้าม
    if (params.refDate) {
      const dup = await this.prisma.notification.findFirst({
        where: {
          userId: params.userId,
          messageType: params.type,
          groupId: params.groupId ?? null,
          subId: params.subId ?? null,
          refDate: isoToDate(params.refDate),
        },
      });
      if (dup) return;
    }

    const user = await this.prisma.user.findUnique({ where: { id: params.userId } });
    // ไม่ส่งถ้าบล็อก OA (is_following = false) ตาม UC-U03
    const sent =
      user && user.isFollowing
        ? await this.line.pushFlex(
            user.lineUid,
            toFlexMessage(params.type, params.text, await this.cardContext(params)), // [F1/F2] การ์ด Flex + โรล
            params.text,
          )
        : false;
    await this.prisma.notification.create({
      data: {
        userId: params.userId,
        groupId: params.groupId ?? null,
        subId: params.subId ?? null,
        messageType: params.type,
        refDate: params.refDate ? isoToDate(params.refDate) : null,
        status: sent ? 'SENT' : 'FAILED',
        sentAt: nowDate(),
      },
    });
  }

  /** [F2] โรลของผู้รับในเรื่องนี้ + ชื่อกลุ่ม/รายการ — ดูจากข้อมูลจริง (หาไม่เจอ = การ์ดไม่มีแถวโรล) */
  private async cardContext(p: { userId: string; groupId?: string | null; subId?: string | null }): Promise<CardContext | undefined> {
    try {
      if (p.subId) {
        const s = await this.prisma.subscription.findUnique({ where: { id: p.subId }, select: { serviceName: true } });
        return s ? { role: 'personal', name: s.serviceName } : undefined;
      }
      if (p.groupId) {
        const g = await this.prisma.group.findUnique({ where: { id: p.groupId }, select: { serviceName: true, hostId: true } });
        return g ? { role: g.hostId === p.userId ? 'host' : 'member', name: g.serviceName } : undefined;
      }
    } catch {
      /* ไม่ให้แจ้งเตือนล้มเพราะหาชื่อไม่เจอ */
    }
    return undefined;
  }

  /** GET /notifications — ประวัติแจ้งเตือนของ ME */
  listMine(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { sentAt: 'desc' },
      take: 100,
    });
  }
}
