/**
 * Customer validation — mirrors the billed-party shape (`partySchema` in the
 * frontend create form), so a customer can be created straight from an invoice's
 * "Bill to" party.
 */
import { z } from 'zod';

export const createCustomerSchema = z.object({
  name: z.string().min(1, 'Required'),
  email: z.email('Enter a valid email'),
  line1: z.string().min(1, 'Required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'Required'),
  postal: z.string().min(1, 'Required').optional(),
  country: z.string().min(1, 'Required'),
});

export type CreateCustomerDto = z.infer<typeof createCustomerSchema>;
