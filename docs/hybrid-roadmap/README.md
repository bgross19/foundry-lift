# Foundry Hybrid Running + Strength Roadmap

Foundry is evolving from an offline-first progressive overload strength tracker into a **hybrid running + strength training platform** built for:
- **Solo runners & hybrid athletes** who want one training calendar where planned runs shape strength volume automatically.
- **1-on-1 running coaches** who want to prescribe both structured run workouts and equipment-aware strength blocks without maintaining separate spreadsheets.
- **XC, Track & marathon training groups** needing group workout distribution with automatic per-athlete pace-zone and home/school/commercial gym adaptation.

---

## Core Wedge: Bidirectional Running ↔ Strength Adaptation
Traditional running calendars focus purely on run splits and watch push, leaving strength as a plain text note (*"30 min core & legs"*). Traditional strength apps track sets, plates, and overload, but ignore a Tuesday track workout or a Sunday 18-miler.

Foundry closes that loop using two-way signals:
1. **Lookahead Calendar Awareness** (`planned_workouts`):
   - **Within 48 hours of a Long Run or Key Track/Tempo workout:** Surfacing a 1-tap `Pre-Long-Run` adaptation that drops lower-body working sets to 2, shifts load `-7.5%`, and biases toward lower-DOMS movements.
   - **Within 7 days of a scheduled Race:** Automatically engaging Taper `Deload` (`-15%` load, 2 working sets across all lifts) with an option to override manually for the day.
2. **Retrospective Activity Fatigue** (`Strava 7d Runs` + completed runs):
   - Adjusts lower-body muscle readiness (quads, hamstrings, glutes, calves) and recommends upper-body or mobility days after high mileage or hard sessions.
3. **Per-Athlete Auto-Resolution**:
   - Every athlete keeps their own **Running Pace Profile** (`Easy`, `Marathon`, `Threshold`, `Interval`, `Repetition`) and **Gym Equipment Profile** (`School`, `Commercial`, `Home`, `Custom`).
   - Prescribing a **Threshold 4 × 1K** workout or **Lower Stability** strength template adapts automatically to each athlete's paces and available equipment.

---

## Phased Delivery Roadmap

### Phase 1A — Hybrid Foundation (Implemented · `004_planned_workouts.sql`)
- **Canonical Run Workout JSON Spec**: Shared tree model (`step` and `repeat` nodes) supporting distance (`mi`, `km`, `m`), time, and open durations alongside Pace Zones, Pace Ranges, HR Zones, HR Ranges, RPE, and Open targets.
- **Training Pace Calculator**: Computes 5 zones from a recent 5K / 10K / Half Marathon / Marathon result (Riegel 15K anchor) or known Threshold pace, with manual per-zone fine-tuning.
- **Dedicated `Plan` Calendar Tab** (visible when Runner Features are enabled): Weekly Mon–Sun strip + list view, quick workout templates, structured step & repeat builder, notes, completion toggling, and Supabase persistence (`public.planned_workouts` with RLS).
- **Client-Side Garmin/Watch `.fit` Workout Export**: Encodes canonical run workouts directly into standard FIT Workout files (`FILE_ID` + `WORKOUT` + `WORKOUT_STEP`) via `@garmin/fitsdk` for USB/watch transfer or compatible training tools.
- **Proactive Strength Adaptation**: 48h Long Run / Key workout suggestion + automatic Race Week Deload in `TrainView`.

### Phase 1B — Cloud Watch Sync via Intervals.icu Bridge (Implemented · `006_intervals_integration.sql`)
- **`intervals-bridge` Supabase Edge Function**: OAuth 2.0 (+ optional personal API key for quick beta onboarding) connecting Foundry to Intervals.icu.
- **1-Tap Watch Calendar Sync**: Converts Foundry's canonical `RunWorkoutNode[]` JSON into Intervals.icu structured workout syntax and syncs scheduled dates directly to connected Garmin, COROS, Wahoo, and Suunto watches without waiting on hardware vendor enterprise queues.
- **Two-Way Activity Completion**: Optionally matches completed run activities back to `planned_workouts` (`status = 'completed'`).

### Phase 2 — Coach Workspace & Team Rosters (Implemented · `005_coach_workspace.sql`)
- **Organization & Roster Data Model** (see `docs/hybrid-roadmap/schema-and-workout-spec.md`):
  - `coach_profiles`: Coach identity, credentials, and bio.
  - `training_groups`: Marathon cohorts, XC/Track squads, and pace pods.
  - `coach_athlete_links`: Explicit athlete opt-in invite workflow with granular revoke controls.
  - `plan_templates`: Multi-week hybrid blocks (e.g., 16-week Marathon + Strength) with relative day offsets (`week_offset`, `day_of_week`).
- **Coach Web Dashboard** (responsive desktop/tablet drawer):
  - Multi-week drag-and-drop calendar + bulk group assignment.
  - Per-workout compliance metrics (planned vs. completed distance/volume, effort ratings, coach-athlete comments).
  - Automatic unit/pace/equipment personalization per athlete on assignment.

### Phase 3 — Official Native Watch APIs & Mobile Launch
- **Business Entity & App Store Compliance**: Form LLC (prerequisite for paid App Store / Play Store distribution and vendor API business verification), paired with Capacitor native builds (`docs/mobile-launch/`).
- **Garmin Connect Developer Program (Starter -> Enterprise Access)**:
  - Deploy `garmin-bridge` Supabase Edge Function using OAuth 2.0 + **Garmin Training API** (direct structured workout push onto user Garmin Connect calendars) + **Activity API** webhooks.
- **COROS API & Native Apple Watch (`WorkoutKit`)**:
  - Add direct Capacitor Swift bridge calling Apple `WorkoutKit` on iOS to schedule structured running intervals natively to Apple Watch with zero third-party approval queue.

---

## Commercial & Pricing Strategy
See [`docs/mobile-launch/business-and-pricing.md`](../mobile-launch/business-and-pricing.md) for operating cost estimates, Foundry Pro / Coach tier pricing, and Stripe + RevenueCat billing architecture.
