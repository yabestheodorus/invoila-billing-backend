/**
 * Invoice read models — the ready-to-render shapes the frontend expects.
 *
 * KEEP IN SYNC with the frontend `frontend/types/invoice.ts` (`Invoice`,
 * `InvoiceDetail`, `BillingSchedule`, `Party`, `LineItem`, `InvoiceSchedule`,
 * `ScheduleTerm`). The API assembles these server-side so the frontend can treat
 * them as already shaped for display (money as JS numbers, dates as ISO strings).
 */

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

export interface PartyView {
  name: string;
  email: string;
  line1: string;
  line2?: string;
  city: string;
  postal?: string;
  country: string;
}

export interface LineItemView {
  id: string;
  description: string;
  qty: number;
  price: number;
}

export interface ScheduleTermView {
  id: string;
  label: string;
  amount: number;
  dueDate?: string;
}

export type InvoiceScheduleView =
  | { type: 'one_time' }
  | { type: 'recurring'; repeat: 'weekly' | 'monthly' | 'yearly'; until?: string }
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

export interface InvoiceDetailView {
  invoice: InvoiceView;
  from: PartyView;
  to: PartyView;
  items: LineItemView[];
  discountPct: number;
  subtotal: number;
  discountAmount: number;
  total: number;
  notes: string;
  billingSchedule: (BillingScheduleView & { invoices: InvoiceView[] }) | null;
}
