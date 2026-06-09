import { createHmac, timingSafeEqual } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  renderInvoiceEmail,
  type InvoiceEmailData,
} from './invoice-email.template';

/** The bare email address from a "Name <email>" or plain "email" string. */
function addressOf(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return (m ? m[1] : from).trim();
}

/** Build a `from` header "Display Name <address>", quoting the display name. */
function withDisplayName(name: string, address: string): string {
  const safe = name.replace(/["\\]/g, '').trim();
  return safe ? `"${safe}" <${address}>` : address;
}

/** First value for a header that may arrive as a string or string[]. */
function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const v = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

/** Params for the low-level send — reusable for any email event. */
export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  /** Sender; defaults to the configured `MAIL_FROM`. */
  from?: string;
  cc?: string | string[];
  replyTo?: string;
}

@Injectable()
export class ResendService {
  private readonly logger = new Logger(ResendService.name);
  private readonly resend: Resend;
  private readonly defaultFrom: string;
  /** The verified sending address only (no display name) — for dynamic senders. */
  private readonly fromAddress: string;
  private readonly webhookSecret?: string;

  constructor(config: ConfigService) {
    this.resend = new Resend(config.get<string>('RESEND_API_KEY'));
    // Must be a verified domain in production; `onboarding@resend.dev` only
    // works for test sends to your own account.
    this.defaultFrom =
      config.get<string>('MAIL_FROM') ?? 'Invoila <onboarding@resend.dev>';
    this.fromAddress = addressOf(this.defaultFrom);
    this.webhookSecret = config.get<string>('RESEND_WEBHOOK_SECRET');
  }

  /**
   * The single reusable primitive behind every email event (invoice sent,
   * payment received, outstanding-invoice reminder, …). It's event-agnostic:
   * templates produce the `{ subject, html }`; this just delivers it. Awaits the
   * send and throws on failure so callers can react.
   */
  async sendEmail(params: SendEmailParams) {
    const { data, error } = await this.resend.emails.send({
      from: params.from ?? this.defaultFrom,
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(params.cc ? { cc: params.cc } : {}),
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    });

    if (error) {
      this.logger.error(`Email send failed: ${error.message}`);
      throw new Error(error.message);
    }
    return data;
  }

  /**
   * Send the "here's your invoice" email to the customer, rendered from the
   * invoice template. This is the per-event wrapper pattern: add one method per
   * event (e.g. `sendPaymentReceivedEmail`, `sendInvoiceReminderEmail`), each
   * pairing its own template with the same {@link sendEmail} transport.
   */
  sendInvoiceEmail(
    to: string,
    invoice: InvoiceEmailData,
    opts?: { cc?: string | string[]; replyTo?: string; fromName?: string },
  ) {
    const { subject, html } = renderInvoiceEmail(invoice);
    // Show the business name as the sender (e.g. "Studio Kreatif <halo@…>")
    // instead of the bare address's local part; falls back to MAIL_FROM.
    const from = opts?.fromName
      ? withDisplayName(opts.fromName, this.fromAddress)
      : undefined;
    return this.sendEmail({
      to,
      subject,
      html,
      from,
      cc: opts?.cc,
      replyTo: opts?.replyTo,
    });
  }

  /**
   * Verify a Resend webhook (signed with Svix). The signature is an HMAC-SHA256
   * over `${id}.${timestamp}.${rawBody}` keyed by the base64 part of the
   * `whsec_…` secret, base64-encoded. The `svix-signature` header may carry
   * several space-separated `v1,<sig>` entries; any match is valid. Needs the
   * RAW request bytes (see `rawBody: true` in main.ts).
   */
  verifyWebhookSignature(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    const secret = this.webhookSecret;
    if (!secret) return false;

    const id =
      headerValue(headers, 'svix-id') ?? headerValue(headers, 'webhook-id');
    const timestamp =
      headerValue(headers, 'svix-timestamp') ??
      headerValue(headers, 'webhook-timestamp');
    const sigHeader =
      headerValue(headers, 'svix-signature') ??
      headerValue(headers, 'webhook-signature');
    if (!id || !timestamp || !sigHeader) return false;

    const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const signedContent = `${id}.${timestamp}.${rawBody.toString('utf8')}`;
    const expected = createHmac('sha256', key)
      .update(signedContent)
      .digest('base64');
    const expectedBuf = Buffer.from(expected);

    // Each entry is "v1,<base64sig>"; compare against the signature part.
    return sigHeader.split(' ').some((entry) => {
      const sig = entry.includes(',') ? entry.split(',')[1] : entry;
      const sigBuf = Buffer.from(sig);
      return (
        sigBuf.length === expectedBuf.length &&
        timingSafeEqual(sigBuf, expectedBuf)
      );
    });
  }
}
