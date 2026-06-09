import { BadRequestException, Injectable } from '@nestjs/common';
import { CryptoService, PrismaService } from '../common';
import {
  MidtransService,
  type MidtransCredentials,
} from '../common/midtrans/midtrans.service';
import type { MidtransAccountDto } from './midtrans-account.schema';
import type { MidtransAccountView } from './midtrans-account.view';

/** Full decrypted credentials for internal use by invoice/payment services. */
export interface DecryptedMidtransCredentials extends MidtransCredentials {
  merchantId: string;
  clientKey: string;
}

/**
 * Owns each user's Midtrans merchant credentials. The server key is stored
 * encrypted at rest (via {@link CryptoService}) and only ever leaves this
 * service decrypted through {@link getDecryptedCreds} (internal, never HTTP).
 */
@Injectable()
export class MidtransAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly midtrans: MidtransService,
  ) {}

  /** Masked status for Settings, or null if the user hasn't connected Midtrans. */
  async get(userId: string): Promise<MidtransAccountView | null> {
    const account = await this.prisma.midtransAccount.findUnique({
      where: { userId },
    });
    if (!account) return null;

    const serverKey = this.crypto.decrypt(account.serverKeyCipher);
    return {
      merchantId: account.merchantId,
      clientKey: account.clientKey,
      environment: account.environment as 'sandbox' | 'production',
      serverKeyConfigured: true,
      serverKeyMasked: `••••${serverKey.slice(-4)}`,
    };
  }

  /**
   * Validate the credentials against Midtrans, then encrypt the server key and
   * store (create or replace) the user's account. Rejects bad keys / wrong
   * environment up front rather than at first payment.
   */
  async upsert(
    userId: string,
    dto: MidtransAccountDto,
  ): Promise<MidtransAccountView> {
    const ok = await this.midtrans.validateCredentials({
      serverKey: dto.serverKey,
      environment: dto.environment,
    });
    if (!ok) {
      throw new BadRequestException(
        'Midtrans rejected these credentials. Check the server key matches the selected environment (Sandbox / Production).',
      );
    }

    const serverKeyCipher = this.crypto.encrypt(dto.serverKey);
    await this.prisma.midtransAccount.upsert({
      where: { userId },
      create: {
        userId,
        merchantId: dto.merchantId,
        clientKey: dto.clientKey,
        serverKeyCipher,
        environment: dto.environment,
      },
      update: {
        merchantId: dto.merchantId,
        clientKey: dto.clientKey,
        serverKeyCipher,
        environment: dto.environment,
      },
    });

    return {
      merchantId: dto.merchantId,
      clientKey: dto.clientKey,
      environment: dto.environment,
      serverKeyConfigured: true,
      serverKeyMasked: `••••${dto.serverKey.slice(-4)}`,
    };
  }

  /**
   * Decrypted credentials for the invoice/payment services. Returns null when
   * the user hasn't connected Midtrans (callers turn this into a clear error).
   * INTERNAL ONLY — never expose over HTTP.
   */
  async getDecryptedCreds(
    userId: string,
  ): Promise<DecryptedMidtransCredentials | null> {
    const account = await this.prisma.midtransAccount.findUnique({
      where: { userId },
    });
    if (!account) return null;
    return {
      merchantId: account.merchantId,
      clientKey: account.clientKey,
      serverKey: this.crypto.decrypt(account.serverKeyCipher),
      environment: account.environment as 'sandbox' | 'production',
    };
  }
}
