import type { TempoHqLinkStatus } from '../types/running';
import { getSupabaseClient } from './supabase';

const PENDING_TOKEN_STORAGE_KEY = 'foundry_pending_tempohq_token_v1';

/**
 * Deduplicates and cleans TempoHQ-synced workout note lines (e.g.
 * "On Your Own · OYO · OYO\nRoutines: Strides\nStrides: 4 x 20s" ->
 * "On Your Own · Strides: 4 x 20s"), handling both newline-separated and
 * previously flattened strings.
 */
export function cleanTempoHqWorkoutNotes(
  rawNotes: string | null | undefined
): string {
  if (!rawNotes || !rawNotes.trim()) return '';

  const expandedLines = rawNotes
    .replace(/\r\n/g, '\n')
    .split('\n')
    .flatMap((line) => line.split(/\s+(?=Routines\s*:)/i))
    .flatMap((line) => line.split(/(?<!^)\s+(?=Strides\s*:)/i))
    .map((line) => line.trim())
    .filter(Boolean);

  if (expandedLines.length === 0) return '';

  const hasExplicitStridesRx = expandedLines.some((line) =>
    /^strides\s*:\s*\S/i.test(line)
  );

  const entries: Array<{ kind: 'meta' | 'detail'; text: string }> = [];
  const seenEntries = new Set<string>();

  for (const line of expandedLines) {
    let entry: { kind: 'meta' | 'detail'; text: string } | null = null;

    const routinesMatch = line.match(/^\s*routines\s*:\s*(.+)$/i);
    if (routinesMatch) {
      const seenItems = new Set<string>();
      const items: string[] = [];
      for (const rawItem of routinesMatch[1].split(',')) {
        const item = rawItem.trim();
        if (!item) continue;
        if (hasExplicitStridesRx && /^strides?$/i.test(item)) continue;
        const key = item.toLowerCase();
        if (seenItems.has(key)) continue;
        seenItems.add(key);
        items.push(item);
      }
      if (items.length > 0) {
        entry = { kind: 'meta', text: `Routines: ${items.join(', ')}` };
      }
    } else {
      const stridesMatch = line.match(/^\s*strides\s*:\s*(.+)$/i);
      if (stridesMatch) {
        const val = stridesMatch[1].replace(/^(?:strides\s*:\s*)+/i, '').trim();
        if (val) {
          entry = { kind: 'meta', text: `Strides: ${val}` };
        }
      } else {
        const seenSegs = new Set<string>();
        const segs: string[] = [];
        for (const rawSeg of line.split(/\s*·\s*/)) {
          const seg = rawSeg.trim();
          if (!seg) continue;
          const isOyo = /^(on\s+your\s+own|oyo)$/i.test(seg);
          const key = isOyo ? 'oyo' : seg.toLowerCase().replace(/\s+/g, ' ');
          if (seenSegs.has(key)) continue;
          seenSegs.add(key);
          segs.push(isOyo ? 'On Your Own' : seg);
        }
        const cleanedLine = segs.join(' · ');
        if (cleanedLine) {
          const isMeta =
            line.includes('·') ||
            /^(on\s+your\s+own|oyo)$/i.test(cleanedLine) ||
            /^\d{1,2}(?::\d{2})?\s*[–\-—]\s*\d{1,2}(?::\d{2})?\s*[ap]?m?\b/i.test(
              cleanedLine
            );
          entry = { kind: isMeta ? 'meta' : 'detail', text: cleanedLine };
        }
      }
    }

    if (!entry) continue;
    const dedupeKey = entry.text.toLowerCase();
    if (seenEntries.has(dedupeKey)) continue;
    seenEntries.add(dedupeKey);
    entries.push(entry);
  }

  const outputLines: string[] = [];
  let metaBuffer: string[] = [];
  const flushMeta = () => {
    if (metaBuffer.length > 0) {
      outputLines.push(metaBuffer.join(' · '));
      metaBuffer = [];
    }
  };

  for (const entry of entries) {
    if (entry.kind === 'meta') {
      metaBuffer.push(entry.text);
    } else {
      flushMeta();
      outputLines.push(entry.text);
    }
  }
  flushMeta();

  return outputLines.join('\n');
}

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
