import { Module } from '@nestjs/common';
import { MidtransAccountController } from './midtrans-account.controller';
import { MidtransAccountService } from './midtrans-account.service';

@Module({
  // PrismaService, CryptoService, MidtransService come from the global CommonModule.
  controllers: [MidtransAccountController],
  providers: [MidtransAccountService],
  exports: [MidtransAccountService], // used by InvoiceModule + PaymentModule
})
export class MidtransAccountModule {}
