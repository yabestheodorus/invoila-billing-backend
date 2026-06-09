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

/** An invoice row with its line items (the minimum the mappers read). */
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: { items: true } }>;

/** A schedule with its child invoices (each with items) — for the detail view. */
type ScheduleRow = Prisma.BillingScheduleGetPayload<{
  include: { invoices: { include: { items: true } } };
}>;

/** The full detail row: invoice + items + its schedule (with siblings). */
type DetailRow = Prisma.InvoiceGetPayload<{
  include: {
    items: true;
    billingSchedule: { include: { invoices: { include: { items: true } } } };
  };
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
  };
}

function toLineItem(item: InvoiceRow['items'][number]): LineItemView {
  return {
    id: item.id,
    description: item.description,
    qty: Number(item.quantity),
    price: Number(item.unitPrice),
  };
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
    description: inv.label ?? inv.items[0]?.description ?? '',
    status: deriveStatus(inv.status, inv.dueDate),
    dueDate: isoDate(inv.dueDate),
    createdAt: inv.createdAt.toISOString(),
    paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
    emailSentAt: inv.emailSentAt ? inv.emailSentAt.toISOString() : null,
    emailReceivedAt: inv.emailReceivedAt
      ? inv.emailReceivedAt.toISOString()
      : null,
    emailReadAt: inv.emailReadAt ? inv.emailReadAt.toISOString() : null,
    emailClickedAt: inv.emailClickedAt ? inv.emailClickedAt.toISOString() : null,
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
  let billingSchedule:
    | (BillingScheduleView & { invoices: InvoiceView[] })
    | null = null;
  let ownSchedule: BillingScheduleView | undefined;

  if (inv.billingSchedule) {
    ownSchedule = toBillingScheduleView(inv.billingSchedule);
    billingSchedule = {
      ...ownSchedule,
      invoices: inv.billingSchedule.invoices.map((s) => toInvoiceView(s)),
    };
  }

  return {
    invoice: toInvoiceView(inv, ownSchedule),
    from: toParty(inv.billFromSnapshot),
    to: toParty(inv.billToSnapshot),
    items: inv.items.map(toLineItem),
    discountPct: Number(inv.discountPct),
    subtotal: Number(inv.subtotalAmount),
    discountAmount: Number(inv.discountAmount),
    total: Number(inv.totalAmount),
    notes: inv.notes ?? '',
    billingSchedule,
  };
}
