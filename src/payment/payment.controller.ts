import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser, Public } from '../common';
import { PaymentService } from './payment.service';
import type { MidtransNotification } from './midtrans-notification';

/**
 * Midtrans payment webhooks. Public (no Supabase auth — the caller is Midtrans,
 * not a signed-in user); authenticity is enforced by the SHA-512 signature
 * checked in {@link PaymentService}. Returns 200 so Midtrans marks it delivered.
 */
@Controller('/payments')
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  @Public()
  @Post('/notification')
  @HttpCode(200)
  async notification(@Body() body: MidtransNotification) {
    await this.payments.handleNotification(body);
    return { received: true };
  }

  /**
   * Public: reconcile the invoice behind `token` by re-querying Midtrans for its
   * transaction status, then return the (possibly updated) invoice. Lets the pay
   * /finish pages reflect a completed payment even if the async webhook hasn't
   * arrived (e.g. it can't reach a local dev server). Keyed on the opaque
   * `payToken`, never the internal id.
   */
  @Public()
  @Post('/sync/:token')
  sync(@Param('token') token: string) {
    return this.payments.syncByPayToken(token);
  }

  /** The signed-in user's payments, newest first (for the payments table). */
  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.payments.findAll(userId);
  }

  /** Full Midtrans detail for one of the user's payments. */
  @Get('/:id')
  findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.payments.findOne(userId, id);
  }
}
