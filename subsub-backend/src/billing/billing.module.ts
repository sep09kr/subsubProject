import { Global, Module } from '@nestjs/common';
import { BillingController, DashboardController } from './billing.controller';
import { BillingService } from './billing.service';

@Global()
@Module({
  controllers: [DashboardController, BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
