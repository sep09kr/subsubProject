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

  const prisma = app.get(PrismaService);
  await prisma.enableShutdownHooks(app);

  await app.listen(env.port);
  // eslint-disable-next-line no-console
  console.log(`SubSub backend running on http://localhost:${env.port}/api`);
  if (clockOffsetMs() !== 0) {
    // eslint-disable-next-line no-console
    console.warn(`⚠️ [DEMO MODE] ใช้เวลาเดโม: ${nowStamp()} · วันนี้ = ${todayTH()} — ห้ามใช้กับระบบจริง`);
  }
}
void bootstrap();
