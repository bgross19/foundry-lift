import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatExerciseLabel(id: string): string {
  return id
    .replace(/^(bb|db|kb|bw|cab|mach)_/, "")
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function estimateSetE1rm(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps)) return 0;
  if (weight <= 0 || reps <= 0 || reps > 30) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

const VOLUME_EQUIVALENCY_TIERS = [
  { id: "bowling_ball", singular: "bowling ball", plural: "bowling balls", weightLbs: 16, signOff: "solid start!" },
  { id: "golden_retriever", singular: "golden retriever", plural: "golden retrievers", weightLbs: 65, signOff: "not bad at all!" },
  { id: "grizzly_bear", singular: "grizzly bear", plural: "grizzly bears", weightLbs: 600, signOff: "seriously strong!" },
  { id: "volkswagen", singular: "Volkswagen", plural: "Volkswagens", weightLbs: 3000, signOff: "crushing it!" },
  { id: "african_elephant", singular: "African elephant", plural: "African elephants", weightLbs: 12000, signOff: "impressive work!" },
  { id: "school_bus", singular: "school bus", plural: "school buses", weightLbs: 25000, signOff: "absolute powerhouse!" },
  { id: "blue_whale", singular: "blue whale", plural: "blue whales", weightLbs: 300000, signOff: "unreal strength!" },
  { id: "statue_of_liberty", singular: "Statue of Liberty", plural: "Statues of Liberty", weightLbs: 450000, signOff: "legendary!" },
];

function computeVolumeEquivalencyHeadline(totalVolume: number, units: string): string | null {
  const safeVol = Math.max(0, Number(totalVolume) || 0);
  const totalLbs = units === "kg" ? safeVol * 2.2046226 : safeVol;
  if (totalLbs <= 0) return null;

  let tierIdx = 7;
  if (totalLbs < 500) tierIdx = 0;
  else if (totalLbs < 3000) tierIdx = 1;
  else if (totalLbs < 15000) tierIdx = 2;
  else if (totalLbs < 150000) tierIdx = 3;
  else if (totalLbs < 600000) tierIdx = 4;
  else if (totalLbs < 2500000) tierIdx = 5;
  else if (totalLbs < 10000000) tierIdx = 6;

  const tier = VOLUME_EQUIVALENCY_TIERS[tierIdx];
  const exactCount = totalLbs / tier.weightLbs;
  const roundedDisplay = exactCount >= 10 ? Math.round(exactCount) : Math.round(exactCount * 10) / 10;
  const countLabel =
    roundedDisplay >= 10
      ? roundedDisplay.toLocaleString()
      : String(roundedDisplay).replace(/\.0$/, "");
  const noun = roundedDisplay === 1 ? tier.singular : tier.plural;
  return `So far, you've lifted about ${countLabel} ${noun} — ${tier.signOff}`;
}

const SYNC_PASS_GRACE_MS = 7 * 86400 * 1000;
const TRIAL_WINDOW_MS = 7 * 86400 * 1000;

async function hasActiveSyncPassOrEarlyAccess(
  admin: ReturnType<typeof createClient>,
  userId: string,
  now = new Date()
): Promise<boolean> {
  if (Deno.env.get("BILLING_ENFORCEMENT_ENABLED") !== "true") {
    return true;
  }

  const nowMs = now.getTime();
  const { data: ent } = await admin
    .from("user_entitlements")
    .select("sync_pass_status, sync_pass_expires_at")
    .eq("user_id", userId)
    .maybeSingle();

  const status = String(ent?.sync_pass_status ?? "none");
  if (status === "active" || status === "grace") {
    if (!ent?.sync_pass_expires_at) {
      return true;
    }
    const expMs = new Date(String(ent.sync_pass_expires_at)).getTime();
    if (Number.isFinite(expMs)) {
      if (nowMs <= expMs + SYNC_PASS_GRACE_MS) {
        return true;
      }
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

function getLocalClock(now: Date, tz: string): {
  dateStr: string;
  year: number;
  month: number;
  dayOfMonth: number;
  dayOfWeek: number;
  hour: number;
  hmStr: string;
} {
  let zone = tz || "America/Indiana/Indianapolis";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(now);
  } catch {
    zone = "America/Indiana/Indianapolis";
  }

  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = fmt.formatToParts(now);
  const pick = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const rawHour = Number(pick("hour")) % 24;
  const minute = pick("minute").padStart(2, "0");
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const dayOfWeek = weekdayMap[pick("weekday")] ?? now.getUTCDay();

  return {
    dateStr: `${year}-${month}-${day}`,
    year: Number(year),
    month: Number(month),
    dayOfMonth: Number(day),
    dayOfWeek,
    hour: rawHour,
    hmStr: `${String(rawHour).padStart(2, "0")}:${minute}`,
  };
}

async function sendResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
}): Promise<{ ok: boolean; error?: string }> {
  const payload: Record<string, unknown> = {
    from: params.from,
    to: [params.to],
    subject: params.subject,
    html: params.html,
    text: params.text,
    reply_to: params.replyTo ?? "support@foundrylift.com",
  };
  if (params.headers) {
    payload.headers = params.headers;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error:
        typeof json?.message === "string"
          ? json.message
          : `Resend HTTP ${res.status}`,
    };
  }
  return { ok: true };
}

