# Foundry (`foundry-lift`)

Personal, offline-first strength & hypertrophy gym workout tracker PWA built around structured double-progression and recovery principles.

## Features

- **6 Training Splits**: Legs / Push / Pull (default), Marathon / Runner Strength (low-DOMS single-leg, posterior chain, calves & posture), Torso / Limbs Classic (Legs / Torso / Arms+Calves+Core), Upper / Lower, Full Body, and Custom Muscle Picker, plus an optional **Stretching & Mobility** routine.
- **School Gym & Commercial Gym Profiles**: Defaults to School Gym (barbells, squat rack, dumbbells, adjustable bench, kettlebells, bodyweight, pull-up/dip bars, landmine, bands — zero machines/cables) with 1-tap switching and per-equipment toggles in Settings.
- **Compound vs. Isolation Protocol**: Compounds default to **5–8 reps** with **2:30** rest; Isolations default to **8–12 reps** with **1:15** rest.
- **Smart Double Progression & 80/20 Effort**: Auto-suggests next-session weight/reps based on logged sets and `Easy` / `1–2 RIR` / `Hard` effort ratings.
- **In-Gym Helpers**: Auto-starting rest timer with Web Audio chime, barbell plate calculator, auto warmup sets on compound openers, superset pairing, form cues & persistent personal notes per lift, and optional 3-minute Physiological Sigh cooldown timer.
- **Offline-First + Supabase Cloud Sync**: Instant local logging in the gym with automatic queued sync to Supabase (`user_settings`, `workouts`, `workout_exercises`, `workout_sets`, `exercise_preferences`) protected by strict Row Level Security.

## iPhone Setup (Add to Home Screen)

1. Open the deployed GitHub Pages URL in **Safari** on your iPhone.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open **Foundry** from your Home Screen, go to **Settings**, and sign up / sign in once with your email and password.
4. *(Recommended)* After creating your personal account, disable public sign-ups in your Supabase Auth settings (`Authentication → Sign In / Providers → Allow new users to sign up = OFF`) so only your account can log in.

## Local Development

```bash
cp .env.example .env.local
npm install
npm test
npm run dev
```
