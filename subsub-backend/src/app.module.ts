import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { DataModule } from './data/data.module';
import { GroupsModule } from './groups/groups.module';
import { LineModule } from './line/line.module';
import { MembersModule } from './members/members.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';

@Module({
  imports: [
    PrismaModule,
    DataModule,
    LineModule,
    NotificationsModule,
    AuthModule,
    BillingModule,
    GroupsModule,
    MembersModule,
    PaymentsModule,
    SubscriptionsModule,
  ],
})
export class AppModule {}
