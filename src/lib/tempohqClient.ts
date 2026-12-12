import type { TempoHqLinkStatus } from '../types/running';
import { getSupabaseClient } from './supabase';

const PENDING_TOKEN_STORAGE_KEY = 'foundry_pending_tempohq_token_v1';

export const DEFAULT_TEMPOHQ_STATUS: TempoHqLinkStatus = {
  configured: false,
  connected: false,
  teamName: null,
  athleteName: null,
  connectedAt: null,
  lastSyncedAt: null,
  lastSyncCount: 0,
  discountEligible: false,
};

export function savePendingTempoHqToken(token: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (token.trim()) {
      sessionStorage.setItem(PENDING_TOKEN_STORAGE_KEY, token.trim());
    }
  } catch {
    // ignore storage limits
  }
}

export function loadPendingTempoHqToken(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const val = sessionStorage.getItem(PENDING_TOKEN_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function clearPendingTempoHqToken(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(PENDING_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

async function invokeTempoHqBridge<T>(body: Record<string, unknown>): Promise<T> {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Supabase is not configured');

  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Sign in to Cloud Sync in Settings first.');
  }

  const { data, error } = await sb.functions.invoke('tempohq-bridge', {
    body,
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (error) {
    throw new Error(error.message || 'TempoHQ bridge request failed');
  }
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    const errObj = data as { error: unknown; message?: unknown; requiresSyncPass?: boolean };
    if (errObj.requiresSyncPass) {
      const err = new Error(String(errObj.message ?? 'Active Sync Pass required for TempoHQ sync.'));
      (err as Error & { requiresSyncPass?: boolean }).requiresSyncPass = true;
      throw err;
    }
    throw new Error(String(errObj.error));
  }
  return data as T;
}

export async function fetchTempoHqStatus(): Promise<TempoHqLinkStatus> {
  try {
    const raw = await invokeTempoHqBridge<Partial<TempoHqLinkStatus>>({
      action: 'get_status',
    });
    return {
      configured: Boolean(raw.configured),
      connected: Boolean(raw.connected),
      teamName: raw.teamName ? String(raw.teamName) : null,
      athleteName: raw.athleteName ? String(raw.athleteName) : null,
      connectedAt: raw.connectedAt ? String(raw.connectedAt) : null,
      lastSyncedAt: raw.lastSyncedAt ? String(raw.lastSyncedAt) : null,
      lastSyncCount: Number(raw.lastSyncCount ?? 0),
      discountEligible: Boolean(raw.discountEligible),
    };
  } catch {
    return { ...DEFAULT_TEMPOHQ_STATUS };
  }
}

export interface TempoHqExchangeResponse {
  connected: boolean;
  teamName: string;
  athleteName: string;
  discountUnlocked: boolean;
  couponAttachedToExistingSub: boolean;
  requiresSyncPass: boolean;
  syncResult: {
    synced: boolean;
    upsertedCount: number;
    removedCount: number;
    skippedCompletedCount: number;
    lastSyncedAt: string;
  } | null;
}

export async function exchangeTempoHqConnectToken(
  handoffCode: string
): Promise<TempoHqExchangeResponse> {
  return invokeTempoHqBridge<TempoHqExchangeResponse>({
    action: 'exchange_token',
    handoffCode,
  });
}

export async function syncTempoHqWorkouts(): Promise<{
  synced: boolean;
  upsertedCount: number;
  removedCount: number;
  skippedCompletedCount: number;
  lastSyncedAt: string;
}> {
  return invokeTempoHqBridge({
    action: 'sync_workouts',
  });
}

export async function disconnectTempoHq(
  removeFuturePlanned = false
): Promise<{ connected: boolean }> {
  return invokeTempoHqBridge<{ connected: boolean }>({
    action: 'disconnect',
    removeFuturePlanned,
  });
}
