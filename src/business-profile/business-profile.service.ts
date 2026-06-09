import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common';
import type { BusinessProfileDto } from './business-profile.schema';

/** The user's single business profile (invoice sender / "From"). */
@Injectable()
export class BusinessProfileService {
  constructor(private readonly prisma: PrismaService) {}

  /** Returns the profile, or null if the user hasn't set one up yet. */
  get(userId: string) {
    return this.prisma.businessProfile.findUnique({ where: { userId } });
  }

  /** Create or update the user's profile (one per user). */
  upsert(userId: string, dto: BusinessProfileDto) {
    return this.prisma.businessProfile.upsert({
      where: { userId },
      create: { userId, ...dto },
      update: dto,
    });
  }
}
