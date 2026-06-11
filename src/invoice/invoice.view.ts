/**
 * Invoice read models — the ready-to-render shapes the frontend expects.
 *
 * KEEP IN SYNC with the frontend `frontend/types/invoice.ts` (`Invoice`,
 * `InvoiceDetail`, `BillingSchedule`, `Party`, `LineItem`, `InvoiceSchedule`,
 * `ScheduleTerm`). The API assembles these server-side so the frontend can treat
 * them as already shaped for display (money as JS numbers, dates as ISO strings).
 *
 * Value shapes (`PartyView`, `LineItemView`, `ScheduleTermView`) are inferred
 * from their single source of truth — the input zod in `invoice.schema.ts` —
 * since the persisted/serialized shape is identical to what's validated in.
 */
import { z } from 'zod';
import { itemSchema, partySchema, scheduleTermSchema } from './invoice.schema';

export type InvoiceStatusView = 'pending' | 'paid' | 'overdue';

/** Status filter for the invoices list (`all` = no filter). */
export type InvoiceListFilter = 'all' | InvoiceStatusView;

/** Aggregates for the invoices-page summary cards (across ALL invoices). */
export interface InvoiceSummaryView {
  /** Sum of unpaid invoices (pending + overdue). */
  outstandingAmount: number;
  unpaidCount: number;
  paidAmount: number;
  paidCount: number;
  overdueAmount: number;
  overdueCount: number;
}

export type PartyView = z.infer<typeof partySchema>;

export type LineItemView = z.infer<typeof itemSchema>;

export type ScheduleTermView = z.infer<typeof scheduleTermSchema>;

export type InvoiceScheduleView =
  | { type: 'one_time' }
  | {
      type: 'recurring';
      repeat: 'weekly' | 'monthly' | 'yearly';
      until?: string;
    }
  | { type: 'installments'; count: number; interval: 'weekly' | 'monthly' }
  | { type: 'deposit_balance'; terms: ScheduleTermView[] };

export interface BillingScheduleView {
  id: string;
  schedule: InvoiceScheduleView;
  total: number;
  createdAt: string;
}

export interface InvoiceView {
  id: string;
  invoiceNumber: string;
  /** Opaque public handle for the pay page (`/pay/<payToken>`). */
  payToken: string;
  customerName: string;
  customerEmail: string;
  amount: number;
  description: string;
  status: InvoiceStatusView;
  /** yyyy-mm-dd */
  dueDate: string;
  /** ISO datetime */
  createdAt: string;
  /** ISO datetime, or null when unpaid */
  paidAt: string | null;
  // Email engagement (from the Resend webhook). ISO datetime, or null if not yet.
  emailSentAt: string | null;
  emailReceivedAt: string | null;
  emailReadAt: string | null;
  emailClickedAt: string | null;
  billingSchedule?: BillingScheduleView;
}

/** The slice this invoice bills within its schedule (null for one-time). */
export interface AmountDueView {
  /** e.g. "Installment 2 of 3", a term label, or "Recurring (monthly)". */
  label: string;
  amount: number;
  /** yyyy-mm-dd */
  dueDate: string;
}

export interface InvoiceDetailView {
  invoice: InvoiceView;
  from: PartyView;
  to: PartyView;
  // For a scheduled invoice these describe the WHOLE order (from the schedule's
  // snapshot); `amountDue` then carries this invoice's portion. For a one-time
  // invoice they're the invoice's own items/totals and `amountDue` is null.
  items: LineItemView[];
  discountPct: number;
  subtotal: number;
  discountAmount: number;
  total: number;
  amountDue: AmountDueView | null;
  notes: string;
  billingSchedule: (BillingScheduleView & { invoices: InvoiceView[] }) | null;
}
