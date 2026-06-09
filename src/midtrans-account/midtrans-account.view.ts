/**
 * What the Settings UI sees. The server key is NEVER returned in plaintext — the
 * client only learns that one is configured plus a masked hint (last 4 chars).
 */
export interface MidtransAccountView {
  merchantId: string;
  clientKey: string;
  environment: 'sandbox' | 'production';
  serverKeyConfigured: boolean;
  /** e.g. "••••a1b2" — enough to recognise which key is stored, not to use it. */
  serverKeyMasked: string;
}
