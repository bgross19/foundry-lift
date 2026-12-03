import { getSupabaseClient } from './supabase';

/**
 * Permanently deletes the signed-in user's cloud workout data, Strava connection,
 * and authentication account via the delete-account Edge Function.
 */
export async function deleteCurrentAccount(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await sb.functions.invoke('delete-account', {
    body: { confirm: true },
  });

  if (error) {
    throw new Error(error.message || 'Account deletion failed.');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String((data as { error: string }).error));
  }
}
