import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common';

/**
 * Read access to billing schedules. Schedules are created together with an
 * invoice (see InvoiceService), not on their own, so there is no create here.
 */
@Injectable()
export class BillingScheduleService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string) {
    return this.prisma.billingSchedule.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