async function buildUserDigestPayload(
  admin: ReturnType<typeof createClient>,
  userId: string,
  appUrl: string,
  unsubscribeUrl: string,
  opts: {
    includeLifts: boolean;
    includeUpcoming: boolean;
  }
): Promise<{ subject: string; html: string; text: string }> {
  const now = new Date();
  const oneWeekAgoMs = now.getTime() - 7 * 86400 * 1000;
  const twoWeeksAgoMs = now.getTime() - 14 * 86400 * 1000;
  const sixtyDaysAgoIso = new Date(oneWeekAgoMs - 60 * 86400 * 1000).toISOString();
  const todayStr = now.toISOString().slice(0, 10);
  const plus7Str = new Date(now.getTime() + 7 * 86400 * 1000)
    .toISOString()
    .slice(0, 10);

  const [settingsRes, workoutsRes, plannedRes, lifetimeWorkoutsRes] = await Promise.all([
    admin
      .from("user_settings")
      .select("units, preferences_json")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("workouts")
      .select("id, title, completed_at, duration_sec, total_volume")
      .eq("user_id", userId)
      .gte("completed_at", sixtyDaysAgoIso)
      .order("completed_at", { ascending: false }),
    admin
      .from("planned_workouts")
      .select("id, scheduled_date, sport, title, reminder_enabled, reminder_time, status")
      .eq("user_id", userId)
      .eq("status", "planned")
      .gte("scheduled_date", todayStr)
      .lte("scheduled_date", plus7Str)
      .order("scheduled_date", { ascending: true }),
    admin
      .from("workouts")
      .select("total_volume")
      .eq("user_id", userId)
      .not("completed_at", "is", null),
  ]);

  const units = String(settingsRes.data?.units ?? "lbs");
  const cumulativeVolume = Math.round(
    (lifetimeWorkoutsRes.data ?? []).reduce(
      (sum, row) => sum + (Number(row.total_volume ?? 0) || 0),
      0
    )
  );
  const volumeEquivalencyHeadline = computeVolumeEquivalencyHeadline(cumulativeVolume, units);
  const prefJson =
    (settingsRes.data?.preferences_json as Record<string, unknown> | null) ?? {};
  const weeklyGoal =
    typeof prefJson.weeklySessionGoal === "number" ? prefJson.weeklySessionGoal : 4;

  const allWorkouts = workoutsRes.data ?? [];
  const thisWeek = allWorkouts.filter(
    (w) => w.completed_at && new Date(w.completed_at).getTime() >= oneWeekAgoMs
  );
  const prevWeek = allWorkouts.filter((w) => {
    if (!w.completed_at) return false;
    const t = new Date(w.completed_at).getTime();
    return t >= twoWeeksAgoMs && t < oneWeekAgoMs;
  });
  const priorBaselineWorkouts = allWorkouts.filter(
    (w) => w.completed_at && new Date(w.completed_at).getTime() < oneWeekAgoMs
  );

  const tonnageThis = Math.round(
    thisWeek.reduce((s, w) => s + Number(w.total_volume ?? 0), 0)
  );
  const tonnagePrev = Math.round(
    prevWeek.reduce((s, w) => s + Number(w.total_volume ?? 0), 0)
  );
  const deltaPct =
    tonnagePrev > 0 ? Math.round(((tonnageThis - tonnagePrev) / tonnagePrev) * 100) : null;

  const thisWeekIds = thisWeek.map((w) => w.id);
  let prCount = 0;
  let workingSetsCount = 0;
  const workoutBestByWorkout = new Map<string, string[]>();
  let strengthGain: {
    avgDeltaPct: number;
    matchedLiftCount: number;
    topMover: { exerciseName: string; deltaPct: number } | null;
  } | null = null;

  if (thisWeekIds.length > 0 && opts.includeLifts) {
    const [exRes, setRes] = await Promise.all([
      admin
        .from("workout_exercises")
        .select("id, workout_id, exercise_id, order_index")
        .eq("user_id", userId)
        .in("workout_id", thisWeekIds)
        .order("order_index", { ascending: true }),
      admin
        .from("workout_sets")
        .select("workout_exercise_id, weight, reps, completed, is_warmup, is_pr")
        .eq("user_id", userId)
        .in("workout_id", thisWeekIds),
    ]);

    const setsByExId = new Map<
      string,
      Array<{ weight: number; reps: number; completed: boolean; is_warmup: boolean; is_pr: boolean }>
    >();
    for (const s of setRes.data ?? []) {
      if (!s.is_warmup && s.completed) {
        workingSetsCount += 1;
        if (s.is_pr) prCount += 1;
      }
      const list = setsByExId.get(s.workout_exercise_id) ?? [];
      list.push({
        weight: Number(s.weight ?? 0),
        reps: Number(s.reps ?? 0),
        completed: Boolean(s.completed),
        is_warmup: Boolean(s.is_warmup),
        is_pr: Boolean(s.is_pr),
      });
      setsByExId.set(s.workout_exercise_id, list);
    }

    const currentBestByEx = new Map<string, number>();
    for (const ex of exRes.data ?? []) {
      const done = (setsByExId.get(ex.id) ?? []).filter(
        (s) => !s.is_warmup && s.completed && s.reps > 0
      );
      if (done.length === 0) continue;
      const best = done.reduce((a, b) => (b.weight * b.reps > a.weight * a.reps ? b : a));
      const arr = workoutBestByWorkout.get(ex.workout_id) ?? [];
      if (arr.length < 3) {
        arr.push(
          `${formatExerciseLabel(ex.exercise_id)}: ${best.weight} ${units} x ${best.reps}`
        );
        workoutBestByWorkout.set(ex.workout_id, arr);
      }

      if (!String(ex.exercise_id).startsWith("mob_") && !String(ex.exercise_id).startsWith("pt_")) {
        let bestE1rm = 0;
        for (const s of done) {
          const e1rm = estimateSetE1rm(s.weight, s.reps);
          if (e1rm > bestE1rm) bestE1rm = e1rm;
        }
        if (bestE1rm > (currentBestByEx.get(ex.exercise_id) ?? 0)) {
          currentBestByEx.set(ex.exercise_id, bestE1rm);
        }
      }
    }

    const priorIds = priorBaselineWorkouts.map((w) => w.id);
    if (currentBestByEx.size > 0 && priorIds.length > 0) {
      const [priorExRes, priorSetRes] = await Promise.all([
        admin
          .from("workout_exercises")
          .select("id, workout_id, exercise_id")
          .eq("user_id", userId)
          .in("workout_id", priorIds)
          .in("exercise_id", Array.from(currentBestByEx.keys())),
        admin
          .from("workout_sets")
          .select("workout_exercise_id, weight, reps, completed, is_warmup")
          .eq("user_id", userId)
          .in("workout_id", priorIds),
      ]);

      const priorSetsByExId = new Map<
        string,
        Array<{ weight: number; reps: number; completed: boolean; is_warmup: boolean }>
      >();
      for (const s of priorSetRes.data ?? []) {
        const list = priorSetsByExId.get(s.workout_exercise_id) ?? [];
        list.push({
          weight: Number(s.weight ?? 0),
          reps: Number(s.reps ?? 0),
          completed: Boolean(s.completed),
          is_warmup: Boolean(s.is_warmup),
        });
        priorSetsByExId.set(s.workout_exercise_id, list);
      }

      const priorExByWorkout = new Map<string, Array<{ id: string; exercise_id: string }>>();
      for (const ex of priorExRes.data ?? []) {
        const list = priorExByWorkout.get(ex.workout_id) ?? [];
        list.push({ id: ex.id, exercise_id: ex.exercise_id });
        priorExByWorkout.set(ex.workout_id, list);
      }

      const baselineBestByEx = new Map<string, number>();
      for (const w of priorBaselineWorkouts) {
        for (const ex of priorExByWorkout.get(w.id) ?? []) {
          if (baselineBestByEx.has(ex.exercise_id)) continue;
          let bestE1rm = 0;
          for (const s of priorSetsByExId.get(ex.id) ?? []) {
            if (s.is_warmup || !s.completed) continue;
            const e1rm = estimateSetE1rm(s.weight, s.reps);
            if (e1rm > bestE1rm) bestE1rm = e1rm;
          }
          if (bestE1rm > 0) baselineBestByEx.set(ex.exercise_id, bestE1rm);
        }
      }

      const matched: Array<{ exerciseName: string; deltaPct: number }> = [];
      let clampedSum = 0;
      for (const [exerciseId, current] of currentBestByEx.entries()) {
        const baseline = baselineBestByEx.get(exerciseId);
        if (!baseline || baseline <= 0) continue;
        const clamped = Math.max(-50, Math.min(50, ((current - baseline) / baseline) * 100));
        clampedSum += clamped;
        matched.push({
          exerciseName: formatExerciseLabel(exerciseId),
          deltaPct: Math.round(clamped * 10) / 10,
        });
      }

      if (matched.length > 0) {
        const gainers = matched
          .filter((m) => m.deltaPct > 0)
          .sort((a, b) => b.deltaPct - a.deltaPct);
        strengthGain = {
          avgDeltaPct: Math.round((clampedSum / matched.length) * 10) / 10,
          matchedLiftCount: matched.length,
          topMover: gainers[0] ?? null,
        };
      }
    }
  }

  let encouragementTitle = "Fresh week ahead";
  let encouragementBody =
    "Everything is primed for a great training week. Pick your next split day in Foundry and build momentum.";

  if (prCount > 0) {
    encouragementTitle = `${prCount} PR set${prCount === 1 ? "" : "s"} locked in this week`;
    encouragementBody =
      "Progressive overload is actively working for you. Recover well and keep chasing steady quality reps.";
  } else if (strengthGain && strengthGain.avgDeltaPct >= 0.5) {
    encouragementTitle = `+${strengthGain.avgDeltaPct}% stronger this week`;
    encouragementBody = `Your estimated 1RM climbed across ${strengthGain.matchedLiftCount} repeated ${
      strengthGain.matchedLiftCount === 1 ? "lift" : "lifts"
    }${
      strengthGain.topMover
        ? `, led by ${strengthGain.topMover.exerciseName} (+${strengthGain.topMover.deltaPct}%)`
        : ""
    }.`;
  } else if (thisWeek.length >= weeklyGoal) {
    encouragementTitle = `Weekly goal hit (${thisWeek.length}/${weeklyGoal} sessions)`;
    encouragementBody =
      "You checked every box this week. That consistency compounds faster than any single heavy session.";
  } else if (thisWeek.length > 0) {
    encouragementTitle = `${thisWeek.length} session${thisWeek.length === 1 ? "" : "s"} banked`;
    encouragementBody =
      "Solid work showing up this week. Schedule your next workout in Foundry so tomorrow's decision is already made.";
  }

  const subject =
    prCount > 0
      ? `Foundry Weekly: ${prCount} PRs + ${thisWeek.length} sessions`
      : strengthGain && strengthGain.avgDeltaPct >= 0.5
      ? `Foundry Weekly: +${strengthGain.avgDeltaPct}% stronger across ${strengthGain.matchedLiftCount} lift${strengthGain.matchedLiftCount === 1 ? "" : "s"}`
      : `Your Foundry Weekly Recap (${thisWeek.length} sessions · ${tonnageThis.toLocaleString()} ${units})`;

  const recentSlices = thisWeek.slice(0, 4);
  const recentHtml =
    opts.includeLifts && recentSlices.length > 0
      ? `<div style="margin:20px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:10px;">Previous Lifts Recap</div>
          ${recentSlices
            .map((w) => {
              const items = workoutBestByWorkout.get(w.id) ?? [];
              const mins = Math.max(1, Math.round(Number(w.duration_sec ?? 0) / 60));
              const dLabel = w.completed_at
                ? new Date(w.completed_at).toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })
                : "";
              return `<div style="margin-bottom:10px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(String(w.title ?? "Workout"))}</div>
                <div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(dLabel)} &middot; ${mins}m &middot; ${Math.round(Number(w.total_volume ?? 0)).toLocaleString()} ${escapeHtml(units)}</div>
                ${
                  items.length > 0
                    ? `<div style="margin-top:8px;font-size:12px;color:#334155;">${items
                        .map((line) => `<div>${escapeHtml(line)}</div>`)
                        .join("")}</div>`
                    : ""
                }
              </div>`;
            })
            .join("")}
        </div>`
      : "";

  const upcomingRows = (plannedRes.data ?? []).slice(0, 5);
  const upcomingHtml =
    opts.includeUpcoming && upcomingRows.length > 0
      ? `<div style="margin:20px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:10px;">On Deck This Week</div>
          ${upcomingRows
            .map(
              (u) =>
                `<div style="padding:10px 14px;margin-bottom:6px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
                  <strong>${escapeHtml(String(u.scheduled_date))}</strong> &mdash; ${escapeHtml(String(u.title))}
                  <span style="color:#64748b;font-size:11px;text-transform:uppercase;"> (${escapeHtml(String(u.sport))}${
                    u.reminder_enabled && u.reminder_time
                      ? ` &middot; Reminder ${escapeHtml(String(u.reminder_time))}`
                      : ""
                  })</span>
                </div>`
            )
            .join("")}
        </div>`
      : "";

  const deltaLabel =
    deltaPct !== null
      ? `${deltaPct >= 0 ? "+" : ""}${deltaPct}% vs last wk`
      : "First tracked week";

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 24px 16px;border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#ea580c;">FOUNDRY TRAINING STUDIO</div>
              <h1 style="margin:6px 0 4px;font-size:22px;color:#0f172a;">Weekly Progress Report</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              <div style="padding:16px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;margin-bottom:20px;">
                <div style="font-size:15px;font-weight:700;color:#0f172a;">${escapeHtml(encouragementTitle)}</div>
                <p style="margin:6px 0 0;font-size:13px;line-height:1.5;color:#334155;">${escapeHtml(encouragementBody)}</p>
              </div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
                <tr>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Sessions</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${thisWeek.length}/${weeklyGoal}</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Tonnage (${escapeHtml(units)})</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${tonnageThis.toLocaleString()}</div>
                    <div style="font-size:11px;color:#059669;">${escapeHtml(deltaLabel)}</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Working Sets</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${workingSetsCount}</div>
                  </td>
                </tr>
              </table>
              ${
                opts.includeLifts && strengthGain
                  ? (() => {
                      const isUp = strengthGain.avgDeltaPct > 0;
                      const isFlat = strengthGain.avgDeltaPct === 0;
                      const bg = isUp ? "#ecfdf5" : isFlat ? "#f8fafc" : "#fffbeb";
                      const border = isUp ? "#a7f3d0" : isFlat ? "#e2e8f0" : "#fde68a";
                      const labelColor = isUp ? "#047857" : isFlat ? "#475569" : "#b45309";
                      const headline = isUp
                        ? `+${strengthGain.avgDeltaPct}% stronger this week`
                        : isFlat
                        ? "Strength held steady (0%)"
                        : `${strengthGain.avgDeltaPct}% vs. prior session (Est. 1RM)`;
                      const detail = `Estimated 1RM across ${strengthGain.matchedLiftCount} repeated ${
                        strengthGain.matchedLiftCount === 1 ? "lift" : "lifts"
                      }${
                        strengthGain.topMover
                          ? ` &middot; Top mover: ${escapeHtml(strengthGain.topMover.exerciseName)} (+${strengthGain.topMover.deltaPct}%)`
                          : ""
                      }`;
                      return `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:${bg};border:1px solid ${border};">
                      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${labelColor};margin-bottom:4px;">Weekly Strength Trend (Est. 1RM)</div>
                      <div style="font-size:15px;font-weight:800;color:#0f172a;">${escapeHtml(headline)}</div>
                      <div style="font-size:12px;color:#475569;margin-top:3px;">${detail}</div>
                    </div>`;
                    })()
                  : ""
              }
              ${
                volumeEquivalencyHeadline
                  ? `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;">
                      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#ea580c;margin-bottom:4px;">Lifetime Tonnage Fun Fact</div>
                      <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(volumeEquivalencyHeadline)}</div>
                      <div style="font-size:11px;color:#64748b;margin-top:3px;">${cumulativeVolume.toLocaleString()} ${escapeHtml(units)} lifted across all logged Foundry sessions.</div>
                    </div>`
                  : ""
              }
              ${recentHtml}
              ${upcomingHtml}
              <div style="text-align:center;margin:26px 0 8px;">
                <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">Open Foundry Studio &rarr;</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#64748b;">
              You opted in to weekly training summaries in Foundry Settings.<br />
              <a href="${escapeHtml(unsubscribeUrl)}" style="color:#475569;text-decoration:underline;">Unsubscribe in 1 click</a> &middot; Bebop Solutions LLC
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines: string[] = [
    "FOUNDRY TRAINING STUDIO — Weekly Progress Report",
    "",
    encouragementTitle,
    encouragementBody,
    "",
    `Sessions: ${thisWeek.length}/${weeklyGoal}`,
    `Tonnage: ${tonnageThis.toLocaleString()} ${units} (${deltaLabel})`,
    `Working Sets: ${workingSetsCount}`,
    ...(opts.includeLifts && strengthGain
      ? [
          `Weekly Strength Trend (Est. 1RM): ${
            strengthGain.avgDeltaPct > 0
              ? `+${strengthGain.avgDeltaPct}% stronger`
              : `${strengthGain.avgDeltaPct}%`
          } across ${strengthGain.matchedLiftCount} repeated lift${strengthGain.matchedLiftCount === 1 ? "" : "s"}${
            strengthGain.topMover
              ? ` (Top mover: ${strengthGain.topMover.exerciseName} +${strengthGain.topMover.deltaPct}%)`
              : ""
          }`,
        ]
      : []),
    ...(volumeEquivalencyHeadline
      ? [
          `Lifetime Tonnage Fun Fact: ${volumeEquivalencyHeadline} (${cumulativeVolume.toLocaleString()} ${units} total)`,
        ]
      : []),
  ];

  if (opts.includeLifts && recentSlices.length > 0) {
    textLines.push("", "PREVIOUS LIFTS RECAP:");
    for (const w of recentSlices) {
      const mins = Math.max(1, Math.round(Number(w.duration_sec ?? 0) / 60));
      textLines.push(
        `- ${String(w.title ?? "Workout")} (${mins}m, ${Math.round(Number(w.total_volume ?? 0)).toLocaleString()} ${units})`
      );
      for (const item of workoutBestByWorkout.get(w.id) ?? []) {
        textLines.push(`  * ${item}`);
      }
    }
  }

  if (opts.includeUpcoming && upcomingRows.length > 0) {
    textLines.push("", "ON DECK THIS WEEK:");
    for (const u of upcomingRows) {
      textLines.push(`- ${String(u.scheduled_date)}: ${String(u.title)} (${String(u.sport)})`);
    }
  }

  textLines.push(
    "",
    `Open Foundry Studio: ${appUrl}`,
    `Unsubscribe in 1 click: ${unsubscribeUrl}`,
    "Bebop Solutions LLC"
  );

  return { subject, html, text: textLines.join("\n") };
}

