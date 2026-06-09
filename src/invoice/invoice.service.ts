import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PrismaService,
  paginationMeta,
  partySnapshot,
  type PartySnapshot,
} from '../common';
import { Prisma } from '../generated/prisma/client';
import { CustomerService } from '../customer/customer.service';
import { MidtransService } from '../common/midtrans/midtrans.service';
import { ResendService } from '../common/resend/resend.service';
import type { InvoiceEmailData } from '../common/resend/invoice-email.template';
import { MidtransAccountService } from '../midtrans-account/midtrans-account.service';
import type { CreateInvoiceDto } from './invoice.schema';
import { toInvoiceDetail, toInvoiceView } from './invoice.mapper';
import type { InvoiceListFilter, InvoiceSummaryView } from './invoice.view';
import {
  buildScheduleData,
  computePortions,
  computeTotals,
  type Portion,
} from './invoice.calculations';

/** Map a snapshot party to the email template's party shape (nulls, not undefined). */
function toEmailParty(p: PartySnapshot): InvoiceEmailData['from'] {
  return {
    name: p.name ?? '',
    email: p.email ?? null,
    line1: p.line1 ?? null,
    line2: p.line2 ?? null,
    city: p.city ?? null,
    postal: p.postal ?? null,
    country: p.country ?? null,
  };
}

