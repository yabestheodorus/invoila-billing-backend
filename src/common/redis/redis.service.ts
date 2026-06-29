import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Fixed-window counter (atomic): INCR the key, set its TTL only on the first hit
 * of the window, and return the current count + remaining TTL. Doing it in one
 * Lua call avoids a race between INCR and EXPIRE.
 *   KEYS[1] = counter key   ARGV[1] = window seconds
 *   returns { count, ttl }
 */
const FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return { current, ttl }
`;

/**
 * Token bucket (atomic): lazily refill the bucket based on elapsed time, then try
 * to consume `requested` tokens. State is a hash of { tokens, ts } that expires
 * once the bucket would be full again (so idle buckets self-clean).
 *   KEYS[1] = bucket key
 *   ARGV = capacity, refillPerSec, nowMs, requested
 *   returns { allowed(0|1), tokensLeft, retryAfterSec }
 */
const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])

local state = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(state[1])
local ts = tonumber(state[2])
if tokens == nil then
  tokens = capacity
  ts = now
end

local elapsed = math.max(0, now - ts) / 1000.0
tokens = math.min(capacity, tokens + elapsed * refill)

local allowed = 0
if tokens >= requested then
  allowed = 1
  tokens = tokens - requested
end

redis.call('HMSET', key, 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', key, math.ceil(capacity / refill) + 1)

local retry = 0
if allowed == 0 then
  retry = math.ceil((requested - tokens) / refill)
end
return { allowed, math.floor(tokens), retry }
`;

/**
 * Thin wrapper around a single shared ioredis connection, plus the atomic Lua
 * primitives the rate-limit guards use.
 *
 * Connection is lazy and resilient: if Redis is unreachable, commands reject
 * fast (offline queue disabled) so the guards can **fail open** rather than hang
 * — rate limiting degrades to "no limit" instead of taking the API down.
 *
 * Config: `REDIS_URL` (e.g. `redis://127.0.0.1:6379`), default localhost.
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private loggedDown = false;
  readonly client: Redis;

  constructor() {
    const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
    this.client = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    this.client.on('ready', () => {
      this.loggedDown = false;
      this.logger.log('[RedisService] connected');
    });
    this.client.on('error', (err: Error) => {
      // Log the first failure only (retryStrategy reconnects every few seconds).
      if (!this.loggedDown) {
        this.loggedDown = true;
        this.logger.warn(`[RedisService] connection error: ${err.message}`);
      }
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch {
      this.logger.warn(
        '[RedisService] could not connect at boot — rate limiting will fail open until Redis is reachable',
      );
    }
  }

  onModuleDestroy(): void {
    this.client.disconnect();
  }

  /** Atomic fixed-window INCR (+EXPIRE on first hit). Throws if Redis is down. */
  async incrFixedWindow(
    key: string,
    windowSec: number,
  ): Promise<{ count: number; ttl: number }> {
    const [count, ttl] = (await this.client.eval(
      FIXED_WINDOW_LUA,
      1,
      key,
      windowSec,
    )) as [number, number];
    return { count, ttl };
  }

  /** Atomic token-bucket consume (lazy refill). Throws if Redis is down. */
  async consumeTokenBucket(
    key: string,
    capacity: number,
    refillPerSec: number,
    requested = 1,
  ): Promise<{ allowed: boolean; tokensLeft: number; retryAfter: number }> {
    const [allowed, tokensLeft, retryAfter] = (await this.client.eval(
      TOKEN_BUCKET_LUA,
      1,
      key,
      capacity,
      refillPerSec,
      Date.now(),
      requested,
    )) as [number, number, number];
    return { allowed: allowed === 1, tokensLeft, retryAfter };
  }
}
