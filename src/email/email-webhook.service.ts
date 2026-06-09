import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PrismaService, snapshotName } from '../common';
import { ResendService } from '../common/resend/resend.service';
import { ActivityService } from '../activity/activity.service';

/** The slice of a Resend webhook payload we need. */
interface ResendWebhookEvent {
  type: string;
  data?: { email_id?: string };
}

/**
 * Handles Resend email webhooks (`POST /payments/email-notification`). Verifies
 * the Svix signature, maps the event back to the invoice via the stored Resend
 * message id, and records engagement: delivered/received → `emailReceived`,
 * opened/read → `emailRead` (+ a one-time "opened" activity).
 */
@Injectable()
export class EmailWebhookService {
  private readonly logger = new Logger(EmailWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly resend: ResendService,
    private readonly activity: ActivityService,
  ) {}

  async handleEvent(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<void> {
    if (!rawBody || !this.resend.verifyWebhookSignature(rawBody, headers)) {
      throw new UnauthorizedException('Invalid Resend webhook signature');
    }

    const event = JSON.parse(rawBody.toString('utf8')) as ResendWebhookEvent;
    const emailId = event.data?.email_id;
    if (!emailId) {
      this.logger.warn(`Resend event "${event.type}" had no email_id`);
      return;
    }

    // Correlate to the invoice via the message id we stored when sending.
    const log = await this.prisma.emailLog.findFirst({
      where: { providerMessageId: emailId },
      orderBy: { createdAt: 'desc' },
      include: { invoice: true },
    });
    if (!log) {
      this.logger.warn(
        `Ignoring Resend "${event.type}" for unknown email ${emailId}`,
      );
      return;
    }

    const invoice = log.invoice;
    const now = new Date();

    switch (event.type) {
      // Delivered to / received in the customer's inbox. (`email.delivered` is
      // the outbound event; `email.received` is honoured too per the webhook
      // config.) No activity for this one.
      case 'email.received':
      case 'email.delivered': {
        if (!invoice.emailReceived) {
          await this.prisma.invoice.update({
            where: { id: invoice.id },
            data: { emailReceived: true, emailReceivedAt: now },
          });
        }
        break;
      }

      // Opened/read by the customer — logs an activity (first open only).
      case 'email.opened': {
        if (!invoice.emailRead) {
          await this.prisma.invoice.update({
            where: { id: invoice.id },
            data: { emailRead: true, emailReadAt: now },
          });
          const customer = snapshotName(invoice.billToSnapshot) || 'customer';
          await this.activity.create(invoice.userId, {
            invoiceId: invoice.id,
            type: 'opened',
            description: `Invoice ${invoice.invoiceNumber} opened by ${customer}`,
          });
        }
        break;
      }

      // Clicked a link (the pay button) — high-intent, logs an activity too.
      case 'email.clicked': {
        if (!invoice.emailClicked) {
          await this.prisma.invoice.update({
            where: { id: invoice.id },
            data: { emailClicked: true, emailClickedAt: now },
          });
          const customer = snapshotName(invoice.billToSnapshot) || 'Customer';
          await this.activity.create(invoice.userId, {
            invoiceId: invoice.id,
            type: 'clicked',
            description: `${customer} clicked the payment link for invoice ${invoice.invoiceNumber}`,
          });
        }
        break;
      }

      default:
        this.logger.log(`Ignoring unhandled Resend event "${event.type}"`);
    }
  }
}
