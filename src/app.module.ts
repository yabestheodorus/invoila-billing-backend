import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CommonModule } from './common/common.module';
import { UserModule } from './user/user.module';
import { InvoiceModule } from './invoice/invoice.module';
import { CustomerModule } from './customer/customer.module';
import { BusinessProfileModule } from './business-profile/business-profile.module';
import { BillingScheduleModule } from './billing-schedule/billing-schedule.module';
import { ActivityModule } from './activity/activity.module';
import { PaymentModule } from './payment/payment.module';
import { MidtransAccountModule } from './midtrans-account/midtrans-account.module';
import { EmailModule } from './email/email.module';
import { DashboardModule } from './dashboard/dashboard.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    UserModule,
    InvoiceModule,
    CustomerModule,
    BusinessProfileModule,
    BillingScheduleModule,
    ActivityModule,
    PaymentModule,
    MidtransAccountModule,
    EmailModule,
    DashboardModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule { }
