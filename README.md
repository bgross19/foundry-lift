# Foundry (`foundry-lift`)

Offline-first **Hybrid Strength & Running** training platform combining periodized gym programming, endurance workout planning, two-way Strava & watch sync, and team coaching in one fast mobile-first PWA and Capacitor app.

## Core Capabilities

- **6 Adaptive Strength Splits + Mobility Flow**: Legs / Push / Pull, Runner Strength (low-DOMS unilateral, posterior chain & calf resilience), Torso / Limbs, Upper / Lower, Full Body, Custom Muscle Picker, and guided Stretching & Mobility routines.
- **109 Built-In Movements & 4 Gym Profiles + Custom**: Commercial Gym, Barbell / School Gym, Home Gym, Body Weight Workout (zero-equipment travel mode), and granular per-equipment toggles, with distinct profile icons and 1-tap switching.
- **Smart Double Progression & 80/20 Effort**: Suggests next-session loads and rep targets from logged history, effort ratings (`Easy`, `1–2 RIR`, `Hard`), dumbbell caps, and optional ephemeral onboarding weight estimation.
- **In-Gym UX & Guided Execution**: Swipeable & hold-to-reorder lineup cards, tap-to-inspect lift form guides & historical snapshots, auto-minimizing completed lifts, superset auto-scroll, 3-second hold countdown timer, barbell plate calculator, auto-warmups, and optional 3-minute Physiological Sigh cooldown.
- **Hybrid Endurance Planning & Watch Sync**: Structured run workout builder (repeats, strides, intervals, pace zones), automatic Strava run matching and structured `.fit` exports, direct Watch Sync via Intervals.icu (Garmin, COROS, Wahoo, Suunto), and leg-aware **Pre-Long-Run** / race-taper strength adaptation.
- **Multi-Activity Consistency & Analytics**: 16-week multi-activity Consistency Heatmap (Lifts, Runs, Mobility with corner-to-corner 2-way splits and 3-color diagonals), anatomical Muscle Readiness Heat Map, searchable History with month jump filters, and customizable Progress KPI cards.
- **Coach Workspace & Team Rosters**: Athlete invite codes, training squads, multi-week hybrid Plan Templates, weekly coaching calendar, RPE/feedback loop, and 14-day unified compliance tracking.
- **Offline-First + Supabase Cloud Sync**: Instant zero-latency local persistence backed by automatic queued sync to Supabase Postgres with strict Row Level Security and one-click JSON/CSV/`.fit` export or full account deletion.

## Architecture & Development

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Vite 8 + `vite-plugin-pwa`
- **Native Shell**: Capacitor (iOS & Android haptics, local notifications, share sheet, deep-link OAuth)
- **Backend**: Supabase Auth, Postgres (RLS), and Deno Edge Functions (`strava-bridge`, `intervals-bridge`, `delete-account`)

```bash
cp .env.example .env.local
npm install
npm test
npm run dev
```

Build commands:

```bash
npm run build        # Web PWA production build
npm run build:mobile # Capacitor mobile bundle
```
