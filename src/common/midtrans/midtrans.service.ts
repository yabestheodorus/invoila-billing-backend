/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-return */
/* eslint-disable @typescript-eslint/no-unsafe-call */
import { createHash, timingSafeEqual } from 'crypto';
import { HttpException, Injectable } from '@nestjs/common';
import { Customer } from '../../generated/prisma/client';
import midtransClient from 'midtrans-client';

/**
 * A single user's Midtrans merchant credentials. Each user collects payments
 * into their OWN account, so every call is parameterized by these — nothing is
 * read from the environment. `environment` is the user's explicit choice (it
 * cannot be inferred from the key) and selects sandbox vs production endpoints.
 */
export interface MidtransCredentials {
  serverKey: string;
  environment: 'sandbox' | 'production';
}

/**
 * Stateless wrapper around the Midtrans SDK. Holds no credentials of its own —
 * the caller passes the relevant user's credentials on every call.
 */
@Injectable()
export class MidtransService {
  /** Create a Snap payment link billed to `customer`, on the user's merchant. */
  async createPaymentLink(
    creds: MidtransCredentials,
    orderId: string,
    amount: number,
    customer: Customer,
    finishUrl?: string,
  ) {
    const snap = new midtransClient.Snap({
      isProduction: creds.environment === 'production',
      serverKey: creds.serverKey,
    });

    const parameter = {
      transaction_details: {
        order_id: orderId,
        gross_amount: amount,
      },
      credit_card: {
        secure: true,
      },
      customer_details: {
        first_name: customer.name,
        last_name: '',
        email: customer.email,
        phone: '',
      },
      // Where Snap returns the payer after they finish on the hosted page. The
      // authoritative status still comes from the server-to-server webhook —
      // this is just the browser redirect.
      ...(finishUrl ? { callbacks: { finish: finishUrl } } : {}),
    };

    const transaction = await snap.createTransaction(parameter);

    if (transaction.error) {
      throw new HttpException('Error getting payment link', 500);
    }
    return transaction;
  }

  /**
   * Verify a notification webhook is genuinely from the given merchant.
   *
   * Midtrans signs each notification: `signature_key = SHA512(order_id +
   * status_code + gross_amount + ServerKey)`. We recompute it from the payload
   * + the invoice owner's server key and compare — a mismatch means the request
   * is forged (or signed by a different merchant).
   */
  verifyNotificationSignature(
    serverKey: string,
    payload: {
      order_id?: string;
      status_code?: string;
      gross_amount?: string;
      signature_key?: string;
    },
  ): boolean {
    const { order_id, status_code, gross_amount, signature_key } = payload;
    if (!order_id || !status_code || !gross_amount || !signature_key) {
      return false;
    }

    const expected = createHash('sha512')
      .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
      .digest('hex');

    // Constant-time compare; bail if lengths differ (timingSafeEqual throws).
    const a = Buffer.from(expected);
    const b = Buffer.from(signature_key);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /**
   * Fetch a transaction's current status straight from Midtrans (Core API
   * `/v2/{order_id}/status`), authenticated with the merchant's server key. Used
   * to reconcile an invoice when the async webhook hasn't arrived (e.g. it can't
   * reach a local dev server, or was delayed/lost). Returns the status payload —
   * same shape as a notification — or `null` if no such transaction exists yet
   * (HTTP 404).
   */
  async getTransactionStatus(
    creds: MidtransCredentials,
    orderId: string,
  ): Promise<Record<string, unknown> | null> {
    const core = new midtransClient.CoreApi({
      isProduction: creds.environment === 'production',
      serverKey: creds.serverKey,
    });
    try {
      return await core.transaction.status(orderId);
    } catch (err) {
      const status = (err as { httpStatusCode?: number | string })
        ?.httpStatusCode;
      // 404 → the payer hasn't started a transaction for this order yet.
      if (Number(status) === 404) return null;
      throw err;
    }
  }

  /**
   * Prove a server key + environment are valid by authenticating against
   * Midtrans (used before storing keys, so bad credentials fail at save time,
   * not at first payment). We query the status of a non-existent transaction:
   * a wrong key / wrong environment yields HTTP 401; a valid key authenticates
   * and yields a "not found" (404) instead — which we treat as success.
   */
  async validateCredentials(creds: MidtransCredentials): Promise<boolean> {
    const core = new midtransClient.CoreApi({
      isProduction: creds.environment === 'production',
      serverKey: creds.serverKey,
    });
    try {
      await core.transaction.status('00000000-0000-0000-0000-000000000000');
      return true;
    } catch (err) {
      const status = (err as { httpStatusCode?: number | string })
        ?.httpStatusCode;
      // 401 Unauthorized → the key/environment is wrong. Anything else (e.g. 404
      // for the bogus order id) means the key authenticated successfully.
      return Number(status) !== 401;
    }
  }
}
