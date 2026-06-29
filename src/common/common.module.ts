import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SupabaseService } from './supabase/supabase.service';
import { PrismaService } from './prisma/prisma.service';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';
import { MidtransService } from './midtrans/midtrans.service';
import { CryptoService } from './crypto/crypto.service';
import { ResendService } from './resend/resend.service';
import { RedisService } from './redis/redis.service';
import { RateLimitGuard } from './rate-limit/rate-limit.guard';
import { EmailRateLimitGuard } from './rate-limit/email-rate-limit.guard';

/**
 * Shared, app-wide building blocks. Global so its exports (the Supabase client
 * and auth guard) are injectable everywhere without re-importing. Registers
 * {@link SupabaseAuthGuard} as the default guard for every route — opt out per
 * route/controller with `@Public()`.
 *
 * The rate-limit guards ({@link RateLimitGuard}, {@link EmailRateLimitGuard}) are
 * NOT global — they activate only on controllers/routes decorated with
 * `@RateLimit()` / `@EmailRateLimit()`. They're provided here so DI can resolve
 * their {@link RedisService} dependency wherever those decorators are used.
 */
@Global()
@Module({
  providers: [
    MidtransService,
    CryptoService,
    ResendService,
    SupabaseService,
    PrismaService,
    RedisService,
    SupabaseAuthGuard,
    RateLimitGuard,
    EmailRateLimitGuard,
    { provide: APP_GUARD, useClass: SupabaseAuthGuard },
  ],
  exports: [
    MidtransService,
    CryptoService,
    ResendService,
    SupabaseService,
    PrismaService,
    RedisService,
    SupabaseAuthGuard,
    RateLimitGuard,
    EmailRateLimitGuard,
  ],
})
export class CommonModule {}
