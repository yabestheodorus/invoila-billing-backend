import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  CurrentUser,
  EmailRateLimit,
  Public,
  RateLimit,
  ZodValidationPipe,
  parsePagination,
  type PaginationQuery,
} from '../common';
import { ActivityService } from '../activity/activity.service';
import { InvoiceService } from './invoice.service';
import { invoiceSchema, type CreateInvoiceDto } from './invoice.schema';
import type { InvoiceListFilter } from './invoice.view';

const LIST_FILTERS: InvoiceListFilter[] = ['all', 'pending', 'paid', 'overdue'];

function parseStatus(raw?: string): InvoiceListFilter {
  return LIST_FILTERS.includes(raw as InvoiceListFilter)
    ? (raw as InvoiceListFilter)
    : 'all';
}

/**
 * Invoice endpoints. Authentication is enforced by the global
 * `SupabaseAuthGuard` (see CommonModule), so `@CurrentUser('id')` is always the
 * authenticated user. Bodies are validated by `ZodValidationPipe` before any
 * handler runs; persistence and processing live in {@link InvoiceService}.
 */
@RateLimit()
@Controller('/invoices')
export class InvoiceController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly activityService: ActivityService,
  ) {}

  @Post()
  async create(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(invoiceSchema)) dto: CreateInvoiceDto,
  ) {
    const invoices = await this.invoiceService.create(userId, dto);
    // Record the lifecycle "created" event against the primary invoice (the
    // first child for a scheduled invoice) for the dashboard/activity feeds.
    await this.activityService.logInvoiceCreated(userId, invoices[0]);
    return invoices;
  }

  /**
   * Paginated invoices for the table. `?page=&limit=` drive pagination (clamped
   * server-side) and `?status=` filters by derived status. Returns
   * `{ data, pagination }`.
   */
  @Get()
  findAll(
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQuery & { status?: string },
  ) {
    const { page, limit, skip } = parsePagination(query);
    return this.invoiceService.findAll(userId, {
      page,
      limit,
      skip,
      status: parseStatus(query.status),
    });
  }

  /** Aggregates across all the user's invoices (summary cards). */
  @Get('/summary')
  summary(@CurrentUser('id') userId: string) {
    return this.invoiceService.summary(userId);
  }

  @Get('/:id')
  findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.invoiceService.findOne(userId, id);
  }

  /**
   * Email the invoice to its customer, then log the "sent" activity. Throttled by
   * a stricter token-bucket limiter (burst 5, then 1/sec per user) on top of the
   * controller-wide general limit, since each call sends a real email.
   */
  @EmailRateLimit()
  @Post('/:id/send-email')
  async sendEmail(@CurrentUser('id') userId: string, @Param('id') id: string) {
    const result = await this.invoiceService.sendInvoiceEmail(userId, id);
    await this.activityService.create(userId, {
      invoiceId: result.invoiceId,
      type: 'sent',
      description: `Invoice ${result.invoiceNumber} emailed to ${result.customerName || result.recipient}`,
    });
    return result;
  }

  /**
   * Public invoice read for the customer-facing pay page (`/pay/:token`). No
   * auth: the payer follows a shared link and is not signed in. Keyed on the
   * opaque `payToken`, never the internal id.
   */
  @Public()
  @Get('/pay/:token')
  findForPayment(@Param('token') token: string) {
    return this.invoiceService.findForPayment(token);
  }

  /**
   * Public: create a Midtrans payment link for the invoice behind `token`, for
   * the customer-facing pay page. Keyed on the opaque `payToken`. POST because
   * it creates a Midtrans transaction (a side effect), not a pure read.
   */
  @Public()
  @Post('/pay/:token/payment-link')
  getPaymentLink(@Param('token') token: string) {
    return this.invoiceService.createPaymentLink(token);
  }
}
