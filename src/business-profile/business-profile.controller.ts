import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, RateLimit, ZodValidationPipe } from '../common';
import { BusinessProfileService } from './business-profile.service';
import {
  businessProfileSchema,
  type BusinessProfileDto,
} from './business-profile.schema';

/** Business-profile endpoints (protected by the global SupabaseAuthGuard). */
@RateLimit()
@Controller('/business-profile')
export class BusinessProfileController {
  constructor(
    private readonly businessProfileService: BusinessProfileService,
  ) {}

  @Get()
  get(@CurrentUser('id') userId: string) {
    return this.businessProfileService.get(userId);
  }

  @Post()
  upsert(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(businessProfileSchema)) dto: BusinessProfileDto,
  ) {
    return this.businessProfileService.upsert(userId, dto);
  }
}
