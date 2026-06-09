/**
 * Dashboard read models — everything the dashboard page renders, assembled by a
 * single endpoint so the page makes one request.
 *
 * KEEP IN SYNC with the frontend `frontend/types/dashboard.ts`
 * (`DashboardSummary`, `Dashboard`). Money is a JS number (whole IDR), computed
 * server-side.
 */
import type { ActivityView } from '../activity/activity.view';
import type { InvoiceView } from '../invoice/invoice.view';

export interface DashboardSummaryView {
  /** Sum of settled payments (money actually collected). */
  totalCollected: number;
  /** Number of settled payments. */
  paymentsReceived: number;
  /** Sum of all unpaid invoices (pending + overdue). */
  pendingAmount: number;
  /** Count of unpaid invoices that aren't past due. */
  pendingCount: number;
  /** Sum of unpaid invoices past their due date. */
  overdueAmount: number;
  /** Count of unpaid invoices past their due date. */
  overdueCount: number;
  /** Total invoices the user has issued. */
  invoicesTotal: number;
}

/** The full dashboard payload: metrics + the two recent feeds. */
export interface DashboardView {
  summary: DashboardSummaryView;
  recentInvoices: InvoiceView[];
  recentActivity: ActivityView[];
}
