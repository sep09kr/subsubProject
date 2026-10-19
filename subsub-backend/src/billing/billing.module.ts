import { Global, Module } from '@nestjs/common';
import { BillingController, ClockController, DashboardController } from './billing.controller';
import { BillingService } from './billing.service';

@Global()
@Module({
  controllers: [DashboardController, BillingController, ClockController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
