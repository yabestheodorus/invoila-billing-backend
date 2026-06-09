/**
 * Validation for a user's Midtrans merchant credentials.
 *
 * Keys are checked only for presence (non-empty), NOT format: Midtrans key
 * shapes are not contractual and could change, so a regex would risk rejecting
 * valid keys and create rework. Real authenticity is proven by a live
 * authentication call at save time (see MidtransAccountService.upsert).
 *
 * `environment` is required and chosen explicitly by the user — sandbox and
 * production keys share the same prefix, so it cannot be inferred from the key.
 */
import { z } from 'zod';

export const midtransAccountSchema = z.object({
  merchantId: z.string().trim().min(1, 'Required'),
  serverKey: z.string().trim().min(1, 'Required'),
  clientKey: z.string().trim().min(1, 'Required'),
  environment: z.enum(['sandbox', 'production']),
});

export type MidtransAccountDto = z.infer<typeof midtransAccountSchema>;
