import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, RateLimit, ZodValidationPipe } from '../common';
import { MidtransAccountService } from './midtrans-account.service';
import {
  midtransAccountSchema,
  type MidtransAccountDto,
} from './midtrans-account.schema';

/**
 * Manage the signed-in user's Midtrans merchant credentials (protected by the
 * global SupabaseAuthGuard). Reads return a MASKED view — the decrypted server
 * key never leaves the server.
 */
@RateLimit()
@Controller('/midtrans-account')
export class MidtransAccountController {
  constructor(private readonly midtransAccount: MidtransAccountService) {}

  @Get()
  get(@CurrentUser('id') userId: string) {
    return this.midtransAccount.get(userId);
  }

  @Post()
  upsert(
    @CurrentUser('id') userId: string,
    @Body(new ZodValidationPipe(midtransAccountSchema)) dto: MidtransAccountDto,
  ) {
    return this.midtransAccount.upsert(userId, dto);
  }
}
