import { getSupabaseClient } from './supabase';
import {
  isSupabaseConfigured,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './supabaseConfig';
import type { WeeklyDigestPreferences } from '../types/workout';

export interface EmailDigestStatusResponse {
  configured: boolean;
  preferences?: WeeklyDigestPreferences | null;
}

async function callDigestFunction(
  body: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null }> {
  const sb = getSupabaseClient();
  if (!sb || !isSupabaseConfigured) {
    return { data: null, error: 'Sign in with a cloud account to manage email preferences.' };
  }
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { data: null, error: 'Sign in required to save or send emails.' };
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/weekly-digest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        data: json,
        error:
          typeof json.error === 'string'
            ? json.error
            : `Email service error (${res.status})`,
      };
    }
    return { data: json, error: null };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Network error calling email service.',
    };
  }
}

export async function fetchEmailDigestStatus(): Promise<EmailDigestStatusResponse> {
  const { data } = await callDigestFunction({ action: 'get_status' });
  if (!data) {
    return { configured: false, preferences: null };
  }
  return {
    configured: Boolean(data.configured),
    preferences: (data.preferences as WeeklyDigestPreferences | null) ?? null,
  };
}

export async function saveEmailDigestPreferences(
  prefs: WeeklyDigestPreferences
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await callDigestFunction({
    action: 'save_preferences',
    preferences: prefs,
  });
  return error ? { ok: false, error } : { ok: true };
}

export async function sendTestWeeklyDigestEmail(
  prefs: WeeklyDigestPreferences
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await callDigestFunction({
    action: 'send_test',
    preferences: prefs,
    appUrl: typeof window !== 'undefined' ? window.location.origin : 'https://app.foundrylift.com',
  });
  if (error) {
    return { ok: false, message: error };
  }
  return {
    ok: true,
    message:
      typeof data?.message === 'string'
        ? data.message
        : 'Test weekly progress email sent!',
  };
}

export async function sendTestWrappedEmail(
  period: 'monthly' | 'annual'
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await callDigestFunction({
    action: 'send_test_wrapped',
    period,
    appUrl: typeof window !== 'undefined' ? window.location.origin : 'https://app.foundrylift.com',
  });
  if (error) {
    return { ok: false, message: error };
  }
  return {
    ok: true,
    message:
      typeof data?.message === 'string'
        ? data.message
        : `${period === 'annual' ? 'Annual' : 'Monthly'} Foundry Wrapped sent!`,
  };
}
