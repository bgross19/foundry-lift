import { generateInviteCode } from '../engine/coachPlan';

const PENDING_PT_PLAN_TOKEN_KEY = 'foundry_pending_pt_plan_token_v1';
const PENDING_COACH_INVITE_KEY = 'foundry_pending_coach_invite_v1';

const TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,128}$/;

export function sanitizePtPlanToken(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return TOKEN_REGEX.test(trimmed) ? trimmed : null;
}

export function sanitizeCoachInviteCode(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toUpperCase();
  if (/^FND-[A-Z0-9]{4}$/.test(clean)) return clean;
  if (/^[A-Z0-9]{4,12}(-[A-Z0-9]{2,12})*$/.test(clean)) return clean;
  return null;
}

export function getPendingPtPlanToken(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return sanitizePtPlanToken(localStorage.getItem(PENDING_PT_PLAN_TOKEN_KEY));
  } catch {
    return null;
  }
}

export function setPendingPtPlanToken(token: string): string | null {
  const valid = sanitizePtPlanToken(token);
  if (!valid) return null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_PT_PLAN_TOKEN_KEY, valid);
    }
  } catch {
    // Ignore storage errors
  }
  return valid;
}

export function clearPendingPtPlanToken(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_PT_PLAN_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getPendingCoachInviteCode(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return sanitizeCoachInviteCode(localStorage.getItem(PENDING_COACH_INVITE_KEY));
  } catch {
    return null;
  }
}

export function setPendingCoachInviteCode(code: string): string | null {
  const valid = sanitizeCoachInviteCode(code);
  if (!valid) return null;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PENDING_COACH_INVITE_KEY, valid);
    }
  } catch {
    // Ignore storage errors
  }
  return valid;
}

export function clearPendingCoachInviteCode(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(PENDING_COACH_INVITE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Captures `?pt_plan=<token>` from window.location.search into localStorage and strips it cleanly.
 */
export function capturePtPlanTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('pt_plan');
  const token = sanitizePtPlanToken(raw);
  if (!token) return getPendingPtPlanToken();

  setPendingPtPlanToken(token);
  params.delete('pt_plan');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
  return token;
}

/**
 * Captures `?coach_invite=<code>` from window.location.search into localStorage and strips it cleanly.
 */
export function captureCoachInviteFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('coach_invite');
  const code = sanitizeCoachInviteCode(raw);
  if (!code) return getPendingCoachInviteCode();

  setPendingCoachInviteCode(code);
  params.delete('coach_invite');
  const nextSearch = params.toString();
  const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
  window.history.replaceState({}, '', nextUrl);
  return code;
}

export { generateInviteCode };
