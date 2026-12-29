import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const APP_BASE_URL = "https://app.foundrylift.com/";
const TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,128}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PT_EXERCISE_DISPLAY: Record<string, { name: string; isHold?: boolean }> = {
  pt_clamshell: { name: "Side-Lying Band Clamshell" },
  pt_monster_walk: { name: "Lateral Band Monster Walk" },
  pt_straight_leg_raise: { name: "Supine Straight Leg Raise" },
  pt_terminal_knee_extension: { name: "Terminal Knee Extension (TKE)" },
  pt_step_down: { name: "Eccentric Single-Leg Step-Down" },
  pt_wall_sit_iso: { name: "Isometric Wall Sit Hold", isHold: true },
  pt_eccentric_heel_drop: { name: "Alfredson Eccentric Heel Drop" },
  pt_ankle_band_4way: { name: "4-Way Banded Ankle Strengthening" },
  pt_shoulder_ext_rotation: { name: "Band Shoulder External Rotation" },
  pt_scapular_wall_slide: { name: "Scapular Wall Slide" },
  pt_prone_ytw: { name: "Prone Y-T-W Scapular Raises" },
  pt_bird_dog: { name: "Quadruped Bird-Dog Stability" },
  pt_glute_bridge_march: { name: "Supine Glute Bridge March" },
  pt_chin_tuck: { name: "Seated Cervical Chin Tuck" },
  mob_90_90_hip: { name: "90/90 Hip Switches", isHold: true },
  mob_worlds_greatest: { name: "World’s Greatest Stretch", isHold: true },
  mob_couch_stretch: { name: "Half-Kneeling Hip Flexor / Couch Stretch", isHold: true },
  mob_hamstring_floss: { name: "Active Hamstring Stretch & Floss", isHold: true },
  mob_pigeon_pose: { name: "Elevated / Floor Pigeon Glute Stretch", isHold: true },
  mob_ankle_wall_mob: { name: "Knee-to-Wall Ankle & Calf Mobility", isHold: true },
  mob_thoracic_open_book: { name: "Thoracic Open-Book Rotations", isHold: true },
  mob_cat_cow_child: { name: "Cat-Cow & Child’s Pose Flow", isHold: true },
  mob_doorway_pec_stretch: { name: "Chest & Anterior Shoulder Opener", isHold: true },
  mob_dead_hang_decompress: { name: "Overhead Reach / Spine Decompression", isHold: true },
};

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatWeekdays(days: unknown): string {
  if (!Array.isArray(days) || days.length === 0) return "Flexible schedule";
  const sorted = Array.from(
    new Set(
      days
        .map((d) => Number(d))
        .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  ).sort((a, b) => a - b);
  if (sorted.length === 7) return "Daily";
  if (sorted.length === 0) return "Flexible schedule";
  return sorted.map((d) => WEEKDAY_NAMES[d]).join(" · ");
}

interface RawPtExercise {
  exerciseId: string;
  exerciseName?: string;
  sets: number;
  reps: number;
  restSec?: number;
  note?: string;
  isHold?: boolean;
}

function resolveExerciseName(item: RawPtExercise): { name: string; isHold: boolean } {
  const known = PT_EXERCISE_DISPLAY[item.exerciseId];
  const name =
    typeof item.exerciseName === "string" && item.exerciseName.trim()
      ? item.exerciseName.trim()
      : known?.name ?? item.exerciseId.replace(/^(pt_|mob_)/, "").replace(/_/g, " ");
  const isHold =
    typeof item.isHold === "boolean"
      ? item.isHold
      : Boolean(known?.isHold) || /\b(hold|stretch|decompress|wall sit|plank)\b/i.test(name);
  return { name, isHold };
}

function buildClinicianLabel(profile: {
  display_name?: string | null;
  credentials?: string | null;
  clinic_name?: string | null;
} | null): {
  displayName: string;
  credentials: string;
  clinicName: string;
  headline: string;
} {
  const displayName = (profile?.display_name ?? "").trim() || "Your Physical Therapist";
  const credentials = (profile?.credentials ?? "").trim();
  const clinicName = (profile?.clinic_name ?? "").trim();
  const nameWithCreds = credentials ? `${displayName}, ${credentials}` : displayName;
  const headline = clinicName ? `${nameWithCreds} · ${clinicName}` : nameWithCreds;
  return { displayName, credentials, clinicName, headline };
}

function buildPtEmailContent(params: {
  clinicianHeadline: string;
  patientName: string;
  programName: string;
  sessionsPerWeek: number;
  durationWeeks: number;
  weekdays: unknown;
  clinicianNotes: string;
  precautions: string;
  exercises: RawPtExercise[];
  shareUrl: string;
}): { subject: string; html: string; text: string } {
  const greetingName = params.patientName.trim() || "there";
  const freqLabel = `${params.sessionsPerWeek}×/week for ${params.durationWeeks} weeks`;
  const daysLabel = formatWeekdays(params.weekdays);

  const exerciseRowsHtml = params.exercises
    .map((ex, idx) => {
      const { name, isHold } = resolveExerciseName(ex);
      const sets = Math.max(1, Math.round(Number(ex.sets) || 3));
      const reps = Math.max(1, Math.round(Number(ex.reps) || 10));
      const dose = isHold ? `${sets} sets × ${reps}s hold` : `${sets} sets × ${reps} reps`;
      const rest = ex.restSec ? ` · ${Math.round(Number(ex.restSec))}s rest` : "";
      const noteHtml = ex.note?.trim()
        ? `<div style="margin-top:4px;font-size:12px;color:#cbd5e1;">Cue: ${escapeHtml(ex.note.trim())}</div>`
        : "";
      return `
        <tr>
          <td style="padding:12px 14px;border-bottom:1px solid #1e293b;vertical-align:top;">
            <div style="font-size:14px;font-weight:700;color:#f8fafc;">${idx + 1}. ${escapeHtml(name)}</div>
            <div style="margin-top:3px;font-size:13px;font-weight:600;color:#34d399;">${escapeHtml(dose)}${escapeHtml(rest)}</div>
            ${noteHtml}
          </td>
        </tr>`;
    })
    .join("");

  const notesBlockHtml = params.clinicianNotes.trim()
    ? `<div style="margin:18px 0 0;padding:12px 14px;border-radius:10px;background:#0f172a;border:1px solid #334155;">
         <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#94a3b8;margin-bottom:4px;">Clinician Notes</div>
         <div style="font-size:13px;line-height:1.5;color:#e2e8f0;">${escapeHtml(params.clinicianNotes.trim())}</div>
       </div>`
    : "";

  const precautionsBlockHtml = params.precautions.trim()
    ? `<div style="margin:14px 0 0;padding:12px 14px;border-radius:10px;background:#451a03;border:1px solid #b45309;">
         <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#fbbf24;margin-bottom:4px;">Precautions</div>
         <div style="font-size:13px;line-height:1.5;color:#fef3c7;">${escapeHtml(params.precautions.trim())}</div>
       </div>`
    : "";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#020617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f8fafc;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#020617;padding:28px 14px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#0f172a;border:1px solid #1e293b;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:24px 24px 18px;background:linear-gradient(135deg,#064e3b 0%,#0f172a 75%);border-bottom:1px solid #1e293b;">
                <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(16,185,129,0.18);color:#34d399;font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;">
                  Prescribed PT Plan
                </div>
                <h1 style="margin:10px 0 4px;font-size:22px;line-height:1.25;color:#ffffff;">${escapeHtml(params.programName)}</h1>
                <div style="font-size:13px;color:#cbd5e1;">From ${escapeHtml(params.clinicianHeadline)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:22px 24px;">
                <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#e2e8f0;">
                  Hi ${escapeHtml(greetingName)},<br />
                  Your personalized Physical Therapy routine is ready on Foundry. Review your prescribed exercises below or open the interactive plan to see form illustrations, guided hold timers, and track progress for your PT.
                </p>

                <div style="margin-bottom:18px;padding:12px 14px;border-radius:10px;background:#1e293b;">
                  <div style="font-size:12px;color:#94a3b8;">Recommended Cadence</div>
                  <div style="margin-top:2px;font-size:14px;font-weight:700;color:#ffffff;">${escapeHtml(freqLabel)} · ${escapeHtml(daysLabel)}</div>
                </div>

                <div style="text-align:center;margin:20px 0 22px;">
                  <a href="${escapeHtml(params.shareUrl)}" style="display:inline-block;padding:14px 26px;border-radius:12px;background:#10b981;color:#022c22;font-size:15px;font-weight:800;text-decoration:none;">
                    Open Interactive Plan &amp; Track Progress
                  </a>
                </div>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#020617;border:1px solid #1e293b;border-radius:12px;overflow:hidden;">
                  ${exerciseRowsHtml}
                </table>

                ${notesBlockHtml}
                ${precautionsBlockHtml}

                <p style="margin:22px 0 0;font-size:11px;line-height:1.5;color:#64748b;">
                  Follow your clinician’s guidance and stop any movement that causes sharp or worsening pain.<br />
                  Foundry by Bebop Solutions LLC · Backup link: <a href="${escapeHtml(params.shareUrl)}" style="color:#94a3b8;">${escapeHtml(params.shareUrl)}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const exerciseTextLines = params.exercises.map((ex, idx) => {
    const { name, isHold } = resolveExerciseName(ex);
    const sets = Math.max(1, Math.round(Number(ex.sets) || 3));
    const reps = Math.max(1, Math.round(Number(ex.reps) || 10));
    const dose = isHold ? `${sets}x${reps}s hold` : `${sets}x${reps} reps`;
    return `${idx + 1}. ${name} — ${dose}${ex.note?.trim() ? ` (${ex.note.trim()})` : ""}`;
  });

  const text = [
    `${params.programName}`,
    `From: ${params.clinicianHeadline}`,
    `Cadence: ${freqLabel} (${daysLabel})`,
    "",
    `Open interactive plan with pose illustrations & timers: ${params.shareUrl}`,
    "",
    "Exercises:",
    ...exerciseTextLines,
    params.clinicianNotes.trim() ? `\nClinician Notes: ${params.clinicianNotes.trim()}` : "",
    params.precautions.trim() ? `\nPrecautions: ${params.precautions.trim()}` : "",
    "\nFollow your clinician's guidance and stop any movement that causes sharp pain.",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject: `${params.clinicianHeadline.split(" · ")[0]} shared your ${params.programName} PT plan on Foundry`,
    html,
    text,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Server configuration incomplete." }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);

  try {
    let action = "";
    let body: Record<string, unknown> = {};

    if (req.method === "GET") {
      const url = new URL(req.url);
      action = url.searchParams.get("action") ?? "preview_pt_plan";
      body = { token: url.searchParams.get("token") ?? "" };
    } else if (req.method === "POST") {
      body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      action = typeof body.action === "string" ? body.action : "";
    } else {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    // 1. Public token-gated PT plan preview (zero sensitive PII exposed)
    if (action === "preview_pt_plan") {
      const token = typeof body.token === "string" ? body.token.trim() : "";
      if (!TOKEN_REGEX.test(token)) {
        return jsonResponse({ error: "Invalid PT plan token." }, 400);
      }

      const { data: rx, error: rxErr } = await admin
        .from("pt_prescriptions")
        .select(
          "id, clinician_id, patient_user_id, program_name, focus_region, sessions_per_week, duration_weeks, weekdays, start_date, clinician_notes, precautions, track_pain_score, exercises, status, expires_at"
        )
        .eq("share_token", token)
        .maybeSingle();

      if (rxErr) throw rxErr;
      if (!rx || rx.status === "revoked") {
        return jsonResponse({ error: "PT plan not found or no longer active." }, 404);
      }
      if (rx.expires_at && new Date(rx.expires_at).getTime() <= Date.now()) {
        return jsonResponse({ error: "This PT plan link has expired." }, 410);
      }

      const { data: profile } = await admin
        .from("coach_profiles")
        .select("display_name, credentials, clinic_name")
        .eq("user_id", rx.clinician_id)
        .maybeSingle();

      const clinician = buildClinicianLabel(profile);
      return jsonResponse({
        prescription: {
          id: rx.id,
          programName: rx.program_name,
          focusRegion: rx.focus_region,
          sessionsPerWeek: Number(rx.sessions_per_week ?? 3),
          durationWeeks: Number(rx.duration_weeks ?? 6),
          weekdays: Array.isArray(rx.weekdays) ? rx.weekdays : [1, 3, 5],
          startDate: String(rx.start_date).slice(0, 10),
          clinicianNotes: rx.clinician_notes ?? "",
          precautions: rx.precautions ?? "",
          trackPainScore: Boolean(rx.track_pain_score),
          exercises: Array.isArray(rx.exercises) ? rx.exercises : [],
          status: rx.status,
          alreadyClaimed: Boolean(rx.patient_user_id),
          expiresAt: rx.expires_at,
          clinician: {
            displayName: clinician.displayName,
            credentials: clinician.credentials,
            clinicName: clinician.clinicName,
          },
        },
      });
    }

    // All remaining actions require an authenticated Supabase JWT
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Authentication required." }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser(jwt);
    if (authErr || !user) {
      return jsonResponse({ error: "Invalid or expired session." }, 401);
    }

    // 2. Clinician emails a PT prescription via Resend
    if (action === "send_pt_plan") {
      const prescriptionId =
        typeof body.prescriptionId === "string" ? body.prescriptionId.trim() : "";
      if (!prescriptionId) {
        return jsonResponse({ error: "prescriptionId is required." }, 400);
      }

      const { data: rx, error: rxErr } = await admin
        .from("pt_prescriptions")
        .select("*")
        .eq("id", prescriptionId)
        .eq("clinician_id", user.id)
        .maybeSingle();
      if (rxErr) throw rxErr;
      if (!rx) {
        return jsonResponse({ error: "PT prescription not found." }, 404);
      }
      if (rx.status === "revoked") {
        return jsonResponse({ error: "Cannot email a revoked prescription." }, 400);
      }
      if (Number(rx.email_send_count ?? 0) >= 5) {
        return jsonResponse(
          { error: "Email limit reached for this prescription (max 5 sends). Share the link directly instead." },
          429
        );
      }
      if (rx.emailed_at) {
        const elapsedMs = Date.now() - new Date(String(rx.emailed_at)).getTime();
        if (Number.isFinite(elapsedMs) && elapsedMs < 60_000) {
          return jsonResponse(
            { error: "Please wait 60 seconds before resending this prescription email." },
            429
          );
        }
      }

      const recipientEmail = String(rx.patient_email ?? "").trim();
      if (!EMAIL_REGEX.test(recipientEmail)) {
        return jsonResponse({ error: "Patient email address is invalid." }, 400);
      }

      const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
      if (!resendApiKey) {
        return jsonResponse({ error: "RESEND_API_KEY is not configured." }, 500);
      }

      const { data: profile } = await admin
        .from("coach_profiles")
        .select("display_name, credentials, clinic_name, contact_email")
        .eq("user_id", user.id)
        .maybeSingle();

      const clinician = buildClinicianLabel(profile);
      const replyTo = EMAIL_REGEX.test((profile?.contact_email ?? "").trim())
        ? profile!.contact_email.trim()
        : EMAIL_REGEX.test(user.email ?? "")
        ? user.email!
        : "support@foundrylift.com";

      const shareUrl = `${APP_BASE_URL}?pt_plan=${encodeURIComponent(rx.share_token)}`;
      const exercises = Array.isArray(rx.exercises) ? (rx.exercises as RawPtExercise[]) : [];
      const emailPayload = buildPtEmailContent({
        clinicianHeadline: clinician.headline,
        patientName: rx.patient_name ?? "",
        programName: rx.program_name,
        sessionsPerWeek: Number(rx.sessions_per_week ?? 3),
        durationWeeks: Number(rx.duration_weeks ?? 6),
        weekdays: rx.weekdays,
        clinicianNotes: rx.clinician_notes ?? "",
        precautions: rx.precautions ?? "",
        exercises,
        shareUrl,
      });

      const fromEmail =
        Deno.env.get("RESEND_FROM_EMAIL") ?? "Foundry <hello@foundrylift.com>";
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [recipientEmail],
          reply_to: replyTo,
          subject: emailPayload.subject,
          html: emailPayload.html,
          text: emailPayload.text,
        }),
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text();
        return jsonResponse({ error: `Email delivery failed: ${errText}` }, 502);
      }

      const nowIso = new Date().toISOString();
      const nextStatus = rx.status === "active" || rx.status === "completed" ? rx.status : "sent";
      const nextCount = Number(rx.email_send_count ?? 0) + 1;

      const { error: updErr } = await admin
        .from("pt_prescriptions")
        .update({
          status: nextStatus,
          emailed_at: nowIso,
          email_send_count: nextCount,
          updated_at: nowIso,
        })
        .eq("id", rx.id)
        .eq("clinician_id", user.id);
      if (updErr) throw updErr;

      return jsonResponse({
        ok: true,
        emailedAt: nowIso,
        emailSendCount: nextCount,
        status: nextStatus,
        shareUrl,
      });
    }

    // 3. Patient claims a PT prescription by token and links back to the clinician
    if (action === "claim_pt_plan") {
      const token = typeof body.token === "string" ? body.token.trim() : "";
      const patientNameInput =
        typeof body.patientName === "string" ? body.patientName.trim() : "";
      if (!TOKEN_REGEX.test(token)) {
        return jsonResponse({ error: "Invalid PT plan token." }, 400);
      }

      const { data: rx, error: rxErr } = await admin
        .from("pt_prescriptions")
        .select("*")
        .eq("share_token", token)
        .maybeSingle();
      if (rxErr) throw rxErr;
      if (!rx || rx.status === "revoked") {
        return jsonResponse({ error: "PT plan not found or revoked." }, 404);
      }
      if (rx.expires_at && new Date(rx.expires_at).getTime() <= Date.now()) {
        return jsonResponse({ error: "This PT plan link has expired." }, 410);
      }
      if (rx.clinician_id === user.id) {
        return jsonResponse({ error: "You cannot claim your own PT prescription." }, 400);
      }
      if (rx.patient_user_id && rx.patient_user_id !== user.id) {
        return jsonResponse({ error: "This PT plan has already been claimed by another patient." }, 409);
      }

      const nowIso = new Date().toISOString();
      const resolvedName =
        patientNameInput ||
        (rx.patient_name ?? "").trim() ||
        (user.email ? user.email.split("@")[0] : "Patient");

      // Prevent resurrecting a clinician-revoked PT link
      if (rx.link_id) {
        const { data: linkedRow } = await admin
          .from("coach_athlete_links")
          .select("id, status")
          .eq("id", rx.link_id)
          .maybeSingle();
        if (linkedRow?.status === "revoked") {
          return jsonResponse(
            { error: "This clinician link has been revoked." },
            410
          );
        }
      }

      // Find or create active PT link between clinician and patient
      const { data: existingLink } = await admin
        .from("coach_athlete_links")
        .select("id")
        .eq("coach_id", rx.clinician_id)
        .eq("athlete_id", user.id)
        .eq("link_type", "pt")
        .eq("status", "active")
        .maybeSingle();

      let linkId = existingLink?.id as string | undefined;
      if (!linkId) {
        const randomCode = `PT-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
        const { data: newLink, error: linkErr } = await admin
          .from("coach_athlete_links")
          .insert({
            coach_id: rx.clinician_id,
            athlete_id: user.id,
            invite_code: randomCode,
            invite_label: rx.program_name,
            athlete_name: resolvedName,
            athlete_email: user.email ?? rx.patient_email ?? "",
            status: "active",
            link_type: "pt",
            access_scope: "pt_patient_free",
            accepted_at: nowIso,
            updated_at: nowIso,
          })
          .select("id")
          .single();
        if (linkErr) throw linkErr;
        linkId = newLink.id;
      }

      const { error: updRxErr } = await admin
        .from("pt_prescriptions")
        .update({
          patient_user_id: user.id,
          patient_name: resolvedName,
          link_id: linkId,
          status: "active",
          claimed_at: rx.claimed_at ?? nowIso,
          updated_at: nowIso,
        })
        .eq("id", rx.id);
      if (updRxErr) throw updRxErr;

      const { data: profile } = await admin
        .from("coach_profiles")
        .select("display_name, credentials, clinic_name")
        .eq("user_id", rx.clinician_id)
        .maybeSingle();
      const clinician = buildClinicianLabel(profile);

      return jsonResponse({
        ok: true,
        linkId,
        prescription: {
          id: rx.id,
          clinicianId: rx.clinician_id,
          programName: rx.program_name,
          focusRegion: rx.focus_region,
          sessionsPerWeek: Number(rx.sessions_per_week ?? 3),
          durationWeeks: Number(rx.duration_weeks ?? 6),
          weekdays: Array.isArray(rx.weekdays) ? rx.weekdays : [1, 3, 5],
          startDate: String(rx.start_date).slice(0, 10),
          clinicianNotes: rx.clinician_notes ?? "",
          precautions: rx.precautions ?? "",
          trackPainScore: Boolean(rx.track_pain_score),
          exercises: Array.isArray(rx.exercises) ? rx.exercises : [],
        },
        clinician: {
          displayName: clinician.displayName,
          credentials: clinician.credentials,
          clinicName: clinician.clinicName,
        },
      });
    }

    // 4. Coach emails an invite link to an athlete
    if (action === "send_coach_invite") {
      const linkId = typeof body.linkId === "string" ? body.linkId.trim() : "";
      const athleteEmail =
        typeof body.athleteEmail === "string" ? body.athleteEmail.trim() : "";
      const athleteName =
        typeof body.athleteName === "string" ? body.athleteName.trim() : "";

      if (!linkId || !EMAIL_REGEX.test(athleteEmail)) {
        return jsonResponse({ error: "Valid linkId and athleteEmail are required." }, 400);
      }

      const { data: link, error: linkErr } = await admin
        .from("coach_athlete_links")
        .select("*")
        .eq("id", linkId)
        .eq("coach_id", user.id)
        .maybeSingle();
      if (linkErr) throw linkErr;
      if (!link || link.status !== "pending") {
        return jsonResponse({ error: "Pending invite not found." }, 404);
      }
      if (link.updated_at && link.athlete_email) {
        const elapsedMs = Date.now() - new Date(String(link.updated_at)).getTime();
        if (Number.isFinite(elapsedMs) && elapsedMs < 60_000) {
          return jsonResponse(
            { error: "Please wait 60 seconds before resending this invite email." },
            429
          );
        }
      }
      const since24hIso = new Date(Date.now() - 24 * 3600_000).toISOString();
      const { count: recentPendingCount } = await admin
        .from("coach_athlete_links")
        .select("id", { count: "exact", head: true })
        .eq("coach_id", user.id)
        .eq("status", "pending")
        .gte("created_at", since24hIso);
      if (Number(recentPendingCount ?? 0) > 30) {
        return jsonResponse(
          { error: "Daily invite limit reached (30 pending invites per 24 hours)." },
          429
        );
      }

      const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
      if (!resendApiKey) {
        return jsonResponse({ error: "RESEND_API_KEY is not configured." }, 500);
      }

      const { data: profile } = await admin
        .from("coach_profiles")
        .select("display_name, organization, contact_email")
        .eq("user_id", user.id)
        .maybeSingle();
      const coachName = (profile?.display_name ?? "").trim() || "Your Coach";
      const org = (profile?.organization ?? "").trim();
      const coachHeadline = org ? `${coachName} (${org})` : coachName;
      const inviteUrl = `${APP_BASE_URL}?coach_invite=${encodeURIComponent(link.invite_code)}`;
      const fromEmail =
        Deno.env.get("RESEND_FROM_EMAIL") ?? "Foundry <hello@foundrylift.com>";
      const replyTo = EMAIL_REGEX.test((profile?.contact_email ?? "").trim())
        ? profile!.contact_email.trim()
        : EMAIL_REGEX.test(user.email ?? "")
        ? user.email!
        : "support@foundrylift.com";

      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [athleteEmail],
          reply_to: replyTo,
          subject: `${coachName} invited you to train together on Foundry`,
          html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px;border:1px solid #1e293b;">
            <h2 style="margin:0 0 8px;color:#ffffff;">Training Invite on Foundry</h2>
            <p style="margin:0 0 18px;font-size:14px;color:#cbd5e1;line-height:1.5;">
              ${escapeHtml(coachHeadline)} invited ${athleteName ? escapeHtml(athleteName) : "you"} to connect on Foundry so they can assign your workouts and track your training progress.
            </p>
            <p style="margin:0 0 20px;text-align:center;">
              <a href="${escapeHtml(inviteUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#e94a27;color:#ffffff;font-weight:700;text-decoration:none;">
                Accept Coach Invite
              </a>
            </p>
            <p style="margin:0;font-size:12px;color:#94a3b8;">
              Invite code: <strong style="color:#f8fafc;">${escapeHtml(link.invite_code)}</strong>
            </p>
          </div>`,
          text: `${coachHeadline} invited you to connect on Foundry.\n\nAccept invite: ${inviteUrl}\nInvite code: ${link.invite_code}`,
        }),
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text();
        return jsonResponse({ error: `Email delivery failed: ${errText}` }, 502);
      }

      await admin
        .from("coach_athlete_links")
        .update({
          athlete_email: athleteEmail,
          athlete_name: athleteName || link.athlete_name || "",
          updated_at: new Date().toISOString(),
        })
        .eq("id", link.id);

      return jsonResponse({ ok: true, inviteUrl });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    return jsonResponse({ error: message }, 500);
  }
});
