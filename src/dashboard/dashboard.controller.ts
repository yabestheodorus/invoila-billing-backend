import { Controller, Get } from '@nestjs/common';
import { CurrentUser, RateLimit } from '../common';
import { DashboardService } from './dashboard.service';

/** Authenticated dashboard reads (metrics for the signed-in user). */
@RateLimit()
@Controller('/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  getDashboard(@CurrentUser('id') userId: string) {
    return this.dashboard.getDashboard(userId);
  }
}
