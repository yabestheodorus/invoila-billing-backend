import { Module } from '@nestjs/common';
import { CustomerModule } from '../customer/customer.module';
import { ActivityModule } from '../activity/activity.module';
import { MidtransAccountModule } from '../midtrans-account/midtrans-account.module';
import { InvoiceController } from './invoice.controller';
import { InvoiceService } from './invoice.service';
import { CommonModule } from '../common';

@Module({
  imports: [
    CustomerModule, // CustomerService resolves/creates the invoice's customer
    ActivityModule, // ActivityService logs the "created" event on invoice create
    MidtransAccountModule, // resolves the invoice owner's Midtrans credentials
    CommonModule,
  ],
  controllers: [InvoiceController],
  providers: [InvoiceService],
})
export class InvoiceModule {}