async function buildWrappedEmailPayload(
  admin: ReturnType<typeof createClient>,
  userId: string,
  period: "monthly" | "annual",
  appUrl: string,
  unsubscribeUrl: string,
  range?: { startIso: string; endIso: string; periodTitle: string }
): Promise<{ subject: string; html: string; text: string }> {
  const now = new Date();
  const defaultDays = period === "monthly" ? 30 : 365;
  const startIso =
    range?.startIso ??
    new Date(now.getTime() - defaultDays * 86400 * 1000).toISOString();
  const endIso = range?.endIso ?? now.toISOString();
  const periodTitle =
    range?.periodTitle ??
    (period === "monthly" ? "Last 30 Days" : `${now.getUTCFullYear()} Training Recap`);

  const [settingsRes, periodWorkoutsRes, lifetimeWorkoutsRes] = await Promise.all([
    admin
      .from("user_settings")
      .select("units")
      .eq("user_id", userId)
      .maybeSingle(),
    admin
      .from("workouts")
      .select("id, title, completed_at, total_volume")
      .eq("user_id", userId)
      .gte("completed_at", startIso)
      .lt("completed_at", endIso)
      .order("completed_at", { ascending: false }),
    admin
      .from("workouts")
      .select("total_volume")
      .eq("user_id", userId)
      .not("completed_at", "is", null),
  ]);

  const units = String(settingsRes.data?.units ?? "lbs");
  const periodWorkouts = periodWorkoutsRes.data ?? [];
  const periodVolume = Math.round(
    periodWorkouts.reduce((sum, w) => sum + (Number(w.total_volume ?? 0) || 0), 0)
  );
  const cumulativeVolume = Math.round(
    (lifetimeWorkoutsRes.data ?? []).reduce(
      (sum, row) => sum + (Number(row.total_volume ?? 0) || 0),
      0
    )
  );
  const lifetimeEquivHeadline = computeVolumeEquivalencyHeadline(cumulativeVolume, units);

  const workoutIds = periodWorkouts.map((w) => String(w.id));
  let workingSets = 0;
  let prCount = 0;
  const topLifts: Array<{ label: string; weight: number; reps: number; est1Rm: number }> = [];

  if (workoutIds.length > 0) {
    const [exRes, setRes] = await Promise.all([
      admin
        .from("workout_exercises")
        .select("id, exercise_id")
        .eq("user_id", userId)
        .in("workout_id", workoutIds),
      admin
        .from("workout_sets")
        .select("workout_exercise_id, weight, reps, completed, is_warmup, is_pr")
        .eq("user_id", userId)
        .in("workout_id", workoutIds)
        .eq("completed", true)
        .eq("is_warmup", false),
    ]);

    const exNameById = new Map<string, string>();
    for (const ex of exRes.data ?? []) {
      exNameById.set(String(ex.id), formatExerciseLabel(String(ex.exercise_id)));
    }

    const bestByExercise = new Map<
      string,
      { label: string; weight: number; reps: number; est1Rm: number }
    >();
    for (const s of setRes.data ?? []) {
      workingSets += 1;
      if (s.is_pr) prCount += 1;
      const weight = Number(s.weight ?? 0);
      const reps = Number(s.reps ?? 0);
      if (reps <= 0) continue;
      const label = exNameById.get(String(s.workout_exercise_id)) ?? "";
      if (!label) continue;
      const est1Rm = weight * (1 + reps / 30);
      const existing = bestByExercise.get(label);
      if (!existing || est1Rm > existing.est1Rm) {
        bestByExercise.set(label, { label, weight, reps, est1Rm });
      }
    }

    topLifts.push(
      ...Array.from(bestByExercise.values())
        .sort((a, b) => b.est1Rm - a.est1Rm)
        .slice(0, 3)
    );
  }

  const labelCap = period === "monthly" ? "Monthly" : "Annual";
  const subject = `Foundry ${labelCap} Wrapped (${periodTitle}): ${periodWorkouts.length} sessions · ${periodVolume.toLocaleString()} ${units}`;

  const topLiftsHtml =
    topLifts.length > 0
      ? `<div style="margin:20px 0;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#475569;margin-bottom:10px;">Top 3 Lifts (${escapeHtml(periodTitle)})</div>
          ${topLifts
            .map(
              (l, idx) =>
                `<div style="padding:10px 14px;margin-bottom:6px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#0f172a;">
                  <strong>#${idx + 1} ${escapeHtml(l.label)}</strong> &mdash; ${l.weight} ${escapeHtml(units)} &times; ${l.reps}
                </div>`
            )
            .join("")}
        </div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 24px 16px;border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#ea580c;">FOUNDRY WRAPPED &middot; ${escapeHtml(labelCap.toUpperCase())}</div>
              <h1 style="margin:6px 0 4px;font-size:22px;color:#0f172a;">${escapeHtml(periodTitle)} Recap</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
                <tr>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Sessions</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${periodWorkouts.length}</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Volume (${escapeHtml(units)})</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${periodVolume.toLocaleString()}</div>
                  </td>
                  <td width="8"></td>
                  <td width="33%" style="padding:12px;background:#f8fafc;border-radius:12px;border:1px solid #e2e8f0;">
                    <div style="font-size:10px;text-transform:uppercase;color:#64748b;">Sets / PRs</div>
                    <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${workingSets} <span style="font-size:13px;color:#ea580c;">(${prCount} PR)</span></div>
                  </td>
                </tr>
              </table>
              ${
                lifetimeEquivHeadline
                  ? `<div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;">
                      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#ea580c;margin-bottom:4px;">Cumulative Lifetime Milestone</div>
                      <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(lifetimeEquivHeadline)}</div>
                      <div style="font-size:11px;color:#64748b;margin-top:3px;">${cumulativeVolume.toLocaleString()} ${escapeHtml(units)} total lifted across all logged Foundry sessions.</div>
                    </div>`
                  : ""
              }
              ${topLiftsHtml}
              <div style="text-align:center;margin:26px 0 8px;">
                <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">Open Foundry Studio &rarr;</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;border-top:1px solid #e2e8f0;text-align:center;font-size:11px;color:#64748b;">
              Included with your Cloud &amp; Watch Sync Pass.<br />
              <a href="${escapeHtml(unsubscribeUrl)}" style="color:#475569;text-decoration:underline;">Unsubscribe in 1 click</a> &middot; Bebop Solutions LLC
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `FOUNDRY ${labelCap.toUpperCase()} WRAPPED — ${periodTitle}`,
    "",
    `Sessions Logged: ${periodWorkouts.length}`,
    `Working Sets: ${workingSets} (${prCount} PRs)`,
    `Period Volume: ${periodVolume.toLocaleString()} ${units}`,
    ...(lifetimeEquivHeadline
      ? [
          `Lifetime Milestone: ${lifetimeEquivHeadline} (${cumulativeVolume.toLocaleString()} ${units} total)`,
        ]
      : []),
    ...(topLifts.length > 0
      ? [
          "",
          "TOP 3 LIFTS:",
          ...topLifts.map((l, idx) => `#${idx + 1} ${l.label}: ${l.weight} ${units} x ${l.reps}`),
        ]
      : []),
    "",
    `Open Foundry Studio: ${appUrl}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    "Bebop Solutions LLC",
  ];

  return { subject, html, text: textLines.join("\n") };
}

function buildReminderEmailPayload(params: {
  title: string;
  scheduledDate: string;
  notes: string;
  exerciseNames: string[];
  appUrl: string;
}): { html: string; text: string } {
  const { title, scheduledDate, notes, exerciseNames, appUrl } = params;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
          <tr>
            <td>
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#ea580c;">FOUNDRY WORKOUT REMINDER</div>
              <h1 style="margin:8px 0 4px;font-size:21px;color:#0f172a;">${escapeHtml(title)}</h1>
              <div style="font-size:12px;color:#64748b;margin-bottom:16px;">Scheduled for today (${escapeHtml(scheduledDate)})</div>
              ${
                notes
                  ? `<div style="padding:12px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#334155;margin-bottom:16px;">${escapeHtml(notes)}</div>`
                  : ""
              }
              ${
                exerciseNames.length > 0
                  ? `<div style="margin-bottom:18px;font-size:13px;color:#334155;">
                      <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#64748b;margin-bottom:6px;">Your Planned Lineup</div>
                      ${exerciseNames.map((n) => `<div style="padding:2px 0;">&bull; ${escapeHtml(n)}</div>`).join("")}
                    </div>`
                  : ""
              }
              <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">Open &amp; Start Workout &rarr;</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `FOUNDRY WORKOUT REMINDER — ${title}`,
    `Scheduled for today (${scheduledDate})`,
    "",
  ];
  if (notes) {
    textLines.push(`Notes: ${notes}`, "");
  }
  if (exerciseNames.length > 0) {
    textLines.push("Your Planned Lineup:");
    for (const n of exerciseNames) textLines.push(`- ${n}`);
    textLines.push("");
  }
  textLines.push(`Open & Start Workout: ${appUrl}`);

  return { html, text: textLines.join("\n") };
}

function buildTrialDay5EmailPayload(params: {
  workoutsCount: number;
  workingSets: number;
  totalVolume: number;
  units: string;
  prCount: number;
  equivalencyHeadline: string | null;
  unlockUrl: string;
  unsubscribeUrl: string;
}): { subject: string; html: string; text: string } {
  const {
    workoutsCount,
    workingSets,
    totalVolume,
    units,
    prCount,
    equivalencyHeadline,
    unlockUrl,
    unsubscribeUrl,
  } = params;

  const subject =
    workoutsCount > 0
      ? `Your first 5 days on Foundry (${workoutsCount} workout${
          workoutsCount === 1 ? "" : "s"
        } logged)`
      : "2 days left in your Foundry 7-day trial — lock in $19.99 once";

  const statsHtml =
    workoutsCount > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:14px 0 18px;border-collapse:separate;border-spacing:8px 0;">
          <tr>
            <td style="width:33%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;text-align:center;">
              <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Workouts</div>
              <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${workoutsCount}</div>
            </td>
            <td style="width:33%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;text-align:center;">
              <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">Working Sets</div>
              <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${workingSets}</div>
            </td>
            <td style="width:33%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;text-align:center;">
              <div style="font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;">${
                prCount > 0 ? "PRs Set" : "Volume"
              }</div>
              <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${
                prCount > 0
                  ? prCount
                  : `${Math.round(totalVolume).toLocaleString()} ${escapeHtml(units)}`
              }</div>
            </td>
          </tr>
        </table>
        ${
          equivalencyHeadline
            ? `<div style="margin:0 0 16px;padding:12px 14px;border-radius:12px;background:#fff7ed;border:1px solid #fed7aa;font-size:13px;color:#9a3412;font-weight:600;">${escapeHtml(
                equivalencyHeadline
              )}</div>`
            : ""
        }`
      : `<div style="margin:12px 0 16px;padding:14px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#334155;line-height:1.5;">
          Your 7-day trial has <strong>2 days remaining</strong>. Open Foundry today to test progressive overload splits, readiness-driven mobility, or prescribed PT tracking before your trial window closes.
        </div>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
          <tr>
            <td>
              <div style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#ea580c;">FOUNDRY · DAY 5 TRIAL RECAP</div>
              <h1 style="margin:8px 0 6px;font-size:21px;color:#0f172a;">Keep your momentum — zero monthly app trap</h1>
              <p style="margin:0 0 8px;font-size:14px;color:#334155;line-height:1.55;">
                ${
                  workoutsCount > 0
                    ? `Nice work during your first 5 days on Foundry. You already put real training data on the board—and your history, plate math, and readiness curve stay 100% yours.`
                    : `You're on Day 5 of your 7-day Foundry trial.`
                }
              </p>
              ${statsHtml}
              <div style="margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;">
                <div style="font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#047857;">FOUNDING MEMBER LAUNCH RATE</div>
                <div style="font-size:15px;font-weight:800;color:#064e3b;margin-top:4px;">Unlock Foundry Forever for $19.99 once <span style="font-weight:500;color:#047857;font-size:13px;">(Reg. $24.99)</span></div>
                <p style="margin:6px 0 0;font-size:13px;color:#065f46;line-height:1.5;">
                  One flat payment owns every strength split, Physical Therapy mode, mobility flow, and offline export forever. Optionally bundle the 1st-month-free Cloud &amp; Watch Sync Pass—or skip sync anytime and keep the app 100% yours.
                </p>
              </div>
              <a href="${escapeHtml(unlockUrl)}" style="display:inline-block;padding:12px 24px;border-radius:12px;background:#ea580c;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">Unlock Lifetime Access ($19.99) &rarr;</a>
              <p style="margin:18px 0 0;font-size:11px;color:#64748b;line-height:1.5;">
                Foundry by Bebop Solutions LLC &middot; Questions? Reply to support@foundrylift.com
                <br />
                <a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b;text-decoration:underline;">Unsubscribe from trial reminders</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    "FOUNDRY — DAY 5 TRIAL RECAP",
    "",
    workoutsCount > 0
      ? `Nice work! Over your first 5 days on Foundry you logged ${workoutsCount} workout(s), ${workingSets} working sets, and ${Math.round(
          totalVolume
        ).toLocaleString()} ${units} of total volume${prCount > 0 ? ` (${prCount} PRs)` : ""}.`
      : "You have 2 days remaining in your 7-day Foundry trial.",
    ...(equivalencyHeadline ? [equivalencyHeadline] : []),
    "",
    "FOUNDING MEMBER RATE: $19.99 ONE-TIME (Reg. $24.99)",
    "Own Foundry offline forever with zero recurring app subscriptions.",
    "",
    `Unlock Lifetime Access: ${unlockUrl}`,
    `Unsubscribe: ${unsubscribeUrl}`,
    "Bebop Solutions LLC",
  ];

  return { subject, html, text: textLines.join("\n") };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const fromEmail =
    Deno.env.get("RESEND_FROM_EMAIL") ?? "Foundry <hello@foundrylift.com>";
  const cronSecret = Deno.env.get("DIGEST_CRON_SECRET") ?? "";
  const publicAppUrl = "https://app.foundrylift.com/";
  const unsubscribeBaseUrl = "https://app.foundrylift.com/unsubscribe";

  // 1-click unsubscribe handler: GET renders confirmation form (prevents link scanners from auto-unsubscribing); POST mutates DB (supports RFC 8058 One-Click)
  const reqUrl = new URL(req.url);
  const unsubToken = reqUrl.searchParams.get("unsubscribe")?.trim() ?? "";
  if (unsubToken) {
    if (!supabaseUrl || !serviceRoleKey) {
      return htmlResponse(
        "<html><body style='font-family:sans-serif;background:#f8fafc;color:#0f172a;padding:40px;'><h2>Invalid unsubscribe link</h2></body></html>",
        400
      );
    }

    if (req.method === "GET") {
      return htmlResponse(
        `<!DOCTYPE html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
          <div style="max-width:440px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;text-align:center;">
            <div style="color:#ea580c;font-size:12px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;">FOUNDRY</div>
            <h1 style="font-size:20px;margin:10px 0;">Confirm Email Unsubscribe</h1>
            <p style="font-size:14px;color:#475569;line-height:1.5;">Click below to stop receiving Foundry weekly recaps and trial reminder emails.</p>
            <form method="POST" action="${escapeHtml(reqUrl.pathname + reqUrl.search)}" style="margin-top:16px;">
              <button type="submit" style="cursor:pointer;border:0;padding:11px 22px;border-radius:10px;background:#ea580c;color:#fff;font-weight:700;font-size:14px;">Confirm Unsubscribe</button>
            </form>
            <a href="${escapeHtml(publicAppUrl)}" style="display:inline-block;margin-top:14px;color:#64748b;text-decoration:underline;font-size:13px;">Cancel and return to Foundry</a>
          </div>
        </body></html>`
      );
    }

    if (req.method === "POST") {
      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      await Promise.all([
        admin
          .from("user_email_preferences")
          .update({
            weekly_digest_enabled: false,
            monthly_wrapped_enabled: false,
            annual_wrapped_enabled: false,
            updated_at: new Date().toISOString(),
          })
          .eq("unsubscribe_token", unsubToken),
        admin
          .from("trial_lifecycle_emails")
          .update({ opted_out: true, updated_at: new Date().toISOString() })
          .eq("unsubscribe_token", unsubToken),
      ]);

      const accept = req.headers.get("accept") ?? "";
      if (accept.includes("text/html")) {
        return htmlResponse(
          `<!DOCTYPE html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
            <div style="max-width:440px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;text-align:center;">
              <div style="color:#ea580c;font-size:12px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;">FOUNDRY</div>
              <h1 style="font-size:20px;margin:10px 0;">Unsubscribed from Weekly Emails</h1>
              <p style="font-size:14px;color:#475569;line-height:1.5;">You will no longer receive Weekly Progress Reports. You can re-enable them anytime in Settings.</p>
              <a href="${escapeHtml(publicAppUrl)}" style="display:inline-block;margin-top:16px;padding:10px 20px;border-radius:10px;background:#ea580c;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">Return to Foundry</a>
            </div>
          </body></html>`
        );
      }
      return jsonResponse({ ok: true, unsubscribed: true });
    }
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const action = String(payload?.action ?? "");

    // Hourly cron dispatcher (digests + scheduled workout email reminders)
    const providedCronSecret = req.headers.get("x-cron-secret") ?? "";
    if (
      action === "run_hourly_dispatch" &&
      cronSecret &&
      constantTimeEqual(providedCronSecret, cronSecret)
    ) {
      if (!resendApiKey) {
        return jsonResponse({
          ok: true,
          skipped: "RESEND_API_KEY not configured",
          digestsSent: 0,
          remindersSent: 0,
        });
      }

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const now = new Date();
      const nowIso = now.toISOString();
      let digestsSent = 0;
      let remindersSent = 0;
      let trialDay5Sent = 0;
      let skipped = 0;
      const errors: string[] = [];

      // 1. Weekly Digests due this hour (Sync Pass gated when billing enforcement active)
      const { data: emailPrefs } = await admin
        .from("user_email_preferences")
        .select("*");

      let monthlyWrappedSent = 0;
      let annualWrappedSent = 0;
      const syncPassCache = new Map<string, boolean>();
      const checkSyncPass = async (uid: string): Promise<boolean> => {
        if (syncPassCache.has(uid)) return syncPassCache.get(uid)!;
        const ok = await hasActiveSyncPassOrEarlyAccess(admin, uid, now);
        syncPassCache.set(uid, ok);
        return ok;
      };

      for (const pref of emailPrefs ?? []) {
        if (!pref.weekly_digest_enabled) continue;
        if (!(await checkSyncPass(String(pref.user_id)))) {
          skipped += 1;
          continue;
        }
        const local = getLocalClock(now, String(pref.timezone ?? ""));
        if (
          local.dayOfWeek !== Number(pref.digest_day_of_week) ||
          local.hour !== Number(pref.digest_hour)
        ) {
          skipped += 1;
          continue;
        }
        if (pref.last_digest_sent_at) {
          const daysSince =
            (now.getTime() - new Date(pref.last_digest_sent_at).getTime()) /
            (86400 * 1000);
          if (daysSince < 6) {
            skipped += 1;
            continue;
          }
        }

        const { data: userRes } = await admin.auth.admin.getUserById(pref.user_id);
        const toEmail = userRes?.user?.email;
        if (!toEmail) {
          skipped += 1;
          continue;
        }

        const unsubUrl = `${unsubscribeBaseUrl}?token=${encodeURIComponent(
          String(pref.unsubscribe_token)
        )}`;
        const digest = await buildUserDigestPayload(
          admin,
          pref.user_id,
          publicAppUrl,
          unsubUrl,
          {
            includeLifts: Boolean(pref.include_lifts),
            includeUpcoming: Boolean(pref.include_upcoming),
          }
        );

        const sent = await sendResendEmail({
          apiKey: resendApiKey,
          from: fromEmail,
          to: toEmail,
          subject: digest.subject,
          html: digest.html,
          text: digest.text,
          headers: {
            "List-Unsubscribe": `<${unsubUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        });
        if (sent.ok) {
          digestsSent += 1;
          await admin
            .from("user_email_preferences")
            .update({ last_digest_sent_at: nowIso, updated_at: nowIso })
            .eq("user_id", pref.user_id);
        } else if (sent.error) {
          errors.push(`digest(${pref.user_id}): ${sent.error}`);
        }
      }

      // 2. Scheduled Workout Email Reminders due today (Sync Pass gated when billing enforcement active)
      const yesterdayYmd = new Date(now.getTime() - 86400 * 1000)
        .toISOString()
        .slice(0, 10);
      const tomorrowYmd = new Date(now.getTime() + 86400 * 1000)
        .toISOString()
        .slice(0, 10);

      const { data: duePlanned } = await admin
        .from("planned_workouts")
        .select(
          "id, user_id, scheduled_date, title, notes, reminder_time, reminder_timezone, workout_snapshot"
        )
        .eq("reminder_enabled", true)
        .is("reminder_sent_at", null)
        .eq("status", "planned")
        .gte("scheduled_date", yesterdayYmd)
        .lte("scheduled_date", tomorrowYmd);

      for (const pw of duePlanned ?? []) {
        if (!(await checkSyncPass(String(pw.user_id)))) {
          skipped += 1;
          continue;
        }
        const local = getLocalClock(
          now,
          String(pw.reminder_timezone ?? "America/Indiana/Indianapolis")
        );
        const targetTime = pw.reminder_time ? String(pw.reminder_time) : "07:00";
        if (local.dateStr !== String(pw.scheduled_date) || local.hmStr < targetTime) {
          continue;
        }
        const { data: userRes } = await admin.auth.admin.getUserById(pw.user_id);
        const toEmail = userRes?.user?.email;
        if (!toEmail) continue;

        const snapExercises = Array.isArray(pw.workout_snapshot?.exercises)
          ? (pw.workout_snapshot.exercises as Array<{ exerciseId?: string }>)
              .slice(0, 8)
              .map((ex) => formatExerciseLabel(String(ex.exerciseId ?? "")))
              .filter(Boolean)
          : [];

        const reminder = buildReminderEmailPayload({
          title: String(pw.title ?? "Scheduled Workout"),
          scheduledDate: String(pw.scheduled_date),
          notes: String(pw.notes ?? ""),
          exerciseNames: snapExercises,
          appUrl: publicAppUrl,
        });

        const sent = await sendResendEmail({
          apiKey: resendApiKey,
          from: fromEmail,
          to: toEmail,
          subject: `Today's Foundry Workout: ${String(pw.title ?? "Scheduled Session")}`,
          html: reminder.html,
          text: reminder.text,
        });
        if (sent.ok) {
          remindersSent += 1;
          await admin
            .from("planned_workouts")
            .update({ reminder_sent_at: nowIso })
            .eq("id", pw.id);
        } else if (sent.error) {
          errors.push(`reminder(${pw.id}): ${sent.error}`);
        }
      }

      // 4. Monthly & Annual Foundry Wrapped Emails (Sync Pass gated)
      for (const pref of emailPrefs ?? []) {
        const uid = String(pref.user_id);
        if (!pref.monthly_wrapped_enabled && !pref.annual_wrapped_enabled) continue;
        if (!(await checkSyncPass(uid))) {
          skipped += 1;
          continue;
        }
        const local = getLocalClock(now, String(pref.timezone ?? ""));
        if (local.dayOfMonth !== 1 || local.hour !== Number(pref.digest_hour ?? 18)) {
          continue;
        }

        const { data: userRes } = await admin.auth.admin.getUserById(uid);
        const toEmail = userRes?.user?.email;
        if (!toEmail) continue;

        const unsubUrl = `${unsubscribeBaseUrl}?token=${encodeURIComponent(
          String(pref.unsubscribe_token)
        )}`;

        if (pref.monthly_wrapped_enabled) {
          const daysSinceMonthly = pref.last_monthly_wrapped_sent_at
            ? (now.getTime() - new Date(String(pref.last_monthly_wrapped_sent_at)).getTime()) /
              (86400 * 1000)
            : 999;
          if (daysSinceMonthly >= 25) {
            const prevMonthStart = new Date(Date.UTC(local.year, local.month - 2, 1));
            const currMonthStart = new Date(Date.UTC(local.year, local.month - 1, 1));
            const monthLabel = prevMonthStart.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            });
            const wrapped = await buildWrappedEmailPayload(
              admin,
              uid,
              "monthly",
              publicAppUrl,
              unsubUrl,
              {
                startIso: prevMonthStart.toISOString(),
                endIso: currMonthStart.toISOString(),
                periodTitle: monthLabel,
              }
            );
            const sent = await sendResendEmail({
              apiKey: resendApiKey,
              from: fromEmail,
              to: toEmail,
              subject: wrapped.subject,
              html: wrapped.html,
              text: wrapped.text,
              headers: {
                "List-Unsubscribe": `<${unsubUrl}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            });
            if (sent.ok) {
              monthlyWrappedSent += 1;
              await admin
                .from("user_email_preferences")
                .update({ last_monthly_wrapped_sent_at: nowIso, updated_at: nowIso })
                .eq("user_id", uid);
            } else if (sent.error) {
              errors.push(`monthly_wrapped(${uid}): ${sent.error}`);
            }
          }
        }

        if (pref.annual_wrapped_enabled && local.month === 1) {
          const daysSinceAnnual = pref.last_annual_wrapped_sent_at
            ? (now.getTime() - new Date(String(pref.last_annual_wrapped_sent_at)).getTime()) /
              (86400 * 1000)
            : 999;
          if (daysSinceAnnual >= 300) {
            const prevYear = local.year - 1;
            const prevYearStart = new Date(Date.UTC(prevYear, 0, 1));
            const currYearStart = new Date(Date.UTC(local.year, 0, 1));
            const wrapped = await buildWrappedEmailPayload(
              admin,
              uid,
              "annual",
              publicAppUrl,
              unsubUrl,
              {
                startIso: prevYearStart.toISOString(),
                endIso: currYearStart.toISOString(),
                periodTitle: `${prevYear} Year in Review`,
              }
            );
            const sent = await sendResendEmail({
              apiKey: resendApiKey,
              from: fromEmail,
              to: toEmail,
              subject: wrapped.subject,
              html: wrapped.html,
              text: wrapped.text,
              headers: {
                "List-Unsubscribe": `<${unsubUrl}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            });
            if (sent.ok) {
              annualWrappedSent += 1;
              await admin
                .from("user_email_preferences")
                .update({ last_annual_wrapped_sent_at: nowIso, updated_at: nowIso })
                .eq("user_id", uid);
            } else if (sent.error) {
              errors.push(`annual_wrapped(${uid}): ${sent.error}`);
            }
          }
        }
      }

      // 3. Day-5 Trial Conversion Emails (108h..156h since signup, unpaid accounts only)
      const candidateUsers: Array<{ id: string; email: string }> = [];
      const { data: rpcCands, error: rpcCandErr } = await admin.rpc(
        "list_day5_trial_candidates",
        { p_min_age_hours: 108, p_max_age_hours: 156 }
      );
      if (!rpcCandErr && Array.isArray(rpcCands)) {
        for (const r of rpcCands as Array<{ user_id?: string; email?: string }>) {
          if (r.user_id && r.email) {
            candidateUsers.push({ id: String(r.user_id), email: String(r.email) });
          }
        }
      } else {
        const minTrialAgeMs = 108 * 3600 * 1000;
        const maxTrialAgeMs = 156 * 3600 * 1000;
        let page = 1;
        while (page <= 10) {
          const { data: usersPage, error: usersErr } = await admin.auth.admin.listUsers({
            page,
            perPage: 1000,
          });
          if (usersErr || !usersPage?.users?.length) break;
          for (const u of usersPage.users) {
            if (!u.email || !u.created_at) continue;
            const ageMs = now.getTime() - new Date(u.created_at).getTime();
            if (ageMs >= minTrialAgeMs && ageMs <= maxTrialAgeMs) {
              candidateUsers.push({ id: u.id, email: u.email });
            }
          }
          if (usersPage.users.length < 1000) break;
          page += 1;
        }
      }

      if (candidateUsers.length > 0) {
        const candidateIds = candidateUsers.map((u) => u.id);
        const [{ data: entRows }, { data: trialEmailRows }] = await Promise.all([
          admin
            .from("user_entitlements")
            .select("user_id, app_unlocked")
            .in("user_id", candidateIds),
          admin
            .from("trial_lifecycle_emails")
            .select("user_id, day5_sent_at, opted_out, unsubscribe_token")
            .in("user_id", candidateIds),
        ]);

        const unlockedSet = new Set(
          (entRows ?? [])
            .filter((r) => Boolean(r.app_unlocked))
            .map((r) => String(r.user_id))
        );
        const trialRowMap = new Map(
          (trialEmailRows ?? []).map((r) => [String(r.user_id), r])
        );

        for (const cand of candidateUsers) {
          if (unlockedSet.has(cand.id)) {
            skipped += 1;
            continue;
          }
          const existingTrialRow = trialRowMap.get(cand.id);
          if (existingTrialRow?.day5_sent_at || existingTrialRow?.opted_out) {
            skipped += 1;
            continue;
          }

          let unsubToken = existingTrialRow?.unsubscribe_token
            ? String(existingTrialRow.unsubscribe_token)
            : "";
          if (!unsubToken) {
            const { data: insertedRow } = await admin
              .from("trial_lifecycle_emails")
              .upsert(
                { user_id: cand.id, updated_at: nowIso },
                { onConflict: "user_id" }
              )
              .select("unsubscribe_token")
              .maybeSingle();
            unsubToken = insertedRow?.unsubscribe_token
              ? String(insertedRow.unsubscribe_token)
              : "";
          }

          const [uSettingsRes, uWorkoutsRes] = await Promise.all([
            admin
              .from("user_settings")
              .select("units")
              .eq("user_id", cand.id)
              .maybeSingle(),
            admin
              .from("workouts")
              .select("id, total_volume, completed_at")
              .eq("user_id", cand.id)
              .not("completed_at", "is", null),
          ]);

          const units = String(uSettingsRes.data?.units ?? "lbs");
          const wRows = uWorkoutsRes.data ?? [];
          const workoutIds = wRows.map((w) => String(w.id));
          let workingSets = 0;
          let prCount = 0;
          if (workoutIds.length > 0) {
            const { data: setRows } = await admin
              .from("workout_sets")
              .select("completed, is_warmup, is_pr")
              .eq("user_id", cand.id)
              .in("workout_id", workoutIds)
              .eq("completed", true)
              .eq("is_warmup", false);
            workingSets = (setRows ?? []).length;
            prCount = (setRows ?? []).filter((s) => Boolean(s.is_pr)).length;
          }

          const totalVolume = wRows.reduce(
            (sum, w) => sum + (Number(w.total_volume ?? 0) || 0),
            0
          );
          const unsubUrl = unsubToken
            ? `${unsubscribeBaseUrl}?token=${encodeURIComponent(unsubToken)}`
            : publicAppUrl;

          const day5Payload = buildTrialDay5EmailPayload({
            workoutsCount: wRows.length,
            workingSets,
            totalVolume,
            units,
            prCount,
            equivalencyHeadline: computeVolumeEquivalencyHeadline(totalVolume, units),
            unlockUrl: `${publicAppUrl}?billing=unlock`,
            unsubscribeUrl: unsubUrl,
          });

          const sent = await sendResendEmail({
            apiKey: resendApiKey,
            from: fromEmail,
            to: cand.email,
            subject: day5Payload.subject,
            html: day5Payload.html,
            text: day5Payload.text,
            headers: unsubToken
              ? {
                  "List-Unsubscribe": `<${unsubUrl}>`,
                  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
                }
              : undefined,
          });

          if (sent.ok) {
            trialDay5Sent += 1;
            await admin
              .from("trial_lifecycle_emails")
              .upsert(
                {
                  user_id: cand.id,
                  day5_sent_at: nowIso,
                  updated_at: nowIso,
                },
                { onConflict: "user_id" }
              );
          } else if (sent.error) {
            errors.push(`trial_day5(${cand.id}): ${sent.error}`);
          }
        }
      }

      return jsonResponse({
        ok: true,
        digestsSent,
        remindersSent,
        trialDay5Sent,
        monthlyWrappedSent,
        annualWrappedSent,
        skipped,
        errors,
      });
    }

    // Authenticated user requests
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const token = authHeader.replace("Bearer ", "").trim();
    const apiKey =
      req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, apiKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token);
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (action === "get_status") {
      const { data: row } = await supabase
        .from("user_email_preferences")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      return jsonResponse({
        configured: Boolean(resendApiKey),
        preferences: row
          ? {
              enabled: Boolean(row.weekly_digest_enabled),
              dayOfWeek: Number(row.digest_day_of_week ?? 0),
              hour: Number(row.digest_hour ?? 18),
              timezone: String(row.timezone ?? "America/Indiana/Indianapolis"),
              includeLifts: Boolean(row.include_lifts ?? true),
              includeRuns: Boolean(row.include_runs ?? true),
              includeUpcoming: Boolean(row.include_upcoming ?? true),
              monthlyWrappedEnabled: Boolean(row.monthly_wrapped_enabled ?? false),
              annualWrappedEnabled: Boolean(row.annual_wrapped_enabled ?? false),
              lastSentAt: row.last_digest_sent_at ?? null,
              updatedAt: row.updated_at,
            }
          : null,
      });
    }

    if (action === "save_preferences") {
      const p = (payload?.preferences as Record<string, unknown> | undefined) ?? {};
      const enablingAnyEmail =
        Boolean(p.enabled) ||
        Boolean(p.monthlyWrappedEnabled) ||
        Boolean(p.annualWrappedEnabled);
      if (enablingAnyEmail && serviceRoleKey) {
        const admin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
          return jsonResponse(
            {
              error: "Cloud & Watch Sync Pass required for automated progress emails.",
              requiresSyncPass: true,
            },
            402
          );
        }
      }

      const day = Math.max(0, Math.min(6, Math.round(Number(p.dayOfWeek ?? 0))));
      const hour = Math.max(0, Math.min(23, Math.round(Number(p.hour ?? 18))));
      const timezone = String(p.timezone ?? "America/Indiana/Indianapolis");

      const { error: upsertErr } = await supabase
        .from("user_email_preferences")
        .upsert({
          user_id: user.id,
          weekly_digest_enabled: Boolean(p.enabled),
          digest_day_of_week: day,
          digest_hour: hour,
          timezone,
          include_lifts: p.includeLifts !== false,
          include_runs: p.includeRuns !== false,
          include_upcoming: p.includeUpcoming !== false,
          monthly_wrapped_enabled: Boolean(p.monthlyWrappedEnabled ?? false),
          annual_wrapped_enabled: Boolean(p.annualWrappedEnabled ?? false),
          updated_at: new Date().toISOString(),
        });

      if (upsertErr) {
        return jsonResponse({ error: upsertErr.message }, 400);
      }
      return jsonResponse({ ok: true });
    }

    if (action === "send_test") {
      if (!resendApiKey) {
        return jsonResponse(
          {
            error:
              "Resend API key is not configured yet. Follow docs/mobile-launch/email-setup.md to set RESEND_API_KEY in Supabase Secrets.",
          },
          400
        );
      }
      if (!user.email) {
        return jsonResponse({ error: "No email address on this account." }, 400);
      }

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          {
            error: "Cloud & Watch Sync Pass required for automated progress emails.",
            requiresSyncPass: true,
          },
          402
        );
      }
      const p = (payload?.preferences as Record<string, unknown> | undefined) ?? {};
      const appUrl = publicAppUrl;

      const { data: prefRow } = await admin
        .from("user_email_preferences")
        .select("unsubscribe_token, last_digest_sent_at")
        .eq("user_id", user.id)
        .maybeSingle();

      if (prefRow?.last_digest_sent_at) {
        const elapsed = Date.now() - new Date(String(prefRow.last_digest_sent_at)).getTime();
        if (Number.isFinite(elapsed) && elapsed < 60_000) {
          return jsonResponse(
            { error: "Please wait 60 seconds before sending another test email." },
            429
          );
        }
      }

      const unsubUrl = prefRow?.unsubscribe_token
        ? `${unsubscribeBaseUrl}?token=${encodeURIComponent(String(prefRow.unsubscribe_token))}`
        : `${appUrl}`;

      const digest = await buildUserDigestPayload(
        admin,
        user.id,
        appUrl,
        unsubUrl,
        {
          includeLifts: p.includeLifts !== false,
          includeUpcoming: p.includeUpcoming !== false,
        }
      );

      const sent = await sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: user.email,
        subject: digest.subject,
        html: digest.html,
        text: digest.text,
        headers: prefRow?.unsubscribe_token
          ? {
              "List-Unsubscribe": `<${unsubUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
      });

      if (!sent.ok) {
        return jsonResponse(
          { error: sent.error ?? "Failed to send test email." },
          400
        );
      }
      return jsonResponse({
        ok: true,
        message: `Weekly progress email sent to ${user.email}.`,
      });
    }

    if (action === "send_test_wrapped") {
      if (!resendApiKey) {
        return jsonResponse({ error: "RESEND_API_KEY is not configured yet." }, 400);
      }
      if (!user.email) {
        return jsonResponse({ error: "No email address on this account." }, 400);
      }
      const period = payload?.period === "annual" ? "annual" : "monthly";
      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      if (!(await hasActiveSyncPassOrEarlyAccess(admin, user.id))) {
        return jsonResponse(
          {
            error: "Cloud & Watch Sync Pass required for automated progress emails.",
            requiresSyncPass: true,
          },
          402
        );
      }
      const appUrl = publicAppUrl;
      const { data: prefRow } = await admin
        .from("user_email_preferences")
        .select("unsubscribe_token, last_monthly_wrapped_sent_at, last_annual_wrapped_sent_at")
        .eq("user_id", user.id)
        .maybeSingle();
      const lastWrapped =
        period === "annual"
          ? prefRow?.last_annual_wrapped_sent_at
          : prefRow?.last_monthly_wrapped_sent_at;
      if (lastWrapped) {
        const elapsed = Date.now() - new Date(String(lastWrapped)).getTime();
        if (Number.isFinite(elapsed) && elapsed < 60_000) {
          return jsonResponse(
            { error: "Please wait 60 seconds before sending another test Wrapped email." },
            429
          );
        }
      }
      const unsubUrl = prefRow?.unsubscribe_token
        ? `${unsubscribeBaseUrl}?token=${encodeURIComponent(String(prefRow.unsubscribe_token))}`
        : appUrl;

      const wrapped = await buildWrappedEmailPayload(
        admin,
        user.id,
        period,
        appUrl,
        unsubUrl
      );
      const sent = await sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: user.email,
        subject: wrapped.subject,
        html: wrapped.html,
        text: wrapped.text,
        headers: prefRow?.unsubscribe_token
          ? {
              "List-Unsubscribe": `<${unsubUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
      });
      if (!sent.ok) {
        return jsonResponse(
          { error: sent.error ?? "Failed to send test Wrapped email." },
          400
        );
      }
      return jsonResponse({
        ok: true,
        message: `${period === "annual" ? "Annual" : "Monthly"} Foundry Wrapped sent to ${user.email}.`,
      });
    }

    if (action === "send_test_day5") {
      if (!resendApiKey) {
        return jsonResponse({ error: "RESEND_API_KEY is not configured yet." }, 400);
      }
      if (!user.email) {
        return jsonResponse({ error: "No email address on this account." }, 400);
      }

      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const appUrl = publicAppUrl;

      const { data: trialPrefRow } = await admin
        .from("trial_lifecycle_emails")
        .select("updated_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (trialPrefRow?.updated_at) {
        const elapsed = Date.now() - new Date(String(trialPrefRow.updated_at)).getTime();
        if (Number.isFinite(elapsed) && elapsed < 60_000) {
          return jsonResponse(
            { error: "Please wait 60 seconds before sending another test trial email." },
            429
          );
        }
      }

      const [uSettingsRes, uWorkoutsRes] = await Promise.all([
        admin.from("user_settings").select("units").eq("user_id", user.id).maybeSingle(),
        admin
          .from("workouts")
          .select("id, total_volume, completed_at")
          .eq("user_id", user.id)
          .not("completed_at", "is", null),
      ]);

      const units = String(uSettingsRes.data?.units ?? "lbs");
      const wRows = uWorkoutsRes.data ?? [];
      const workoutIds = wRows.map((w) => String(w.id));
      let workingSets = 0;
      let prCount = 0;
      if (workoutIds.length > 0) {
        const { data: setRows } = await admin
          .from("workout_sets")
          .select("completed, is_warmup, is_pr")
          .eq("user_id", user.id)
          .in("workout_id", workoutIds)
          .eq("completed", true)
          .eq("is_warmup", false);
        workingSets = (setRows ?? []).length;
        prCount = (setRows ?? []).filter((s) => Boolean(s.is_pr)).length;
      }

      const totalVolume = wRows.reduce(
        (sum, w) => sum + (Number(w.total_volume ?? 0) || 0),
        0
      );
      const day5Payload = buildTrialDay5EmailPayload({
        workoutsCount: wRows.length,
        workingSets,
        totalVolume,
        units,
        prCount,
        equivalencyHeadline: computeVolumeEquivalencyHeadline(totalVolume, units),
        unlockUrl: `${appUrl.replace(/\/$/, "")}/?billing=unlock`,
        unsubscribeUrl: appUrl,
      });

      const sent = await sendResendEmail({
        apiKey: resendApiKey,
        from: fromEmail,
        to: user.email,
        subject: day5Payload.subject,
        html: day5Payload.html,
        text: day5Payload.text,
      });

      if (!sent.ok) {
        return jsonResponse({ error: sent.error ?? "Failed to send test Day-5 email." }, 400);
      }
      return jsonResponse({
        ok: true,
        message: `Day-5 trial recap email sent to ${user.email}.`,
      });
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Weekly digest error" },
      500
    );
  }
});
