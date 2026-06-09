import { Module } from '@nestjs/common';
import { BillingScheduleController } from './billing-schedule.controller';
import { BillingScheduleService } from './billing-schedule.service';

@Module({
  controllers: [BillingScheduleController],
  providers: [BillingScheduleService],
  exports: [BillingScheduleService],
})
export class BillingScheduleModule {}
