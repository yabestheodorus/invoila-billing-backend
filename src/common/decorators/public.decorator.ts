import { SetMetadata } from '@nestjs/common';

/** Metadata key the {@link SupabaseAuthGuard} reads to skip authentication. */
export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Mark a route (or whole controller) as public, bypassing the globally-applied
 * {@link SupabaseAuthGuard}. Use for health checks, webhooks, etc.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
