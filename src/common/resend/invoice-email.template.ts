/**
 * Invoice email (HTML) — mirrors the in-app email preview
 * (frontend EmailPreview.tsx) in the warm Invoila palette.
 *
 * Built for real email clients: table-based layout, fully inline styles, a
 * bulletproof CTA button, and a hidden preheader. All dynamic text is escaped
 * (names/notes/messages are user-supplied), so it's safe against HTML injection.
 */

export interface InvoiceEmailParty {
  name: string;
  email?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  postal?: string | null;
  country?: string | null;
}

export interface InvoiceEmailItem {
  description: string;
  /** Line total in whole IDR (qty × price). */
  amount: number;
}

export interface InvoiceEmailData {
  invoiceNumber: string;
  from: InvoiceEmailParty;
  to: InvoiceEmailParty;
  items: InvoiceEmailItem[];
  discountPct?: number;
  discountAmount?: number;
  total: number;
  /** Already-formatted due date, e.g. "20 Jun 2026". */
  dueDate?: string;
  /** Personal note shown in the "{sender} says" bubble. */
  message?: string;
  /** Footer notes (payment terms, etc.). */
  notes?: string;
  /** Public pay-page URL the "Pay invoice" button links to. */
  payUrl: string;
}

/* ── Palette (Invoila warm theme) ─────────────────────── */
const C = {
  page: '#f7f4f0',
  surface: '#ffffff',
  surfaceMuted: '#faf7f3',
  foreground: '#292524',
  muted: '#78716c',
  border: '#e8e2db',
  primary: '#d97757',
  accentBg: '#f8ece6',
  accentFg: '#b45c43',
};

const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** Escape user-supplied text before it enters the HTML. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Whole-rupiah currency, e.g. "Rp 5.625.000". */
function idr(n: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(n);
}

/** One-line address summary from a party's structured fields. */
function addressLine(p: InvoiceEmailParty): string {
  return [p.line1, p.line2, p.city, p.postal, p.country]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .map(esc)
    .join(', ');
}

function partyBlock(label: string, p: InvoiceEmailParty): string {
  const addr = addressLine(p);
  return `
    <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:${C.muted};">${esc(label)}</p>
    <p style="margin:0;font-size:14px;font-weight:600;color:${C.foreground};">${esc(p.name) || '—'}</p>
    ${p.email ? `<p style="margin:2px 0 0;font-size:13px;color:${C.muted};">${esc(p.email)}</p>` : ''}
    ${addr ? `<p style="margin:2px 0 0;font-size:13px;line-height:1.5;color:${C.muted};">${addr}</p>` : ''}
  `;
}

function itemRow(it: InvoiceEmailItem): string {
  return `
    <tr>
      <td style="padding:6px 0;font-size:14px;color:${C.foreground};">${esc(it.description) || '—'}</td>
      <td align="right" style="padding:6px 0;font-size:14px;color:${C.foreground};white-space:nowrap;">${idr(it.amount)}</td>
    </tr>`;
}

/** Subject + HTML body — what every email template returns for the transport. */
export interface RenderedEmail {
  subject: string;
  html: string;
}

