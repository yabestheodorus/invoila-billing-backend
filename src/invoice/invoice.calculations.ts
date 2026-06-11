/**
 * Pure invoice domain logic — no database, no NestJS, no `this`. These functions
 * turn a validated {@link CreateInvoiceDto} into the numbers and rows the
 * {@link InvoiceService} persists, so the service stays focused on orchestration
 * and the math here is unit-testable in isolation.
 */
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { CreateInvoiceDto } from './invoice.schema';

/** One generated invoice's portion within a billing schedule. */
export interface Portion {
  seq: number;
  label: string;
  amount: number;
  dueDate: Date;
}

/** Totals in whole IDR; discount is a percentage of the line subtotal. */
export function computeTotals(dto: CreateInvoiceDto): {
  subtotal: number;
  discountAmount: number;
  total: number;
} {
  const subtotal = dto.items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const discountAmount = Math.round((subtotal * dto.discountPct) / 100);
  return { subtotal, discountAmount, total: subtotal - discountAmount };
}

/** Split the invoice total into the child-invoice portions for a schedule. */
export function computePortions(
  schedule: CreateInvoiceDto['schedule'],
  total: number,
  baseDue: Date,
): Portion[] {
  // One-time → a single invoice that bills the whole order.
  if (schedule.type === 'one_time') {
    return [{ seq: 1, label: 'One-time', amount: total, dueDate: baseDue }];
  }

  if (schedule.type === 'recurring') {
    // Open-ended: issue the first occurrence now (future ones need a scheduler).
    return [
      {
        seq: 1,
        label: `Recurring (${schedule.repeat ?? 'monthly'})`,
        amount: total,
        dueDate: baseDue,
      },
    ];
  }

  if (schedule.type === 'installments') {
    const count = schedule.count ?? 2;
    const interval = schedule.interval ?? 'monthly';
    const base = Math.floor(total / count);
    return Array.from({ length: count }, (_, i) => ({
      seq: i + 1,
      label: `Installment ${i + 1} of ${count}`,
      // Put the rounding remainder on the last invoice so the parts sum to total.
      amount: i === count - 1 ? total - base * (count - 1) : base,
      dueDate: addInterval(baseDue, i, interval),
    }));
  }

  // deposit_balance — one invoice per custom-amount term.
  const terms = schedule.terms ?? [];
  const sum = terms.reduce((n, t) => n + t.amount, 0);
  if (sum !== total) {
    throw new BadRequestException(
      `Payment terms must total ${total} (currently ${sum})`,
    );
  }
  return terms.map((t, i) => ({
    seq: i + 1,
    label: t.label || `Term ${i + 1}`,
    amount: t.amount,
    dueDate: t.dueDate ? new Date(t.dueDate) : baseDue,
  }));
}

/** The billing_schedules row for a (non-one-time) schedule. */
export function buildScheduleData(
  dto: CreateInvoiceDto,
  userId: string,
  totals: { subtotal: number; discountAmount: number; total: number },
): Prisma.BillingScheduleCreateInput {
  const { schedule } = dto;
  const base: Prisma.BillingScheduleCreateInput = {
    userId,
    type: schedule.type,
    total: BigInt(totals.total),
    // Original order snapshot — rendered on every child invoice's document.
    subtotalAmount: BigInt(totals.subtotal),
    discountPct: dto.discountPct,
    discountAmount: BigInt(totals.discountAmount),
    itemsSnapshot: dto.items.map((i) => ({
      description: i.description,
      qty: i.qty,
      price: i.price,
    })),
  };

  if (schedule.type === 'recurring') {
    return {
      ...base,
      recurRepeat: schedule.repeat ?? 'monthly',
      recurUntil: schedule.until ? new Date(schedule.until) : null,
    };
  }
  if (schedule.type === 'installments') {
    return {
      ...base,
      installmentCount: schedule.count ?? 2,
      installmentInterval: schedule.interval ?? 'monthly',
    };
  }
  return base; // deposit_balance — portions live on the child invoices
}

/** Advance `date` by `n` intervals (used to space installment due dates). */
function addInterval(
  date: Date,
  n: number,
  interval: 'weekly' | 'monthly',
): Date {
  const d = new Date(date);
  if (interval === 'weekly') d.setDate(d.getDate() + 7 * n);
  else d.setMonth(d.getMonth() + n);
  return d;
}
