const PENDING_GIFT_STORAGE_KEY = 'foundry_pending_gift_code_v1';

export function sanitizeGiftCode(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (/^GIFT-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean)) return clean;
  const alnum = clean.replace(/-/g, '');
  if (/^[A-Z0-9]{8}$/.test(alnum)) {
    return `GIFT-${alnum.slice(0, 4)}-${alnum.slice(4)}`;
  }
  return null;
}

export function getPendingGiftCode(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return sanitizeGiftCode(localStorage.getItem(PENDING_GIFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function setPendingGiftCode(code: string): string | null {
  const sanitized = sanitizeGiftCode(code);
  if (!sanitized) return null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_GIFT_STORAGE_KEY, sanitized);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return sanitized;
}

export function clearPendingGiftCode(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_GIFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

/**
 * Captures `?gift=CODE` from window.location.search into localStorage and strips it cleanly.
 */
export function captureGiftCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('gift');
  const code = sanitizeGiftCode(raw);
  if (!code) return getPendingGiftCode();

  setPendingGiftCode(code);
  params.delete('gift');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
  return code;
}
