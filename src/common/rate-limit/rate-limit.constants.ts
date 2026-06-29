/**
 * Shared metadata keys, option shapes, defaults, and the subject helper for the
 * two rate-limit guards. Kept in one file so the decorators and guards agree on
 * the same keys/types without a circular import.
 */

/** Reflector metadata key set by `@RateLimit()`, read by `RateLimitGuard`. */
export const RATE_LIMIT_KEY = 'rateLimit';
/** Reflector metadata key set by `@EmailRateLimit()`, read by `EmailRateLimitGuard`. */
export const EMAIL_RATE_LIMIT_KEY = 'emailRateLimit';

/** Fixed-window options: at most `limit` requests per `windowSec`. */
export interface RateLimitOptions {
  limit: number;
  windowSec: number;
  /** Namespaces the Redis key so different limiters don't share a counter. */
  name?: string;
}

/** Token-bucket options: `capacity` burst, refilled at `refillPerSec` tokens/sec. */
export interface EmailRateLimitOptions {
  capacity: number;
  refillPerSec: number;
  /** Namespaces the Redis key. */
  name?: string;
}

/** General API default: 100 requests / minute (per user, or per IP if anonymous). */
export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  limit: 100,
  windowSec: 60,
  name: 'general',
};

/** Email-send default: burst of 5, then 1 per second. */
export const DEFAULT_EMAIL_RATE_LIMIT: EmailRateLimitOptions = {
  capacity: 5,
  refillPerSec: 1,
  name: 'email',
};

/** A request carrying the (optional) Supabase user the auth guard attached. */
interface RateLimitedRequest {
  user?: { id?: string };
  ip?: string;
}

/**
 * The identity a limit is counted against: the authenticated user when present
 * (the global `SupabaseAuthGuard` runs first and attaches `req.user`), otherwise
 * the client IP for `@Public()` routes.
 */
export function rateLimitSubject(req: RateLimitedRequest): string {
  const userId = req.user?.id;
  if (userId) return `user:${userId}`;
  return `ip:${req.ip ?? 'unknown'}`;
}
