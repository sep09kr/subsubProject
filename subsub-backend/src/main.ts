import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { env } from './common/env';
import { clockOffsetMs, nowStamp, todayTH } from './common/billing/date.util';
import { UPLOAD_ROOT, UPLOAD_URL_PREFIX } from './data/slip-storage.service';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true }), // ตรวจ DTO ด้วย class-validator
  );
  app.enableCors({ origin: env.corsOrigins.length ? env.corsOrigins : true, credentials: true });
  // รูปสลิปที่อัปโหลด → /api/uploads/slips/<uuid>.jpg
  app.useStaticAssets(UPLOAD_ROOT, { prefix: UPLOAD_URL_PREFIX, index: false, dotfiles: 'deny' });
  serveFrontend(app);

  const prisma = app.get(PrismaService);
  await prisma.enableShutdownHooks(app);

  await app.listen(env.port);
  // eslint-disable-next-line no-console
  console.log(`SubSub backend running on http://localhost:${env.port}/api`);
  if (env.demoMode && clockOffsetMs() === 0) {
    // eslint-disable-next-line no-console
    console.warn(`⚠️ [DEMO MODE] เปิดอยู่แต่อ่าน DEMO_NOW="${env.demoNow}" ไม่ได้ — ใช้เวลาจริงแทน (รูปแบบ: 2026-10-29 06:00)`);
  }
  if (clockOffsetMs() !== 0) {
    // eslint-disable-next-line no-console
    console.warn(`⚠️ [DEMO MODE] ใช้เวลาเดโม: ${nowStamp()} · วันนี้ = ${todayTH()} — ห้ามใช้กับระบบจริง`);
  }
}
/** [W1] เสิร์ฟหน้าเว็บ (subsub-frontend/dist) จาก server ตัวเดียวกัน — Render ขึ้นทั้งระบบเป็น Web Service เดียว
    ถ้ายังไม่ได้ build frontend (dev ปกติ) จะข้ามไป ใช้ Vite :5173 เหมือนเดิม */
function serveFrontend(app: NestExpressApplication): void {
  const dir = [
    process.env.FRONTEND_DIST,
    resolve(__dirname, '../../subsub-frontend/dist'),
    resolve(process.cwd(), '../subsub-frontend/dist'),
  ].find((d): d is string => !!d && existsSync(join(d, 'index.html')));
  if (!dir) return;
  app.useStaticAssets(dir, { index: false });
  // ทุกหน้าที่ไม่ใช่ /api → index.html (react-router จัดการต่อ เช่น /service, /guide, /group/:id)
  app.use((req: { method: string; path: string }, res: { sendFile: (f: string) => void }, next: () => void) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path === '/api' || req.path.startsWith('/api/')) return next();
    res.sendFile(join(dir, 'index.html'));
  });
  // eslint-disable-next-line no-console
  console.log(`[web] เสิร์ฟหน้าเว็บจาก ${dir}`);
}

void bootstrap();
