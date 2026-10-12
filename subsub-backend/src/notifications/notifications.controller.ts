import { Controller, Get, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(LineAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  listMine(@CurrentUser() user: User) {
    return this.notifications.listMine(user.id);
  }
}
