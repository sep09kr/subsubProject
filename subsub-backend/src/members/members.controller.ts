import { Controller, Delete, Get, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { MembersService } from './members.service';

/* endpoint ตรงกับ subsub-frontend src/api/http.ts */
@Controller('groups/:id')
@UseGuards(LineAuthGuard)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get('me')
  myMembership(@CurrentUser() me: User, @Param('id') id: string) {
    return this.members.myMembership(me.id, id);
  }

  @Delete('join')
  async cancelJoin(@CurrentUser() me: User, @Param('id') id: string) {
    if (!(await this.members.cancelJoin(me, id))) throw new NotFoundException('ไม่มีคำขอที่รออนุมัติ');
    return true;
  }

  @Post('leave')
  requestLeave(@CurrentUser() me: User, @Param('id') id: string) {
    return this.members.requestLeave(me, id);
  }

  @Post('renew')
  async confirmRenew(@CurrentUser() me: User, @Param('id') id: string) {
    if (!(await this.members.confirmRenew(me, id))) throw new NotFoundException('ไม่อยู่ในช่วงยืนยันต่ออายุ');
    return true;
  }

  @Delete('leave')
  cancelLeave(@CurrentUser() me: User, @Param('id') id: string) {
    return this.members.cancelLeave(me, id);
  }

  @Post('members/:uid/remind')
  remind(@CurrentUser() me: User, @Param('id') id: string, @Param('uid') uid: string) {
    return this.members.remind(me, id, uid);
  }
}
