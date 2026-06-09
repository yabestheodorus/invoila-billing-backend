/**
 * Maps a persisted Activity row (joined to its invoice for the number) → the
 * frontend {@link ActivityView}. Dates become ISO strings here so the frontend
 * renders the response as-is.
 */
import type { Prisma } from '../generated/prisma/client';
import { snapshotName } from '../common/snapshot';
import type { ActivityTypeView, ActivityView } from './activity.view';

/** An activity row joined to its invoice (number + billed-to snapshot). */
export type ActivityRow = Prisma.ActivityGetPayload<{
  include: {
    invoice: { select: { invoiceNumber: true; billToSnapshot: true } };
  };
}>;

export function toActivityView(row: ActivityRow): ActivityView {
  return {
    id: row.id,
    type: row.type as ActivityTypeView,
    invoiceNumber: row.invoice.invoiceNumber,
    customerName: snapshotName(row.invoice.billToSnapshot),
    description: row.description,
    at: row.createdAt.toISOString(),
  };
}
