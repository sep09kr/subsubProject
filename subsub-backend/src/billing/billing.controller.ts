import { Controller, ForbiddenException, Get, Headers, Post, Query, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { env } from '../common/env';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { BillingService } from './billing.service';
import { clockOffsetMs, nowStamp, todayTH } from '../common/billing/date.util';

@Controller('dashboard')
@UseGuards(LineAuthGuard)
export class DashboardController {
  constructor(private readonly billing: BillingService) {}

  /** GET /api/dashboard?year=2026 — DashboardData */
  @Get()
  dashboard(@CurrentUser() me: User, @Query('year') year?: string) {
    const y = year ? Number(year) : undefined;
    return this.billing.getDashboard(me.id, y && Number.isInteger(y) ? y : undefined);
  }

  /** GET /api/dashboard/history — ยอด 6 เดือนล่าสุด */
  @Get('history')
  history(@CurrentUser() me: User) {
    return this.billing.getSpendingHistory(me.id);
  }

  /** GET /api/dashboard/trend?mode=monthly|yearly — แนวโน้มแยกหมวด [D2] */
  @Get('trend')
  trend(@CurrentUser() me: User, @Query('mode') mode?: string) {
    return this.billing.getSpendingTrend(me.id, mode === 'yearly' ? 'yearly' : 'monthly');
  }
}

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** บังคับรันงานรายวันทันที (ปกติแอปรันเองทุก 1 ชม.) — ต้องส่ง header x-cron-secret */
  @Post('reconcile')
  async reconcile(@Headers('x-cron-secret') secret?: string) {
    const ok = env.cronSecret ? secret === env.cronSecret : env.devAuthBypass;
    if (!ok) throw new ForbiddenException('ต้องส่ง x-cron-secret ให้ตรงกับ CRON_SECRET');
    await this.billing.runNow();
    return { ok: true };
  }
}

/** [T1] GET /api/clock — วันนี้ของระบบ (frontend ใช้ให้นาฬิกาตรงกับ backend ตอนเปิด DEMO_MODE) */
@Controller('clock')
export class ClockController {
  @Get()
  clock() {
    return { today: todayTH(), now: nowStamp(), offsetMs: clockOffsetMs() };
  }
}
