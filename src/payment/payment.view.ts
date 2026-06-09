/**
 * Payment read models — the ready-to-render shapes the frontend expects.
 *
 * KEEP IN SYNC with the frontend `frontend/types/payment.ts` (`Payment`,
 * `PaymentDetail`, `PaymentMethod`, `PaymentStatus`). Money is a JS number and
 * all dates are ISO strings, so the frontend renders the response as-is.
 */

/** Coarse channel grouping for the list; null when Midtrans sent something we
 *  don't bucket into one of the four. */
export type PaymentMethodView =
  | 'bank_transfer'
  | 'ewallet'
  | 'credit_card'
  | 'qris';

export type PaymentStatusView = 'pending' | 'settlement' | 'failed' | 'refund';

/** Row in the payments table. */
export interface PaymentView {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  amount: number;
  method: PaymentMethodView | null;
  status: PaymentStatusView;
  /** Settlement (or transaction) time as ISO datetime; null when neither set. */
  paidAt: string | null;
}

/** Everything captured from the Midtrans response, for the detail page. */
export interface PaymentDetailView extends PaymentView {
  orderId: string;
  transactionId: string;
  currency: string;
  paymentType: string | null;
  transactionStatus: string;
  fraudStatus: string | null;
  statusCode: string | null;
  statusMessage: string | null;
  bank: string | null;
  vaNumber: string | null;
  billerCode: string | null;
  billKey: string | null;
  store: string | null;
  maskedCard: string | null;
  cardType: string | null;
  approvalCode: string | null;
  /** ISO datetimes, or null. */
  transactionTime: string | null;
  settlementTime: string | null;
  expiryTime: string | null;
  createdAt: string;
  updatedAt: string;
  /** The full raw Midtrans notification payload (audit trail). */
  raw: Record<string, unknown> | null;
}
