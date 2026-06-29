import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { RateLimitGuard } from './rate-limit.guard';
import {
  DEFAULT_RATE_LIMIT,
  RATE_LIMIT_KEY,
  type RateLimitOptions,
} from './rate-limit.constants';

/**
 * Apply the general fixed-window API rate limit to a controller or route. Wires
 * up {@link RateLimitGuard} **and** attaches the options it reads, so one
 * decorator is all a controller needs.
 *
 * @example
 * ⁣@RateLimit()                                  // 100 req / 60s (default)
 * ⁣@RateLimit({ limit: 30, windowSec: 60 })       // custom
 * ⁣@Controller('/invoices')
 */
export function RateLimit(
  options: RateLimitOptions = DEFAULT_RATE_LIMIT,
): ReturnType<typeof applyDecorators> {
  return applyDecorators(
    SetMetadata(RATE_LIMIT_KEY, options),
    UseGuards(RateLimitGuard),
  );
}
