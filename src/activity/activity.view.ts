/**
 * Activity read model — the ready-to-render shape the frontend feed expects.
 *
 * KEEP IN SYNC with the frontend `frontend/types/activity.ts` (`ActivityEvent`,
 * `ActivityType`). The API assembles this server-side (dates as ISO strings,
 * invoice number joined in) so the frontend renders the response as-is.
 */

export type ActivityTypeView =
  | 'sent'
  | 'opened'
  | 'clicked'
  | 'paid'
  | 'created'
  | 'reminder';

export interface ActivityView {
  id: string;
  type: ActivityTypeView;
  invoiceNumber: string;
  /** Billed-to customer name — surfaced so the feed can highlight it in `description`. */
  customerName: string;
  description: string;
  /** ISO datetime */
  at: string;
}
