import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { EmailRateLimitGuard } from './email-rate-limit.guard';
import {
  DEFAULT_EMAIL_RATE_LIMIT,
  EMAIL_RATE_LIMIT_KEY,
  type EmailRateLimitOptions,
} from './rate-limit.constants';

/**
 * Apply the stricter token-bucket email-send limit to a route (or controller).
 * Wires up {@link EmailRateLimitGuard} **and** attaches its options.
 *
 * @example
 * ⁣@EmailRateLimit()                                       // burst 5, 1/sec (default)
 * ⁣@EmailRateLimit({ capacity: 3, refillPerSec: 0.5 })      // custom
 * ⁣@Post('/:id/send-email')
 */
export function EmailRateLimit(
  options: EmailRateLimitOptions = DEFAULT_EMAIL_RATE_LIMIT,
): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(EMAIL_RATE_LIMIT_KEY, options),
    UseGuards(EmailRateLimitGuard),
  );
}
