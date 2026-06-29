import { Controller, Get } from '@nestjs/common';
import { CurrentUser, RateLimit } from '../common';
import { BillingScheduleService } from './billing-schedule.service';

/** Billing-schedule reads (protected by the global SupabaseAuthGuard). */
@RateLimit()
@Controller('/billing-schedules')
export class BillingScheduleController {
  constructor(
    private readonly billingScheduleService: BillingScheduleService,
  ) {}

  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.billingScheduleService.findAll(userId);
  }
}