/** Format a due date for the email subject/body, e.g. "20 Jun 2026". */
function formatEmailDate(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

/**
 * All invoice persistence and data processing. Controllers stay thin: they
 * authenticate, validate, and delegate here.
 *
 * Totals are computed server-side (never trusted from the client) and billing
 * parties are snapshotted onto each invoice. A non-one-time schedule becomes a
 * `billing_schedules` row that owns N child invoices (one per installment /
 * deposit-balance term); each child carries its portion as a single line item.
 */
@Injectable()
export class InvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomerService,
    private readonly midtrans: MidtransService,
    private readonly resend: ResendService,
    private readonly midtransAccounts: MidtransAccountService,
  ) {}

  async create(userId: string, dto: CreateInvoiceDto) {
    const { subtotal, discountAmount, total } = computeTotals(dto);
    const customerId = await this.customers.resolveForInvoice(
      userId,
      dto.customerId,
      dto.to,
    );
    const snapshots = {
      billFromSnapshot: dto.from as Prisma.InputJsonValue,
      billToSnapshot: dto.to as Prisma.InputJsonValue,
      notes: dto.notes,
      emailMessage: dto.message,
      emailCc: dto.cc,
      issuedDate: new Date(dto.meta.issued),
    };

    // Everything runs in one transaction so the invoice number is allocated
    // atomically with the row(s) it belongs to: a rollback also rolls back the
    // counter bump, so a failed create never leaves a gap.
    return this.prisma.$transaction(async (tx) => {
      const invoiceNumber = await this.nextInvoiceNumber(tx, userId);

      // One-time → a single standalone invoice with the full line items.
      if (dto.schedule.type === 'one_time') {
        const invoice = await tx.invoice.create({
          data: {
            userId,
            customer: { connect: { id: customerId } },
            invoiceNumber,
            dueDate: new Date(dto.meta.dueDate),
            subtotalAmount: BigInt(subtotal),
            discountPct: dto.discountPct,
            discountAmount: BigInt(discountAmount),
            totalAmount: BigInt(total),
            ...snapshots,
            items: {
              create: dto.items.map((item, index) => ({
                description: item.description,
                quantity: item.qty,
                unitPrice: BigInt(item.price),
                amount: BigInt(item.qty * item.price),
                sortOrder: index,
              })),
            },
          },
          include: this.detailInclude,
        });
        return [invoice];
      }

      // Scheduled → one billing_schedules row owning N child invoices, each
      // numbered "{invoiceNumber}-{seq}".
      const portions = computePortions(
        dto.schedule,
        total,
        new Date(dto.meta.dueDate),
      );

      const schedule = await tx.billingSchedule.create({
        data: buildScheduleData(dto.schedule, userId, total),
      });

      const createChild = (p: Portion) =>
        tx.invoice.create({
          data: {
            userId,
            customer: { connect: { id: customerId } },
            billingSchedule: { connect: { id: schedule.id } },
            invoiceNumber: `${invoiceNumber}-${p.seq}`,
            seq: p.seq,
            label: p.label,
            dueDate: p.dueDate,
            subtotalAmount: BigInt(p.amount),
            discountPct: 0,
            discountAmount: BigInt(0),
            totalAmount: BigInt(p.amount),
            ...snapshots,
            items: {
              create: [
                {
                  description: p.label,
                  quantity: 1,
                  unitPrice: BigInt(p.amount),
                  amount: BigInt(p.amount),
                  sortOrder: 0,
                },
              ],
            },
          },
          include: this.detailInclude,
        });

      const created: Awaited<ReturnType<typeof createChild>>[] = [];
      for (const p of portions) {
        created.push(await createChild(p));
      }
      return created;
    });
  }

  /**
   * Paginated invoices for the table (newest first), optionally filtered by
   * derived status. Returns the page of rows plus pagination metadata.
   */
  async findAll(
    userId: string,
    opts: {
      page: number;
      limit: number;
      skip: number;
      status: InvoiceListFilter;
    },
  ) {
    const where = this.listWhere(userId, opts.status);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: opts.skip,
        take: opts.limit,
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return {
      data: rows.map((r) => toInvoiceView(r)),
      pagination: paginationMeta(opts.page, opts.limit, total),
    };
  }

  /** Aggregates across ALL of the user's invoices for the summary cards. */
  async summary(userId: string): Promise<InvoiceSummaryView> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [unpaid, paid] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { userId, status: { not: 'paid' } },
        select: { totalAmount: true, dueDate: true },
      }),
      this.prisma.invoice.aggregate({
        _sum: { totalAmount: true },
        _count: true,
        where: { userId, status: 'paid' },
      }),
    ]);

    let outstandingAmount = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    for (const inv of unpaid) {
      const amount = Number(inv.totalAmount);
      outstandingAmount += amount;
      if (inv.dueDate < startOfToday) {
        overdueAmount += amount;
        overdueCount += 1;
      }
    }

    return {
      outstandingAmount,
      unpaidCount: unpaid.length,
      paidAmount: Number(paid._sum.totalAmount ?? 0),
      paidCount: paid._count,
      overdueAmount,
      overdueCount,
    };
  }

  /**
   * Where-clause for a list status filter. "overdue" and "pending" are derived
   * from the stored status + due date (there's no stored "overdue"), matching
   * the invoice mapper: overdue = unpaid & past due, pending = unpaid & not yet.
   */
  private listWhere(
    userId: string,
    status: InvoiceListFilter,
  ): Prisma.InvoiceWhereInput {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    switch (status) {
      case 'paid':
        return { userId, status: 'paid' };
      case 'overdue':
        return {
          userId,
          status: { not: 'paid' },
          dueDate: { lt: startOfToday },
        };
      case 'pending':
        return {
          userId,
          status: { not: 'paid' },
          dueDate: { gte: startOfToday },
        };
      default:
        return { userId };
    }
  }

  /** Full detail read model: parties, items, totals, and schedule + siblings. */
  async findOne(userId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, userId },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        billingSchedule: {
          include: {
            invoices: {
              include: { items: { orderBy: { sortOrder: 'asc' } } },
              orderBy: { seq: 'asc' },
            },
          },
        },
      },
    });
    if (!invoice) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }
    return toInvoiceDetail(invoice);
  }

  /**
   * Public read for the customer pay page — looked up by opaque `payToken`
   * alone (no user scoping, never the internal id), since the payer follows a
   * shared link and isn't authenticated. Returns the same list view model the
   * table uses.
   */
  async findForPayment(payToken: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { payToken },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    return toInvoiceView(invoice);
  }

  /**
   * Create a Midtrans payment link for the invoice behind `payToken` (the
   * public pay page). Looked up by the opaque token alone — never the internal
   * id — since the payer follows a shared link and isn't authenticated. Bills
   * the snapshotted total to the invoice's connected customer.
   */
  async createPaymentLink(payToken: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { payToken },
      include: { customer: true },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }
    if (invoice.status === 'paid') {
      throw new BadRequestException('This invoice is already paid');
    }
    if (!invoice.customer) {
      throw new BadRequestException('Invoice has no customer to bill');
    }
    // Bill the invoice OWNER's own Midtrans merchant (no shared platform escrow).
    const creds = await this.midtransAccounts.getDecryptedCreds(invoice.userId);
    if (!creds) {
      throw new BadRequestException(
        "This business hasn't enabled online payments yet.",
      );
    }
    // `order_id` must be unique within the merchant, so we use the invoice UUID
    // (not the per-user `invoiceNumber`). The webhook looks the invoice up by
    // this id. `finish` returns the payer to our pay page.
    const appUrl = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return this.midtrans.createPaymentLink(
      creds,
      invoice.id,
      Number(invoice.totalAmount),
      invoice.customer,
      `${appUrl}/pay/${invoice.payToken}/finish`,
    );
  }

  /**
   * Email the invoice to its billed-to customer via Resend, using the snapshotted
   * parties/items. Records an `email_logs` row (sent or failed) and flips the
   * invoice's `emailSent`/`emailSentAt`. Returns who it went to so the controller
   * can log the activity. Scoped to the owner (`userId`).
   */
  async sendInvoiceEmail(userId: string, id: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, userId },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!invoice) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }

    const to = partySnapshot(invoice.billToSnapshot);
    const from = partySnapshot(invoice.billFromSnapshot);
    if (!to.email) {
      throw new BadRequestException(
        'This invoice has no customer email to send to.',
      );
    }

    const appUrl = process.env.PUBLIC_APP_URL ?? 'http://localhost:3000';
    const data: InvoiceEmailData = {
      invoiceNumber: invoice.invoiceNumber,
      from: toEmailParty(from),
      to: toEmailParty(to),
      items: invoice.items.map((it) => ({
        description: it.description,
        amount: Number(it.amount),
      })),
      discountPct: Number(invoice.discountPct),
      discountAmount: Number(invoice.discountAmount),
      total: Number(invoice.totalAmount),
      dueDate: formatEmailDate(invoice.dueDate),
      message: invoice.emailMessage ?? undefined,
      notes: invoice.notes ?? undefined,
      payUrl: `${appUrl}/pay/${invoice.payToken}`,
    };

    let providerMessageId: string | undefined;
    try {
      const result = await this.resend.sendInvoiceEmail(to.email, data, {
        cc: invoice.emailCc ?? undefined,
        // Sender display name = the invoice's business (the "From" party).
        fromName: from.name || undefined,
      });
      // Resend's email id — lets the webhook map open/delivery events back here.
      providerMessageId = result?.id;
    } catch (e) {
      await this.prisma.emailLog.create({
        data: {
          invoiceId: invoice.id,
          recipientEmail: to.email,
          status: 'failed',
          errorMessage: e instanceof Error ? e.message : 'Unknown error',
        },
      });
      throw new BadRequestException('Failed to send the invoice email.');
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.emailLog.create({
        data: {
          invoiceId: invoice.id,
          recipientEmail: to.email,
          status: 'sent',
          sentAt: now,
          providerMessageId,
        },
      }),
      this.prisma.invoice.update({
        where: { id: invoice.id },
        data: { emailSent: true, emailSentAt: now },
      }),
    ]);

    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: to.name ?? '',
      recipient: to.email,
    };
  }

  // --- internals ----------------------------------------------------------

  private readonly detailInclude = {
    items: { orderBy: { sortOrder: 'asc' } },
    billingSchedule: true,
    payments: true,
  } satisfies Prisma.InvoiceInclude;

  /**
   * Allocate the next invoice number for a user: "{invoicePrefix}-{0001}".
   *
   * The counter lives on the user's BusinessProfile and is bumped with an
   * atomic `increment`, which takes a row lock — so concurrent creates serialize
   * and can never receive the same number. Must run inside the create
   * transaction (passed `tx`) so it shares that transaction's atomicity.
   */
  private async nextInvoiceNumber(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<string> {
    try {
      const { invoicePrefix, invoiceSeq } = await tx.businessProfile.update({
        where: { userId },
        data: { invoiceSeq: { increment: 1 } },
        select: { invoicePrefix: true, invoiceSeq: true },
      });
      return `${invoicePrefix}-${String(invoiceSeq).padStart(4, '0')}`;
    } catch (e) {
      // No business profile yet → nothing to number against.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2025'
      ) {
        throw new BadRequestException(
          'Set up your business profile before creating invoices.',
        );
      }
      throw e;
    }
  }
}
