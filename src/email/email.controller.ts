import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../common';
import { EmailWebhookService } from './email-webhook.service';

/**
 * Resend email webhook. Public (the caller is Resend, not a signed-in user);
 * authenticity is enforced by the Svix signature checked in the service. Path
 * matches the URL configured in Resend: `/payments/email-notification`. Returns
 * 200 so Resend marks it delivered.
 */
@Controller()
export class EmailController {
  constructor(private readonly emailWebhook: EmailWebhookService) {}

  @Public()
  @Post('payments/email-notification')
  @HttpCode(200)
  async handle(
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    await this.emailWebhook.handleEvent(req.rawBody, headers);
    return { received: true };
  }
}
