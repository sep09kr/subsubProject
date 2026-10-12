import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { User } from '@prisma/client';

/** ดึง User (ME) ที่ LineAuthGuard แนบไว้ใน request */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): User => {
  const req = ctx.switchToHttp().getRequest<{ user: User }>();
  return req.user;
});
