import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { SLIP_MAX_BYTES, type UploadedSlip } from '../data/slip-storage.service';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { GroupsService } from './groups.service';

/* endpoint ตรงกับ subsub-frontend src/api/http.ts (prefix /api ตั้งใน main.ts) */
@Controller()
@UseGuards(LineAuthGuard)
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  /** GET /my-groups → GroupRow[] · ?role=member → MemberGroupRow[] */
  @Get('my-groups')
  myGroups(@CurrentUser() me: User, @Query('role') role?: string) {
    return role === 'member' ? this.groups.memberGroups(me.id) : this.groups.myGroups(me.id);
  }

  @Post('groups')
  create(@CurrentUser() me: User, @Body() dto: CreateGroupDto) {
    return this.groups.create(me, dto);
  }

  @Patch('groups/:id')
  update(@CurrentUser() me: User, @Param('id') id: string, @Body() dto: UpdateGroupDto) {
    return this.groups.update(me, id, dto);
  }

  @Get('groups/:id')
  detail(@CurrentUser() me: User, @Param('id') id: string) {
    return this.groups.detail(me.id, id);
  }

  @Delete('groups/:id')
  async close(@CurrentUser() me: User, @Param('id') id: string) {
    if (!(await this.groups.close(me, id))) throw new NotFoundException();
    return true;
  }

  @Get('groups/:id/billing')
  billingInfo(@Param('id') id: string) {
    return this.groups.billingInfo(id);
  }

  /* ---------- เข้าร่วมกลุ่ม ---------- */
  @Get('invites/:code')
  findByCode(@Param('code') code: string) {
    return this.groups.findByCode(code);
  }

  @Get('groups/:id/preview')
  preview(@Param('id') id: string) {
    return this.groups.preview(id);
  }

  @Get('groups/:id/join-status')
  joinStatus(@CurrentUser() me: User, @Param('id') id: string) {
    return this.groups.memberJoinStatus(me.id, id);
  }

  @Get('groups/:id/quote')
  quote(@Param('id') id: string) {
    return this.groups.quote(id);
  }

  /** multipart: field "slip" = รูปสลิปแรกเข้า */
  @Post('groups/:id/join')
  @UseInterceptors(FileInterceptor('slip', { limits: { fileSize: SLIP_MAX_BYTES } }))
  join(@CurrentUser() me: User, @Param('id') id: string, @UploadedFile() slip?: UploadedSlip) {
    return this.groups.join(me, id, slip);
  }
}
