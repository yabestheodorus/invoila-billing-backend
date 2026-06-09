import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

/**
 * Reversible ("2-way") symmetric encryption for secrets stored at rest — used to
 * encrypt each user's Midtrans server key in the `midtrans_accounts` table.
 *
 * AES-256-GCM (authenticated encryption): tampering with the ciphertext fails
 * decryption loudly via the auth tag. The 32-byte master key comes from the
 * `ENCRYPTION_KEY` env var (base64). Stored format is three base64 parts joined
 * by ":" → "iv:authTag:ciphertext".
 *
 * ⚠️ Losing `ENCRYPTION_KEY` makes every stored server key unrecoverable; treat
 * it like a KMS secret. Rotating it requires re-encrypting existing rows.
 */
@Injectable()
export class CryptoService {
  private readonly key: Buffer;
  private static readonly IV_BYTES = 12; // 96-bit nonce, recommended for GCM

  constructor(config: ConfigService) {
    const raw = config.get<string>('ENCRYPTION_KEY');
    if (!raw) {
      throw new Error('Missing ENCRYPTION_KEY — set it in backend/.env');
    }
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) {
      throw new Error(
        'ENCRYPTION_KEY must be 32 bytes, base64-encoded (e.g. `openssl rand -base64 32`)',
      );
    }
    this.key = key;
  }

  /** Encrypt plaintext → "base64(iv):base64(authTag):base64(ciphertext)". */
  encrypt(plain: string): string {
    const iv = randomBytes(CryptoService.IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plain, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    return [
      iv.toString('base64'),
      authTag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  /** Decrypt a value produced by {@link encrypt}; throws if it was tampered. */
  decrypt(stored: string): string {
    const [ivB64, tagB64, dataB64] = stored.split(':');
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error('Malformed ciphertext');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }
}
