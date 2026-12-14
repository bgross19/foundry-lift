import { getSupabaseClient } from './supabase';
import {
  isSupabaseConfigured,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from './supabaseConfig';
import type { PlannedWorkout } from '../types/running';

export interface CalendarFeedInfo {
  token: string;
  feedUrl: string;
  webcalUrl: string;
}

export function formatCalendarFeedUrl(token: string): string {
  return `https://app.foundrylift.com/calendar/${token}.ics`;
}

export function formatWebcalUrl(token: string): string {
  return `webcal://app.foundrylift.com/calendar/${token}.ics`;
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function addOneDayYmd(ymd: string): string {
  const dt = new Date(`${ymd}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure RFC 5545 `.ics` builder for Foundry scheduled workouts.
 */
export function buildFoundryCalendarIcs(
  plannedWorkouts: PlannedWorkout[],
  options?: { calendarName?: string; now?: Date }
): string {
  const now = options?.now ?? new Date();
  const calName = options?.calendarName ?? 'Foundry Training';
  const dtStamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Foundry//Training Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  for (const pw of plannedWorkouts) {
    if (pw.status === 'skipped') continue;
    const ymd = pw.scheduledDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) continue;
    const compactDate = ymd.replace(/-/g, '');
    const summary = `${pw.status === 'completed' ? '[Done] ' : ''}${pw.title}`;
    const descParts: string[] = [`Sport: ${pw.sport.toUpperCase()}`];
    if (pw.notes?.trim()) {
      descParts.push(`Notes: ${pw.notes.trim()}`);
    }

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:foundry-${pw.id}@foundrylift.com`);
    lines.push(`DTSTAMP:${dtStamp}`);

    const remTime =
      typeof pw.reminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(pw.reminderTime)
        ? pw.reminderTime
        : null;

    if (remTime) {
      const [hh, mm] = remTime.split(':').map(Number);
      const durationMin = Math.max(
        30,
        Math.min(180, Math.round((pw.estimatedDurationSec ?? 2700) / 60))
      );
      const totalEndMin = Math.min(23 * 60 + 59, hh * 60 + mm + durationMin);
      const endHh = String(Math.floor(totalEndMin / 60)).padStart(2, '0');
      const endMm = String(totalEndMin % 60).padStart(2, '0');
      lines.push(`DTSTART:${compactDate}T${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`);
      lines.push(`DTEND:${compactDate}T${endHh}${endMm}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate}`);
      lines.push(`DTEND;VALUE=DATE:${addOneDayYmd(ymd).replace(/-/g, '')}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);

    if (pw.reminderEnabled) {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push(`DESCRIPTION:${escapeIcsText(summary)}`);
      lines.push('TRIGGER:-PT15M');
      lines.push('END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

async function callCalendarFeed(
  action: 'get_feed' | 'rotate_token'
): Promise<{ data: CalendarFeedInfo | null; error: string | null }> {
  const sb = getSupabaseClient();
  if (!sb || !isSupabaseConfigured) {
    return { data: null, error: 'Sign in with a cloud account to enable your calendar feed.' };
  }
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    return { data: null, error: 'Sign in required to access your live calendar feed.' };
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/calendar-feed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action }),
    });
    const json = (await res.json().catch(() => ({}))) as Partial<CalendarFeedInfo> & {
      error?: string;
    };
    if (!res.ok || !json.token) {
      return {
        data: null,
        error: json.error ?? `Calendar feed error (${res.status})`,
      };
    }
    return {
      data: {
        token: json.token,
        feedUrl: json.feedUrl ?? formatCalendarFeedUrl(json.token),
        webcalUrl: json.webcalUrl ?? formatWebcalUrl(json.token),
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Network error loading calendar feed.',
    };
  }
}

export function fetchCalendarFeedInfo(): Promise<{
  data: CalendarFeedInfo | null;
  error: string | null;
}> {
  return callCalendarFeed('get_feed');
}

export function rotateCalendarFeedToken(): Promise<{
  data: CalendarFeedInfo | null;
  error: string | null;
}> {
  return callCalendarFeed('rotate_token');
}
