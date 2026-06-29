import { Controller, Get } from '@nestjs/common';
import { CurrentUser, RateLimit } from '../common';
import { ActivityService } from './activity.service';

/** Activity feed reads (protected by the global SupabaseAuthGuard). */
@RateLimit()
@Controller('/activities')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.activityService.findAll(userId);
  }
}
