import { Module } from '@nestjs/common';
import { CommonModule } from '../common';
import { MidtransAccountModule } from '../midtrans-account/midtrans-account.module';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';

@Module({
  imports: [
    CommonModule, // PrismaService + MidtransService (CommonModule is global)
    MidtransAccountModule, // resolves the invoice owner's server key for signature verify
  ],
  controllers: [PaymentController],
  providers: [PaymentService],
})
export class PaymentModule {}
