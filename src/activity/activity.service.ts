import { Injectable } from '@nestjs/common';
import { PrismaService, snapshotName } from '../common';
import type { Prisma } from '../generated/prisma/client';
import { toActivityView } from './activity.mapper';
import type { ActivityTypeView, ActivityView } from './activity.view';

/** A new activity event to record against an invoice. */
interface NewActivity {
  invoiceId: string;
  type: ActivityTypeView;
  description: string;
}

/**
 * Invoice-lifecycle activity log. Its own module so any feature can record
 * events; {@link InvoiceController} injects it to log a "created" event when an
 * invoice is created, and the feed is read back via `GET /activities`.
 */
@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Record one activity event for a user's invoice. */
  create(userId: string, input: NewActivity) {
    return this.prisma.activity.create({ data: { userId, ...input } });
  }

  /**
   * Log the "created" event for a freshly created invoice, building the
   * description from its billed-to party so the controller stays thin.
   */
  logInvoiceCreated(
    userId: string,
    invoice: {
      id: string;
      invoiceNumber: string;
      billToSnapshot: Prisma.JsonValue | null;
    },
  ) {
    const customer = snapshotName(invoice.billToSnapshot) || 'customer';
    return this.create(userId, {
      invoiceId: invoice.id,
      type: 'created',
      description: `Invoice ${invoice.invoiceNumber} created for ${customer}`,
    });
  }

  /** Activity feed for the user (newest first), shaped for the frontend. */
  async findAll(userId: string): Promise<ActivityView[]> {
    const rows = await this.prisma.activity.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        invoice: { select: { invoiceNumber: true, billToSnapshot: true } },
      },
    });
    return rows.map(toActivityView);
  }
}
