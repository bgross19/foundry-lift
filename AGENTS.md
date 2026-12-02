# Foundry (`foundry-lift`) Engineering Conventions

## Tech Stack & Architecture
- **Frontend**: Vite + React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa` (`registerType: 'prompt'`), deployed to GitHub Pages (`https://bgross19.github.io/foundry-lift/`).
- **Backend / Sync**: Offline-first `localStorage` cache backed by Supabase project `wsjwfusjjpxpmtplsasq` (`us-east-1`) and Edge Function `strava-bridge`.
- **Verification**: Always run `npm test` (`vitest run`) and `npm run build` (`tsc -b && vite build`) before opening a PR. Never push directly to `main`; always open a feature branch + PR.

## Mandatory Rule: Release Notes ("What's New") Summary on Every Update
Every user-facing feature, UX improvement, or bug fix PR **MUST** prepend a new entry to `RELEASES` in `src/data/releases.ts` before merging:
1. Bump `version` cleanly (e.g. `'2.4.0'` → `'2.4.1'` for fixes, `'2.5.0'` for new features).
2. Set `date` to the local `YYYY-MM-DD` release date (`America/Indiana/Indianapolis`).
3. Write a concise `title` and **2–6 user-facing bullet strings** in `highlights` explaining what improved in plain language (avoid internal filenames or code jargon).
4. Keep `RELEASES` ordered **newest first** so `LATEST_RELEASE` automatically drives the post-refresh **"What's New"** pop-up modal when returning users update the PWA.
