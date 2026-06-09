import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Thin wrapper around the Supabase client, configured from the environment.
 * Used by the auth guard to validate bearer tokens and available app-wide
 * (CommonModule is global) for data access.
 */
@Injectable()
export class SupabaseService implements OnModuleInit {
  private client!: SupabaseClient;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const url = this.config.get<string>('SUPABASE_URL');
    const key = this.config.get<string>('SUPABASE_PUBLISHABLE_KEY');
    if (!url || !key) {
      throw new Error(
        'Missing SUPABASE_URL or SUPABASE_ANON_KEY — set them in backend/.env',
      );
    }

    // Server-side client: never persist or refresh sessions; each request
    // authenticates with the caller's own bearer token.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    this.client = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  getClient(): SupabaseClient {
    return this.client;
  }
}
