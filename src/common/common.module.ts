import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SupabaseService } from './supabase/supabase.service';
import { PrismaService } from './prisma/prisma.service';
import { SupabaseAuthGuard } from './guards/supabase-auth.guard';
import { MidtransService } from './midtrans/midtrans.service';
import { CryptoService } from './crypto/crypto.service';
import { ResendService } from './resend/resend.service';

/**
 * Shared, app-wide building blocks. Global so its exports (the Supabase client
 * and auth guard) are injectable everywhere without re-importing. Registers
 * {@link SupabaseAuthGuard} as the default guard for every route — opt out per
 * route/controller with `@Public()`.
 */
@Global()
@Module({
  providers: [
    MidtransService,
    CryptoService,
    ResendService,
    SupabaseService,
    PrismaService,
    SupabaseAuthGuard,
    { provide: APP_GUARD, useClass: SupabaseAuthGuard },
  ],
  exports: [
    MidtransService,
    CryptoService,
    ResendService,
    SupabaseService,
    PrismaService,
    SupabaseAuthGuard,
  ],
})
export class CommonModule {}
