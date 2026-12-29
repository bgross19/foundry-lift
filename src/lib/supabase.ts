import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isExternalOAuthState } from './nativePlatform';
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
    const isExternalIntegrationCallback = isExternalOAuthState(stateParam);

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
