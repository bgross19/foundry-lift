import { getSupabaseClient } from './supabase';
import {
  isSupabaseConfigured,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './supabaseConfig';

export const FOUNDRY_API_BASE_URL = 'https://app.foundrylift.com/api/v1';
export const FOUNDRY_MCP_URL = 'https://app.foundrylift.com/mcp';

export type ApiKeyScope = 'read' | 'read_write';

export interface FoundryApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scope: ApiKeyScope;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

function mapKeyRow(row: Record<string, unknown>): FoundryApiKeyRecord {
  return {
    id: String(row.id),
    name: String(row.name ?? 'API Key'),
    keyPrefix: String(row.key_prefix ?? 'fnd_live_'),
    scope: row.scope === 'read_write' ? 'read_write' : 'read',
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    createdAt: String(row.created_at ?? ''),
  };
}

async function callFoundryApiAdmin(
  body: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null }> {
  const sb = getSupabaseClient();
  if (!sb || !isSupabaseConfigured) {
    return { data: null, error: 'Sign in with a cloud account to manage API & MCP keys.' };
  }
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { data: null, error: 'Sign in required to manage API keys.' };
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/foundry-api`, {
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
            : `Foundry API key error (${res.status})`,
      };
    }
    return { data: json, error: null };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Network error managing API keys.',
    };
  }
}

export async function listApiKeys(): Promise<{
  keys: FoundryApiKeyRecord[];
  error: string | null;
}> {
  const { data, error } = await callFoundryApiAdmin({ action: 'list_keys' });
  if (error || !data) {
    return { keys: [], error };
  }
  const rows = Array.isArray(data.keys) ? data.keys : [];
  return {
    keys: rows.map((r) => mapKeyRow(r as Record<string, unknown>)),
    error: null,
  };
}

export async function createApiKey(params: {
  name: string;
  scope: ApiKeyScope;
}): Promise<{
  key: string | null;
  record: FoundryApiKeyRecord | null;
  error: string | null;
}> {
  const { data, error } = await callFoundryApiAdmin({
    action: 'create_key',
    name: params.name,
    scope: params.scope,
  });
  if (error || !data || typeof data.key !== 'string' || !data.record) {
    return { key: null, record: null, error: error ?? 'Unable to create API key.' };
  }
  return {
    key: data.key,
    record: mapKeyRow(data.record as Record<string, unknown>),
    error: null,
  };
}

export async function revokeApiKey(keyId: string): Promise<{ ok: boolean; error: string | null }> {
  const { error } = await callFoundryApiAdmin({ action: 'revoke_key', keyId });
  return error ? { ok: false, error } : { ok: true, error: null };
}

export function buildMcpConfigSnippet(apiKey = 'YOUR_FOUNDRY_API_KEY'): string {
  return JSON.stringify(
    {
      mcpServers: {
        foundry: {
          url: FOUNDRY_MCP_URL,
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        },
      },
    },
    null,
    2
  );
}
