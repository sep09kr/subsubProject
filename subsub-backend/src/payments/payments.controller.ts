import {
  Body,
  Controller,
  Delete,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { User } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { SLIP_MAX_BYTES, type UploadedSlip } from '../data/slip-storage.service';
import { RejectSlipDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

/* endpoint ตรงกับ subsub-frontend src/api/http.ts */
@Controller()
@UseGuards(LineAuthGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** multipart: field "slip" */
  @Post('groups/:id/slips')
  @UseInterceptors(FileInterceptor('slip', { limits: { fileSize: SLIP_MAX_BYTES } }))
  submit(@CurrentUser() me: User, @Param('id') id: string, @UploadedFile() slip?: UploadedSlip) {
    return this.payments.submit(me, id, slip);
  }

  @Delete('groups/:id/slips/waiting')
  async cancelWaiting(@CurrentUser() me: User, @Param('id') id: string) {
    if (!(await this.payments.cancelWaiting(me.id, id))) throw new NotFoundException('ไม่มีสลิปที่รอตรวจ');
    return true;
  }

  @Post('slips/:paymentId/verify')
  approve(@CurrentUser() me: User, @Param('paymentId') paymentId: string) {
    return this.payments.approve(me, paymentId);
  }

  @Post('slips/:paymentId/reject')
  reject(@CurrentUser() me: User, @Param('paymentId') paymentId: string, @Body() dto: RejectSlipDto) {
    return this.payments.reject(me, paymentId, dto.reason);
  }
}