/** Render the invoice email (subject + HTML), mirroring the in-app preview. */
export function renderInvoiceEmail(data: InvoiceEmailData): RenderedEmail {
  const sender = data.from.name.trim() || 'Invoila';
  const initial = esc(sender.charAt(0).toUpperCase());
  const message = (data.message ?? '').trim();
  const notesHtml = (data.notes ?? '').trim()
    ? esc(data.notes!.trim()).replace(/\n/g, '<br>')
    : '';
  const subject = `Invoice ${data.invoiceNumber} from ${sender}`;
  const preheader = `${idr(data.total)} due${data.dueDate ? ` ${esc(data.dueDate)}` : ''} — pay securely online in a few taps.`;

  const html = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>Invoice ${esc(data.invoiceNumber)}</title>
</head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};-webkit-font-smoothing:antialiased;">
  <!-- preheader (hidden) -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};font-size:1px;line-height:1px;">${preheader}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;">

          <!-- sender row -->
          <tr>
            <td style="padding:0 8px 16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <table role="presentation" cellpadding="0" cellspacing="0"><tr>
                      <td style="width:32px;height:32px;background:${C.accentBg};border-radius:50%;text-align:center;font-size:13px;font-weight:700;color:${C.accentFg};line-height:32px;">${initial}</td>
                      <td style="padding-left:8px;font-size:14px;font-weight:600;color:${C.foreground};">${esc(sender)}</td>
                    </tr></table>
                  </td>
                  <td align="right" style="font-size:12px;color:${C.muted};">Invoicing with Invoila</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- amount / due -->
          <tr>
            <td align="center" style="padding:24px 8px 8px;">
              <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:${C.muted};">Invoice #${esc(data.invoiceNumber)}</p>
              <p style="margin:8px 0 0;font-size:44px;font-weight:700;letter-spacing:-.02em;color:${C.foreground};">${idr(data.total)}</p>
              ${data.dueDate ? `<p style="margin:6px 0 0;font-size:18px;font-weight:500;color:${C.muted};">due ${esc(data.dueDate)}</p>` : ''}
            </td>
          </tr>

          ${
            message
              ? `<!-- message bubble -->
          <tr>
            <td style="padding:24px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};border:1px solid ${C.border};border-radius:16px;">
                <tr><td style="padding:20px 24px;text-align:center;">
                  <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:${C.muted};">${esc(sender)} says</p>
                  <p style="margin:12px 0 0;font-size:16px;line-height:1.6;color:${C.foreground};">${esc(message).replace(/\n/g, '<br>')}</p>
                </td></tr>
              </table>
            </td>
          </tr>`
              : ''
          }

          <!-- invoice card -->
          <tr>
            <td style="padding:8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};border:1px solid ${C.border};border-radius:16px;">
                <tr><td style="padding:32px;">

                  <!-- from / to -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td width="50%" valign="top" style="padding-right:12px;">${partyBlock('From', data.from)}</td>
                      <td width="50%" valign="top" style="padding-left:12px;">${partyBlock('To', data.to)}</td>
                    </tr>
                  </table>

                  <!-- details -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;border-top:1px solid ${C.border};">
                    <tr><td style="padding-top:20px;">
                      <p style="margin:0 0 12px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:${C.muted};">Invoice details</p>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                        ${data.items.map(itemRow).join('')}
                        ${
                          data.discountAmount && data.discountAmount > 0
                            ? `<tr>
                          <td style="padding:6px 0;font-size:14px;color:${C.muted};">Discount${data.discountPct ? ` (${esc(data.discountPct)}%)` : ''}</td>
                          <td align="right" style="padding:6px 0;font-size:14px;color:${C.muted};white-space:nowrap;">-${idr(data.discountAmount)}</td>
                        </tr>`
                            : ''
                        }
                        <tr>
                          <td style="padding:12px 0 0;border-top:1px solid ${C.border};font-size:15px;font-weight:700;color:${C.foreground};">Total due</td>
                          <td align="right" style="padding:12px 0 0;border-top:1px solid ${C.border};font-size:15px;font-weight:700;color:${C.foreground};white-space:nowrap;">${idr(data.total)}</td>
                        </tr>
                      </table>
                      ${
                        notesHtml
                          ? `<p style="margin:20px 0 0;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:${C.muted};">Notes</p>
                      <p style="margin:6px 0 0;font-size:12px;line-height:1.6;color:${C.muted};">${notesHtml}</p>`
                          : ''
                      }
                    </td></tr>
                  </table>

                  <!-- CTA (bulletproof button) -->
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;">
                    <tr><td align="center" bgcolor="${C.primary}" style="border-radius:10px;">
                      <a href="${esc(data.payUrl)}" target="_blank"
                         style="display:block;padding:14px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">
                        Pay invoice
                      </a>
                    </td></tr>
                  </table>

                </td></tr>
              </table>
            </td>
          </tr>

          <!-- footer -->
          <tr>
            <td align="center" style="padding:24px 8px;">
              <p style="margin:0;font-size:12px;color:${C.muted};">Secured by Midtrans · Powered by Invoila</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html };
}
