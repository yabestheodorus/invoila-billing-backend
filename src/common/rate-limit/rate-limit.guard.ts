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
  RATE_LIMIT_KEY,
  rateLimitSubject,
  type RateLimitOptions,
} from './rate-limit.constants';

/**
 * General fixed-window API rate limiter. Activated by `@RateLimit()` (which also
 * attaches the options as route/controller metadata); without that decorator the
 * guard is a no-op. Counts requests per subject (user id, or IP for public
 * routes) and throws **429** once the window's limit is exceeded.
 *
 * Fails **open** if Redis is unreachable — a rate limiter must never be the
 * reason the whole API goes down.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly redis: RedisService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const subject = rateLimitSubject(req);
    const key = `ratelimit:${options.name ?? 'general'}:${subject}`;

    try {
      const { count, ttl } = await this.redis.incrFixedWindow(
        key,
        options.windowSec,
      );
      if (count > options.limit) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            message: 'Rate limit exceeded. Please slow down and try again.',
            retryAfter: ttl,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return true;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(
        `[RateLimitGuard] Redis unavailable, allowing request: ${(err as Error).message}`,
      );
      return true;
    }
  }
}
