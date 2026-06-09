/**
 * Business profile validation — the invoice "From" party. Mirrors the create
 * form's `partySchema` (so a saved profile is always a valid invoice sender),
 * plus an optional logo. One profile per user.
 */
import { z } from 'zod';

export const businessProfileSchema = z.object({
  name: z.string().min(1, 'Required'),
  email: z.email('Enter a valid email'),
  line1: z.string().min(1, 'Required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'Required'),
  postal: z.string().optional(),
  country: z.string().min(1, 'Required'),
  logoUrl: z.string().optional(),
  /** Invoice-number prefix, e.g. "INV". The numeric counter is server-managed. */
  invoicePrefix: z
    .string()
    .trim()
    .min(1, 'Required')
    .max(20, 'Max 20 characters')
    .regex(/^[A-Za-z0-9/-]+$/, 'Letters, numbers, “-” and “/” only')
    .optional(),
});

export type BusinessProfileDto = z.infer<typeof businessProfileSchema>;
