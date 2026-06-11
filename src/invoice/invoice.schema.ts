/**
 * Invoice request validation — Zod schemas.
 *
 * KEEP IDENTICAL to the frontend `frontend/types/invoice-form.ts` so the client
 * and server validate the exact same shape (same fields, rules, and messages).
 * Any change here must be mirrored there, and vice versa.
 */
import { z } from 'zod';

export const partySchema = z.object({
  name: z.string().min(1, 'Required'),
  email: z.email('Enter a valid email'),
  line1: z.string().min(1, 'Required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'Required'),
  // Truly optional: allow empty string (not just undefined) — must mirror the
  // frontend partySchema, where the read-only "From" profile may have no postal.
  postal: z.string().optional(),
  country: z.string().min(1, 'Required'),
  logoUrl: z.string().optional(),
});

export const itemSchema = z.object({
  id: z.string(),
  description: z.string().min(1, 'Describe this item'),
  qty: z.number().min(1, 'Min 1'),
  price: z.number().min(0, 'Min 0'),
});

/** One custom payment-term row (arbitrary IDR amount) for deposit + balance. */
export const scheduleTermSchema = z.object({
  id: z.string(),
  label: z.string().min(1, 'Required'),
  amount: z.number().min(0, 'Min 0'),
  dueDate: z.string().optional(),
});

export const scheduleSchema = z
  .object({
    type: z.enum(['one_time', 'recurring', 'installments', 'deposit_balance']),
    // recurring
    repeat: z.enum(['weekly', 'monthly', 'yearly']).optional(),
    until: z.string().optional(),
    // installments
    count: z.number().min(2).max(24).optional(),
    interval: z.enum(['weekly', 'monthly']).optional(),
    // deposit + balance (custom payment terms)
    terms: z.array(scheduleTermSchema).optional(),
  })
  .superRefine((s, ctx) => {
    if (s.type !== 'deposit_balance') return;
    const terms = s.terms ?? [];
    if (terms.length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Add at least one payment term',
        path: ['terms'],
      });
    }
    // The term amounts must sum to the invoice total — validated against the
    // line-item total in InvoiceService (needs the items, which live a level up).
  });

export const invoiceSchema = z.object({
  /** Existing customer to bill; when omitted, the backend reuses-by-name or creates one from `to`. */
  customerId: z.string().optional(),
  from: partySchema,
  to: partySchema,
  meta: z.object({
    // invoiceNo is NOT accepted from the client — it is assigned server-side
    // (BusinessProfile.invoicePrefix + per-user counter) in InvoiceService.
    issued: z.string().min(1, 'Required'),
    dueDate: z.string().min(1, 'Required'),
  }),
  items: z.array(itemSchema).min(1, 'Add at least one item'),
  discountPct: z.number().min(0, 'Min 0').max(100, 'Max 100'),
  schedule: scheduleSchema,
  notes: z.string().optional(),
  message: z.string().optional(),
  cc: z.string().optional(),
});

/** Validated create-invoice payload (mirror of the frontend form values). */
export type CreateInvoiceDto = z.infer<typeof invoiceSchema>;
