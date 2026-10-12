import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { env } from '../common/env';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { toApiUser } from '../common/billing/mapper';
import { PrismaService } from '../prisma/prisma.service';

class SignInDto {
  @IsOptional() @IsString() @MaxLength(100) displayName?: string;
  @IsOptional() @IsString() @MaxLength(500) pictureUrl?: string;
}

@Controller('auth')
@UseGuards(LineAuthGuard)
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * POST /api/auth/line — frontend เรียกตอนเปิดแอป (api.signIn)
   * guard verify LINE ID token + upsert user แล้ว (ชื่อ/รูปจาก token ที่ verify แล้ว)
   * โหมด DEV_AUTH_BYPASS: ไม่มี token → ใช้ชื่อ/รูปจาก body แทน
   */
  @Post('line')
  async line(@CurrentUser() me: User, @Body() body: SignInDto) {
    if (env.devAuthBypass && body.displayName) {
      const u = await this.prisma.user.update({
        where: { id: me.id },
        data: { displayName: body.displayName, picUser: body.pictureUrl || null },
      });
      return toApiUser(u);
    }
    return toApiUser(me);
  }

  /** GET /api/auth/me — โปรไฟล์ของ ME */
  @Get('me')
  me(@CurrentUser() me: User) {
    return toApiUser(me);
  }
}
