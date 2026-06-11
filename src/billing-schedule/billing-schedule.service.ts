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
      // Every invoice now has a schedule; the `one_time` ones are just the
      // single-invoice wrapper, not a multi-invoice plan — exclude them so this
      // only returns real recurring/installment/deposit-balance schedules.
      where: { userId, type: { not: 'one_time' } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
