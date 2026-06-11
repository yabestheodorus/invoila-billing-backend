import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService, snapshotName } from '../common';
import { MidtransService } from '../common/midtrans/midtrans.service';
import { MidtransAccountService } from '../midtrans-account/midtrans-account.service';
import { Prisma, type Invoice } from '../generated/prisma/client';
import {
  invoiceDetailInclude,
  toInvoiceDetail,
} from '../invoice/invoice.mapper';
import type { InvoiceDetailView } from '../invoice/invoice.view';
import { toPaymentDetail, toPaymentView } from './payment.mapper';
import type { MidtransNotification } from './midtrans-notification';

/** Our `order_id` is always an invoice UUID; anything else isn't ours. */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a Midtrans `transaction_status` means for us. */
type Outcome = {
  /** Drives the invoice side effect. */
  kind: 'success' | 'pending' | 'failed' | 'refund';
  /** Normalized value stored on `payments.status`. */
  status: 'settlement' | 'pending' | 'failed' | 'refund';
};

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly midtrans: MidtransService,
    private readonly midtransAccounts: MidtransAccountService,
  ) {}

  /**
   * Process a Midtrans notification webhook (the authoritative source of payment
   * status). Verifies the signature, records the gateway response on `payments`
   * (one row per transaction, upserted as statuses progress), and updates the
   * invoice when the payment succeeds (or is refunded). Idempotent: Midtrans may
   * deliver the same notification more than once.
   */
  async handleNotification(payload: MidtransNotification): Promise<void> {
    // Per-merchant signatures: the server key needed to verify depends on WHICH
    // user owns the invoice, so we must resolve the invoice (and its owner's
    // key) BEFORE we can verify. `order_id` is the invoice UUID we sent at link
    // creation. Acknowledge (but ignore) anything that isn't ours — e.g.
    // Midtrans's "Send test notification" uses `payment_notif_test_…`, which
    // isn't a UUID and can't be mapped to a merchant. Returning 200 stops
    // Midtrans retrying an order_id that will never resolve.
    if (!UUID_RE.test(payload.order_id)) {
      this.logger.warn(
        `Ignoring notification with non-invoice order_id "${payload.order_id}"`,
      );
      return;
    }
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: payload.order_id },
    });
    if (!invoice) {
      this.logger.warn(
        `Ignoring notification for unknown invoice ${payload.order_id}`,
      );
      return;
    }

    // Verify the signature with the invoice OWNER's server key. No key on file →
    // we can't trust the payload, so reject it.
    const creds = await this.midtransAccounts.getDecryptedCreds(invoice.userId);
    if (!creds) {
      throw new UnauthorizedException(
        'No Midtrans credentials for this invoice owner',
      );
    }
    if (!this.midtrans.verifyNotificationSignature(creds.serverKey, payload)) {
      throw new UnauthorizedException('Invalid Midtrans signature');
    }

    await this.applyOutcome(invoice, payload);
  }

  /**
   * Reconcile an invoice on demand by re-querying Midtrans for its transaction
   * status (Core API), then applying it the same way the webhook would. This is
   * the safety net when the async webhook can't reach us (e.g. a local dev
   * server) or is delayed — the public pay/finish pages call it so a paid
   * invoice updates even without the server-to-server notification. Returns the
   * (possibly updated) invoice view.
   */
  async syncByPayToken(payToken: string): Promise<InvoiceDetailView> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { payToken },
    });
    if (!invoice) {
      throw new NotFoundException('Invoice not found');
    }

    // Already settled, or the owner hasn't connected Midtrans → nothing to sync.
    if (invoice.status !== 'paid') {
      const creds = await this.midtransAccounts.getDecryptedCreds(
        invoice.userId,
      );
      if (creds) {
        const status = await this.midtrans.getTransactionStatus(
          creds,
          invoice.id,
        );
        if (status) {
          await this.applyOutcome(invoice, status as MidtransNotification);
        }
      }
    }

    const fresh = await this.prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: invoiceDetailInclude,
    });
    // Drop the sibling list — public endpoint, don't expose other pay tokens.
    return { ...toInvoiceDetail(fresh), billingSchedule: null };
  }

  /**
   * Record a Midtrans transaction payload on `payments` and update the invoice
   * (mark paid on success, revert on refund). Idempotent — safe to run from both
   * the webhook and the on-demand status sync. The caller must have already
   * authenticated the payload (verified signature, or a server-key'd API read).
   */
  private async applyOutcome(
    invoice: Invoice,
    payload: MidtransNotification,
  ): Promise<void> {
    const outcome = this.classify(
      payload.transaction_status,
      payload.fraud_status,
    );
    const va = payload.va_numbers?.[0];

    const data = {
      invoiceId: invoice.id,
      orderId: payload.order_id,
      amount: BigInt(Math.round(Number(payload.gross_amount))),
      currency: payload.currency ?? 'IDR',
      status: outcome.status,
      transactionStatus: payload.transaction_status,
      fraudStatus: payload.fraud_status ?? null,
      statusCode: payload.status_code ?? null,
      statusMessage: payload.status_message ?? null,
      paymentType: payload.payment_type ?? null,
      paymentMethod: this.coarseMethod(payload.payment_type),
      bank:
        va?.bank ??
        payload.bank ??
        (payload.permata_va_number ? 'permata' : null),
      vaNumber: va?.va_number ?? payload.permata_va_number ?? null,
      billerCode: payload.biller_code ?? null,
      billKey: payload.bill_key ?? null,
      store: payload.store ?? null,
      maskedCard: payload.masked_card ?? null,
      cardType: payload.card_type ?? null,
      approvalCode: payload.approval_code ?? null,
      transactionTime: this.parseTime(payload.transaction_time),
      settlementTime: this.parseTime(payload.settlement_time),
      expiryTime: this.parseTime(payload.expiry_time),
      signatureKey: payload.signature_key ?? null,
      rawResponse: payload as unknown as Prisma.InputJsonValue,
      // `transactionId` is added in the upsert below (it's the create key).
    } satisfies Omit<Prisma.PaymentUncheckedCreateInput, 'transactionId'>;

    await this.prisma.$transaction(async (tx) => {
      // One row per Midtrans transaction; refreshed as the status progresses.
      await tx.payment.upsert({
        where: { transactionId: payload.transaction_id },
        create: { ...data, transactionId: payload.transaction_id },
        update: data,
      });

      if (outcome.kind === 'success' && invoice.status !== 'paid') {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            status: 'paid',
            paidAt: data.settlementTime ?? data.transactionTime ?? new Date(),
          },
        });
        const customer = snapshotName(invoice.billToSnapshot) || 'customer';
        await tx.activity.create({
          data: {
            userId: invoice.userId,
            invoiceId: invoice.id,
            type: 'paid',
            description: `Payment received from ${customer} for invoice ${invoice.invoiceNumber}`,
          },
        });
      } else if (outcome.kind === 'refund' && invoice.status === 'paid') {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: 'pending', paidAt: null },
        });
      }
    });

    this.logger.log(
      `Invoice ${invoice.invoiceNumber}: ${payload.transaction_status} → ${outcome.status}`,
    );
  }

  /** The user's payments (newest first), shaped for the payments table. */
  async findAll(userId: string) {
    const rows = await this.prisma.payment.findMany({
      where: { invoice: { userId } },
      orderBy: { createdAt: 'desc' },
      include: {
        invoice: { select: { invoiceNumber: true, billToSnapshot: true } },
      },
    });
    return rows.map(toPaymentView);
  }

  /** A single payment's full Midtrans detail, scoped to the owning user. */
  async findOne(userId: string, id: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, invoice: { userId } },
      include: {
        invoice: { select: { invoiceNumber: true, billToSnapshot: true } },
      },
    });
    if (!payment) {
      throw new NotFoundException(`Payment ${id} not found`);
    }
    return toPaymentDetail(payment);
  }

  /** Map Midtrans `transaction_status` (+ `fraud_status`) to our outcome. */
  private classify(transactionStatus: string, fraudStatus?: string): Outcome {
    switch (transactionStatus) {
      case 'settlement':
        return { kind: 'success', status: 'settlement' };
      case 'capture':
        // Card capture is only money-in once fraud review accepts it.
        return fraudStatus === 'challenge' || fraudStatus === 'deny'
          ? { kind: 'pending', status: 'pending' }
          : { kind: 'success', status: 'settlement' };
      case 'pending':
      case 'authorize':
        return { kind: 'pending', status: 'pending' };
      case 'refund':
      case 'partial_refund':
        return { kind: 'refund', status: 'refund' };
      // deny | cancel | expire | failure
      default:
        return { kind: 'failed', status: 'failed' };
    }
  }

  /** Coarse grouping for the payments list, from Midtrans's `payment_type`. */
  private coarseMethod(paymentType?: string): string | null {
    if (!paymentType) return null;
    if (paymentType === 'credit_card') return 'credit_card';
    if (paymentType === 'qris') return 'qris';
    if (paymentType === 'bank_transfer' || paymentType === 'echannel') {
      return 'bank_transfer';
    }
    const ewallets = ['gopay', 'shopeepay', 'dana', 'ovo', 'linkaja'];
    if (ewallets.includes(paymentType)) return 'ewallet';
    return null;
  }

  /** Midtrans timestamps are "YYYY-MM-DD HH:mm:ss" in WIB (Asia/Jakarta, +07). */
  private parseTime(value?: string): Date | null {
    if (!value) return null;
    const d = new Date(`${value.replace(' ', 'T')}+07:00`);
    return isNaN(d.getTime()) ? null : d;
  }
}
