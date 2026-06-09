/**
 * Midtrans HTTP notification (webhook) payload.
 * Reference: https://docs.midtrans.com/docs/https-notification-webhooks
 *
 * Only the signed core fields are guaranteed on every notification; the rest are
 * channel-specific (VA, e-wallet, card, OTC…), so they're all optional — which
 * is exactly why the `payments` table keeps most columns nullable.
 */
export interface MidtransNotification {
  // Always present (and part of the signature).
  order_id: string;
  status_code: string;
  gross_amount: string;
  signature_key: string;
  transaction_id: string;
  transaction_status: string;

  // Common, usually present.
  payment_type?: string;
  fraud_status?: string;
  status_message?: string;
  currency?: string;
  transaction_time?: string;
  settlement_time?: string;
  expiry_time?: string;

  // Bank transfer / virtual account.
  va_numbers?: { bank: string; va_number: string }[];
  permata_va_number?: string;
  bank?: string;

  // Mandiri Bill Payment (echannel).
  biller_code?: string;
  bill_key?: string;

  // Over-the-counter (Alfamart / Indomaret).
  store?: string;

  // Card.
  masked_card?: string;
  card_type?: string;
  approval_code?: string;

  // Anything else Midtrans includes is preserved in raw_response.
  [key: string]: unknown;
}
