import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
};

const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;
const TOKEN_RE = /^[a-f0-9]{32,64}$/i;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function generateHexToken(bytesLen = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(bytesLen));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatExerciseLabel(id: string): string {
  return id
    .replace(/^(bb|db|kb|bw|cab|mach)_/, "")
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatUtcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function addOneDayYmd(ymd: string): string {
  const dt = new Date(`${ymd}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function localDateTimeToUtcStamp(
  ymd: string,
  hh: number,
  mm: number,
  timeZone: string
): string {
  let zone = timeZone || "America/Indiana/Indianapolis";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date());
  } catch {
    zone = "America/Indiana/Indianapolis";
  }

  const [y, m, d] = ymd.split("-").map(Number);
  const targetUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
  // Two-pass offset lookup handles DST boundaries accurately
  const computeOffsetMs = (epochMs: number): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(epochMs));
    const pick = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const localAsUtc = Date.UTC(
      pick("year"),
      pick("month") - 1,
      pick("day"),
      pick("hour") % 24,
      pick("minute"),
      pick("second")
    );
    return localAsUtc - epochMs;
  };

  let offsetMs = computeOffsetMs(targetUtcMs);
  let resolvedUtcMs = targetUtcMs - offsetMs;
  const secondOffsetMs = computeOffsetMs(resolvedUtcMs);
  if (secondOffsetMs !== offsetMs) {
    offsetMs = secondOffsetMs;
    resolvedUtcMs = targetUtcMs - offsetMs;
  }
  return formatUtcStamp(new Date(resolvedUtcMs));
}

async function hasActiveSyncPassOrEarlyAccess(
  admin: ReturnType<typeof createClient>,
  userId: string
): Promise<boolean> {
  if (Deno.env.get("BILLING_ENFORCEMENT_ENABLED") !== "true") {
    return true;
  }

  const nowMs = Date.now();
  const { data: ent } = await admin
    .from("user_entitlements")
    .select("sync_pass_status, sync_pass_expires_at")
    .eq("user_id", userId)
    .maybeSingle();

  const status = String(ent?.sync_pass_status ?? "none");
  if (status === "active" || status === "grace") {
    if (!ent?.sync_pass_expires_at) return true;
    const expMs = new Date(String(ent.sync_pass_expires_at)).getTime();
    if (Number.isFinite(expMs) && nowMs <= expMs + SYNC_PASS_GRACE_MS) {
      return true;
    }
  }

  const { data: userRes } = await admin.auth.admin.getUserById(userId);
  const createdAt = userRes?.user?.created_at;
  if (createdAt) {
    const createdMs = new Date(createdAt).getTime();
    if (Number.isFinite(createdMs) && nowMs - createdMs <= TRIAL_WINDOW_MS) {
      return true;
    }
  }

  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  try {
    if (req.method === "GET" || req.method === "HEAD") {
      const url = new URL(req.url);
      const token = (url.searchParams.get("token") ?? "").trim();
      if (!TOKEN_RE.test(token)) {
        return new Response("Invalid calendar feed token", { status: 400 });
      }

      if (!supabaseUrl || !serviceRoleKey) {
        return new Response("Calendar feed not configured", { status: 500 });
      }

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data: prefRow, error: prefErr } = await admin
        .from("user_email_preferences")
        .select("user_id, timezone")
        .eq("calendar_feed_token", token)
        .maybeSingle();

      if (prefErr || !prefRow?.user_id) {
        return new Response("Calendar feed not found", { status: 404 });
      }

      const userId = String(prefRow.user_id);
      const userTimezone = String(prefRow.timezone ?? "America/Indiana/Indianapolis");
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, userId))) {
        return new Response("Cloud & Watch Sync Pass required for live calendar feeds", {
          status: 402,
        });
      }

      const now = new Date();
      const fromYmd = new Date(now.getTime() - 14 * 86400 * 1000)
        .toISOString()
        .slice(0, 10);
      const toYmd = new Date(now.getTime() + 120 * 86400 * 1000)
        .toISOString()
        .slice(0, 10);

      const { data: plannedRows } = await admin
        .from("planned_workouts")
        .select(
          "id, scheduled_date, sport, title, notes, status, reminder_enabled, reminder_time, reminder_timezone, estimated_duration_sec, workout_snapshot, updated_at"
        )
        .eq("user_id", userId)
        .neq("status", "skipped")
        .gte("scheduled_date", fromYmd)
        .lte("scheduled_date", toYmd)
        .order("scheduled_date", { ascending: true });

      const dtStamp = formatUtcStamp(now);
      const lines: string[] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Foundry//Training Calendar//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Foundry Training",
      ];

      for (const pw of plannedRows ?? []) {
        const ymd = String(pw.scheduled_date ?? "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) continue;
        const compactDate = ymd.replace(/-/g, "");
        const titlePrefix = pw.status === "completed" ? "[Done] " : "";
        const summary = `${titlePrefix}${String(pw.title ?? "Foundry Workout")}`;

        const descParts: string[] = [];
        descParts.push(`Sport: ${String(pw.sport ?? "strength").toUpperCase()}`);
        if (pw.notes && String(pw.notes).trim()) {
          descParts.push(`Notes: ${String(pw.notes).trim()}`);
        }
        const snapExercises = Array.isArray(pw.workout_snapshot?.exercises)
          ? (pw.workout_snapshot.exercises as Array<{ exerciseId?: string }>)
              .slice(0, 8)
              .map((ex) => formatExerciseLabel(String(ex.exerciseId ?? "")))
              .filter(Boolean)
          : [];
        if (snapExercises.length > 0) {
          descParts.push(`Lineup: ${snapExercises.join(", ")}`);
        }

        const safeUid = String(pw.id ?? "").replace(/[^A-Za-z0-9._:-]/g, "-");
        lines.push("BEGIN:VEVENT");
        lines.push(`UID:foundry-${safeUid}@foundrylift.com`);
        lines.push(`DTSTAMP:${dtStamp}`);

        const remTime =
          typeof pw.reminder_time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(pw.reminder_time)
            ? pw.reminder_time
            : null;

        if (remTime) {
          const [hh, mm] = remTime.split(":").map(Number);
          const durationMin = Math.max(
            30,
            Math.min(180, Math.round(Number(pw.estimated_duration_sec ?? 2700) / 60))
          );
          const totalEndMin = Math.min(23 * 60 + 59, hh * 60 + mm + durationMin);
          const endHh = Math.floor(totalEndMin / 60);
          const endMm = totalEndMin % 60;
          const eventTz = String(pw.reminder_timezone || userTimezone);
          lines.push(`DTSTART:${localDateTimeToUtcStamp(ymd, hh, mm, eventTz)}`);
          lines.push(`DTEND:${localDateTimeToUtcStamp(ymd, endHh, endMm, eventTz)}`);
        } else {
          lines.push(`DTSTART;VALUE=DATE:${compactDate}`);
          lines.push(`DTEND;VALUE=DATE:${addOneDayYmd(ymd).replace(/-/g, "")}`);
        }

        lines.push(`SUMMARY:${escapeIcsText(summary)}`);
        lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);

        if (pw.reminder_enabled) {
          lines.push("BEGIN:VALARM");
          lines.push("ACTION:DISPLAY");
          lines.push(`DESCRIPTION:${escapeIcsText(summary)}`);
          lines.push("TRIGGER:-PT15M");
          lines.push("END:VALARM");
        }

        lines.push("END:VEVENT");
      }

      lines.push("END:VCALENDAR");
      return new Response(req.method === "HEAD" ? null : `${lines.join("\r\n")}\r\n`, {
        status: 200,
        headers: {
          "Content-Type": "text/calendar; charset=utf-8",
          "Content-Disposition": 'inline; filename="foundry-training.ics"',
          "Cache-Control": "private, max-age=300",
        },
      });
    }

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const jwt = authHeader.replace("Bearer ", "").trim();
    const apiKey =
      req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, apiKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(jwt);
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "get_feed");

    if (action === "get_feed") {
      let { data: prefRow } = await supabase
        .from("user_email_preferences")
        .select("calendar_feed_token")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!prefRow?.calendar_feed_token) {
        const freshToken = generateHexToken(24);
        const { data: upserted, error: upsertErr } = await supabase
          .from("user_email_preferences")
          .upsert({
            user_id: user.id,
            calendar_feed_token: freshToken,
            updated_at: new Date().toISOString(),
          })
          .select("calendar_feed_token")
          .single();
        if (upsertErr) {
          return jsonResponse({ error: upsertErr.message }, 400);
        }
        prefRow = upserted;
      }

      const feedToken = String(prefRow.calendar_feed_token);
      return jsonResponse({
        token: feedToken,
        feedUrl: `https://app.foundrylift.com/calendar/${feedToken}.ics`,
        webcalUrl: `webcal://app.foundrylift.com/calendar/${feedToken}.ics`,
      });
    }

    if (action === "rotate_token") {
      const nextToken = generateHexToken(24);
      const { error: upsertErr } = await supabase
        .from("user_email_preferences")
        .upsert({
          user_id: user.id,
          calendar_feed_token: nextToken,
          updated_at: new Date().toISOString(),
        });

      if (upsertErr) {
        return jsonResponse({ error: upsertErr.message }, 400);
      }

      return jsonResponse({
        token: nextToken,
        feedUrl: `https://app.foundrylift.com/calendar/${nextToken}.ics`,
        webcalUrl: `webcal://app.foundrylift.com/calendar/${nextToken}.ics`,
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Calendar feed error" },
      500
    );
  }
});
