import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common';
import { toActivityView } from '../activity/activity.mapper';
import { toInvoiceView } from '../invoice/invoice.mapper';
import type { DashboardSummaryView, DashboardView } from './dashboard.view';

/** How many rows each "recent" feed returns on the dashboard. */
const RECENT_INVOICES_LIMIT = 3;
const RECENT_ACTIVITY_LIMIT = 5;

/**
 * Dashboard data, assembled in one round-trip: metrics + recent invoices +
 * recent activity. "Collected" comes from settled payments; "pending"/"overdue"
 * are derived from unpaid invoices (overdue = unpaid + past due, matching the
 * invoice list's status). Reuses the invoice/activity mappers for the feeds.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything the dashboard page renders, in a single payload. */
  async getDashboard(userId: string): Promise<DashboardView> {
    const [summary, invoices, activities] = await Promise.all([
      this.computeSummary(userId),
      this.prisma.invoice.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_INVOICES_LIMIT,
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      }),
      this.prisma.activity.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: RECENT_ACTIVITY_LIMIT,
        include: {
          invoice: { select: { invoiceNumber: true, billToSnapshot: true } },
        },
      }),
    ]);

    return {
      summary,
      recentInvoices: invoices.map((i) => toInvoiceView(i)),
      recentActivity: activities.map(toActivityView),
    };
  }

  private async computeSummary(userId: string): Promise<DashboardSummaryView> {
    // Local midnight — same cutoff the invoice mapper uses to derive "overdue".
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [collected, paymentsReceived, unpaid, invoicesTotal] =
      await Promise.all([
        this.prisma.payment.aggregate({
          _sum: { amount: true },
          where: { status: 'settlement', invoice: { userId } },
        }),
        this.prisma.payment.count({
          where: { status: 'settlement', invoice: { userId } },
        }),
        this.prisma.invoice.findMany({
          where: { userId, status: { not: 'paid' } },
          select: { totalAmount: true, dueDate: true },
        }),
        this.prisma.invoice.count({ where: { userId } }),
      ]);

    let pendingAmount = 0;
    let overdueAmount = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    for (const inv of unpaid) {
      const amount = Number(inv.totalAmount);
      pendingAmount += amount;
      if (inv.dueDate < startOfToday) {
        overdueAmount += amount;
        overdueCount += 1;
      } else {
        pendingCount += 1;
      }
    }

    return {
      totalCollected: Number(collected._sum.amount ?? 0),
      paymentsReceived,
      pendingAmount,
      pendingCount,
      overdueAmount,
      overdueCount,
      invoicesTotal,
    };
  }
}
