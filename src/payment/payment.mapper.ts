/**
 * Maps persisted `payments` rows → the frontend payment read models
 * ({@link PaymentView} / {@link PaymentDetailView}). Money becomes a JS number
 * and dates become ISO strings here, so the frontend renders the response as-is.
 */
import type { Prisma } from '../generated/prisma/client';
import { snapshotName } from '../common/snapshot';
import type {
  PaymentDetailView,
  PaymentMethodView,
  PaymentStatusView,
  PaymentView,
} from './payment.view';

/** A payment with the bits of its invoice the views need. */
type PaymentRow = Prisma.PaymentGetPayload<{
  include: {
    invoice: { select: { invoiceNumber: true; billToSnapshot: true } };
  };
}>;

export function toPaymentView(p: PaymentRow): PaymentView {
  return {
    id: p.id,
    invoiceId: p.invoiceId,
    invoiceNumber: p.invoice.invoiceNumber,
    customerName: snapshotName(p.invoice.billToSnapshot),
    amount: Number(p.amount),
    method: p.paymentMethod as PaymentMethodView | null,
    status: p.status as PaymentStatusView,
    paidAt: (p.settlementTime ?? p.transactionTime)?.toISOString() ?? null,
  };
}

export function toPaymentDetail(p: PaymentRow): PaymentDetailView {
  return {
    ...toPaymentView(p),
    orderId: p.orderId,
    transactionId: p.transactionId,
    currency: p.currency ?? 'IDR',
    paymentType: p.paymentType,
    transactionStatus: p.transactionStatus,
    fraudStatus: p.fraudStatus,
    statusCode: p.statusCode,
    statusMessage: p.statusMessage,
    bank: p.bank,
    vaNumber: p.vaNumber,
    billerCode: p.billerCode,
    billKey: p.billKey,
    store: p.store,
    maskedCard: p.maskedCard,
    cardType: p.cardType,
    approvalCode: p.approvalCode,
    transactionTime: p.transactionTime?.toISOString() ?? null,
    settlementTime: p.settlementTime?.toISOString() ?? null,
    expiryTime: p.expiryTime?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    raw: (p.rawResponse ?? null) as Record<string, unknown> | null,
  };
}
