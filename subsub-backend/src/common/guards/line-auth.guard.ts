import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { env } from '../env';
import { PrismaService } from '../../prisma/prisma.service';
import { LineTokenService } from '../../auth/line-token.service';

/**
 * Guard หลักของทุก endpoint:
 *  - อ่าน Bearer id_token จาก Authorization header → verify กับ LINE → ได้ lineUid
 *  - upsert User แล้วแนบ req.user (ME) ให้ controller ใช้ผ่าน @CurrentUser()
 * โหมด dev (DEV_AUTH_BYPASS=true): ข้าม LINE ใช้ header `x-dev-user-id` เป็น lineUid แทน
 */
@Injectable()
export class LineAuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lineToken: LineTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: unknown }>();

    if (env.devAuthBypass) {
      const devUid = (req.headers['x-dev-user-id'] as string) || 'dev-user';
      // ไม่ทับชื่อที่ POST /auth/line ตั้งไว้ (สร้างใหม่เท่านั้นถ้ายังไม่มี)
      req.user = await this.prisma.user.upsert({
        where: { lineUid: devUid },
        update: {},
        create: { lineUid: devUid, displayName: 'Dev User' },
      });
      return true;
    }

    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token) throw new UnauthorizedException('ต้องแนบ LINE id_token (Authorization: Bearer ...)');

    const profile = await this.lineToken.verifyIdToken(token);
    req.user = await this.upsertUser(profile);
    return true;
  }

  private async upsertUser(p: { lineUid: string; displayName: string; picture?: string }) {
    return this.prisma.user.upsert({
      where: { lineUid: p.lineUid },
      update: { displayName: p.displayName, picUser: p.picture ?? null },
      create: { lineUid: p.lineUid, displayName: p.displayName, picUser: p.picture ?? null },
    });
  }
}
