import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { SubscriptionDto } from './dto/subscription.dto';
import { SubscriptionsService } from './subscriptions.service';

/* endpoint ตรงกับ subsub-frontend src/api/http.ts */
@Controller('subscriptions')
@UseGuards(LineAuthGuard)
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Get()
  list(@CurrentUser() me: User) {
    return this.subs.list(me.id);
  }

  @Get(':id')
  get(@CurrentUser() me: User, @Param('id') id: string) {
    return this.subs.get(me.id, id);
  }

  @Post()
  add(@CurrentUser() me: User, @Body() dto: SubscriptionDto) {
    return this.subs.add(me.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() me: User, @Param('id') id: string, @Body() dto: SubscriptionDto) {
    return this.subs.update(me.id, id, dto);
  }

  @Post(':id/paid')
  async paid(@CurrentUser() me: User, @Param('id') id: string) {
    const s = await this.subs.markPaid(me.id, id);
    if (!s) throw new NotFoundException();
    return s;
  }

  @Post(':id/unpaid')
  async unpaid(@CurrentUser() me: User, @Param('id') id: string) {
    const s = await this.subs.unmarkPaid(me.id, id);
    if (!s) throw new NotFoundException();
    return s;
  }

  @Post(':id/end')
  async end(@CurrentUser() me: User, @Param('id') id: string) {
    if (!(await this.subs.end(me.id, id))) throw new NotFoundException();
    return true;
  }
}
