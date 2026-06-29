import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RedisService } from '../redis/redis.service';
import {
  EMAIL_RATE_LIMIT_KEY,
  rateLimitSubject,
  type EmailRateLimitOptions,
} from './rate-limit.constants';

/**
 * Stricter token-bucket limiter for email-sending endpoints. Activated by
 * `@EmailRateLimit()`; without it the guard is a no-op. Allows a short burst
 * (`capacity`) then a steady `refillPerSec` rate per subject (the authenticated
 * user), throwing **429** when the bucket is empty.
 *
 * Fails **open** if Redis is unreachable, like {@link RateLimitGuard}.
 */
@Injectable()
export class EmailRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(EmailRateLimitGuard.name);

  constructor(
    private readonly redis: RedisService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<EmailRateLimitOptions>(
      EMAIL_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const subject = rateLimitSubject(req);
    const key = `ratelimit:${options.name ?? 'email'}:${subject}`;

    try {
      const { allowed, retryAfter } = await this.redis.consumeTokenBucket(
        key,
        options.capacity,
        options.refillPerSec,
      );
      if (!allowed) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            message: `You're sending emails too quickly. Please wait ${retryAfter}s and try again.`,
            retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return true;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(
        `[EmailRateLimitGuard] Redis unavailable, allowing request: ${(err as Error).message}`,
      );
      return true;
    }
  }
}
