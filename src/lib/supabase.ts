import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './supabaseConfig';

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    const stateParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('state')
        : null;
    const isExternalIntegrationCallback =
      stateParam === 'foundry_strava' ||
      Boolean(stateParam?.startsWith('foundry_garmin:'));

    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: !isExternalIntegrationCallback,
      },
    });
  }
  return client;
}
