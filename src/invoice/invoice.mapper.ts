/**
 * Maps persisted Prisma rows → the frontend invoice read models
 * ({@link InvoiceView} / {@link InvoiceDetailView}). All money is converted to
 * JS numbers and all dates to ISO strings here, so the frontend renders the
 * response as-is.
 */
import type { Prisma } from '../generated/prisma/client';
import type {
  BillingScheduleView,
  InvoiceDetailView,
  InvoiceScheduleView,
  InvoiceStatusView,
  InvoiceView,
  LineItemView,
  PartyView,
} from './invoice.view';

/** A plain invoice row (the scalar fields the mappers read). */
type InvoiceRow = Prisma.InvoiceGetPayload<object>;

/** A schedule with its child invoices — for the detail view. */
type ScheduleRow = Prisma.BillingScheduleGetPayload<{
  include: { invoices: true };
}>;

/**
 * The Prisma `include` for a full invoice detail: its schedule (items live there
 * as JSON) with the sibling invoices. Single source of truth — reused by
 * `findOne`, `findForPayment`, and the payment sync, so the three can't drift.
 */
export const invoiceDetailInclude = {
  billingSchedule: {
    include: { invoices: { orderBy: { seq: 'asc' } } },
  },
} satisfies Prisma.InvoiceInclude;

/** The full detail row: invoice + items + its schedule (with siblings). */
type DetailRow = Prisma.InvoiceGetPayload<{
  include: typeof invoiceDetailInclude;
}>;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toParty(json: Prisma.JsonValue | null): PartyView {
  const p = (json ?? {}) as Partial<PartyView>;
  return {
    name: p.name ?? '',
    email: p.email ?? '',
    line1: p.line1 ?? '',
    line2: p.line2 || undefined,
    city: p.city ?? '',
    postal: p.postal || undefined,
    country: p.country ?? '',
    logoUrl: p.logoUrl || undefined,
  };
}

/** Parse a schedule's `itemsSnapshot` JSON into line-item views. */
export function snapshotItems(
  json: Prisma.JsonValue | null | undefined,
): LineItemView[] {
  if (!Array.isArray(json)) return [];
  return json.map((raw, i) => {
    const it = (raw ?? {}) as {
      description?: string;
      qty?: number;
      price?: number;
    };
    return {
      id: `snap-${i}`,
      description: it.description ?? '',
      qty: Number(it.qty ?? 0),
      price: Number(it.price ?? 0),
    };
  });
}

/** "overdue" is derived (unpaid + past due), never stored. */
function deriveStatus(status: string, dueDate: Date): InvoiceStatusView {
  if (status === 'paid') return 'paid';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return dueDate < today ? 'overdue' : 'pending';
}

export function toInvoiceView(
  inv: InvoiceRow,
  billingSchedule?: BillingScheduleView,
): InvoiceView {
  const to = toParty(inv.billToSnapshot);
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    payToken: inv.payToken,
    customerName: to.name,
    customerEmail: to.email,
    amount: Number(inv.totalAmount),
    // Siblings/scheduled invoices carry a label; one-time invoices have none and
    // don't surface a description in the UI (the table doesn't show it).
    description: inv.label ?? '',
    status: deriveStatus(inv.status, inv.dueDate),
    dueDate: isoDate(inv.dueDate),
    createdAt: inv.createdAt.toISOString(),
    paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
    emailSentAt: inv.emailSentAt ? inv.emailSentAt.toISOString() : null,
    emailReceivedAt: inv.emailReceivedAt
      ? inv.emailReceivedAt.toISOString()
      : null,
    emailReadAt: inv.emailReadAt ? inv.emailReadAt.toISOString() : null,
    emailClickedAt: inv.emailClickedAt
      ? inv.emailClickedAt.toISOString()
      : null,
    ...(billingSchedule ? { billingSchedule } : {}),
  };
}

/**
 * Rebuild the normalized schedule view. `deposit_balance` terms aren't stored
 * on the schedule row — each child invoice *is* a term, so they're rebuilt from
 * the siblings.
 */
function toInvoiceSchedule(
  row: ScheduleRow,
  siblings: InvoiceRow[],
): InvoiceScheduleView {
  switch (row.type) {
    case 'recurring':
      return {
        type: 'recurring',
        repeat: (row.recurRepeat ?? 'monthly') as
          | 'weekly'
          | 'monthly'
          | 'yearly',
        ...(row.recurUntil ? { until: isoDate(row.recurUntil) } : {}),
      };
    case 'installments':
      return {
        type: 'installments',
        count: row.installmentCount ?? siblings.length,
        interval: (row.installmentInterval ?? 'monthly') as
          | 'weekly'
          | 'monthly',
      };
    case 'deposit_balance':
      return {
        type: 'deposit_balance',
        terms: siblings.map((s) => ({
          id: s.id,
          label: s.label ?? '',
          amount: Number(s.totalAmount),
          ...(s.dueDate ? { dueDate: isoDate(s.dueDate) } : {}),
        })),
      };
    default:
      return { type: 'one_time' };
  }
}

function toBillingScheduleView(row: ScheduleRow): BillingScheduleView {
  return {
    id: row.id,
    schedule: toInvoiceSchedule(row, row.invoices),
    total: Number(row.total),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toInvoiceDetail(inv: DetailRow): InvoiceDetailView {
  // Every invoice has a schedule: the order's items + totals live there, and
  // this invoice bills a slice of it (the full total for one-time). A `one_time`
  // schedule is an implementation detail (single invoice = the whole order), so
  // it's NOT surfaced as a payment plan — `amountDue` and `billingSchedule` stay
  // null, exactly as a standalone invoice looked before this refactor.
  const sched = inv.billingSchedule;
  const ownSchedule = toBillingScheduleView(sched);
  const scheduled = sched.type !== 'one_time';

  return {
    invoice: toInvoiceView(inv, scheduled ? ownSchedule : undefined),
    from: toParty(inv.billFromSnapshot),
    to: toParty(inv.billToSnapshot),
    items: snapshotItems(sched.itemsSnapshot),
    discountPct: Number(sched.discountPct),
    subtotal: Number(sched.subtotalAmount),
    discountAmount: Number(sched.discountAmount),
    total: Number(sched.total),
    amountDue: scheduled
      ? {
          label: inv.label ?? '',
          amount: Number(inv.totalAmount),
          dueDate: isoDate(inv.dueDate),
        }
      : null,
    notes: inv.notes ?? '',
    billingSchedule: scheduled
      ? {
          ...ownSchedule,
          invoices: sched.invoices.map((s) => toInvoiceView(s)),
        }
      : null,
  };
}
