# Foundry Native Mobile Launch Guide (iOS & Android via Capacitor)

This folder holds everything needed to package **Foundry** (`foundry-lift`) into native **iOS App Store** and **Google Play Store** builds using **Capacitor** without rewriting the React + TypeScript + Supabase app.

---

## Already Completed Compliance Foundations
The following App Store & Play Store requirements are already implemented in Foundry:
- **In-App Permanent Account Deletion** (Apple Guideline 5.1.1(v)): `Settings -> Delete Account & All Data` backed by Supabase Edge Function `delete-account`.
- **Public Privacy Policy & Support Pages**: Hosted at `public/privacy.html` and `public/support.html` (`https://bgross19.github.io/foundry-lift/privacy.html` & `support.html`) and linked directly inside Settings.
- **Privacy-First Demographic Estimator**: Ephemeral in-memory calculation in `StartingWeightEstimatorForm.tsx`; personal inputs are never persisted or transmitted.
- **Brand & Trademark Scrub**: Split names, exercise names, protocol labels, and UI copy avoid third-party endorsements, and Strava integration follows "Connect with Strava" / "Powered by Strava" attribution.

---

## Phase 1: Developer Accounts & Tooling Prerequisites
1. **Apple Developer Program** (\$99/year) + Xcode on macOS (enables TestFlight beta testing and App Store release).
2. **Google Play Console** (\$25 one-time) + Android Studio.
   - *Note*: New personal Play Console accounts require a **14-day Closed Test with >= 12 opted-in testers** before Production release is unlocked.

---

## Phase 2: Wrap Foundry with Capacitor
Run from `/Users/bgross/Projects/foundry-lift`:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init Foundry com.foundrylift.app --web-dir dist
npx cap add ios
npx cap add android
```

### Build Configuration (`vite.config.ts`)
Keep `base: '/foundry-lift/'` for GitHub Pages PWA builds, and switch to `base: './'` when building native Capacitor bundles (e.g. via `CAPACITOR_BUILD=true`):
```ts
base: process.env.CAPACITOR_BUILD ? './' : '/foundry-lift/',
```
Sync native builds anytime with:
```bash
CAPACITOR_BUILD=true npm run build && npx cap sync
```

### Native Icons & Splash Screens
Install `@capacitor/assets` and generate all iOS/Android icons + adaptive foreground/background layers from `public/icon-512.png`:
```bash
npm install -D @capacitor/assets
npx capacitor-assets generate --iconBackgroundColor '#F4F6FA' --splashBackgroundColor '#F4F6FA'
```

---

## Phase 3: Native Capacitor Plugins (Drop-In Replacements)
Each web API below already lives behind a clean module boundary so adding Capacitor native calls takes minimal changes while preserving web PWA fallbacks:

| Capability | Existing File | Capacitor Plugin | Notes |
|---|---|---|---|
| **Lock-Screen Rest Timers** | `src/lib/notifications.ts` | `@capacitor/local-notifications` | Enables reliable iOS & Android scheduled notifications at `endsAtMs` even when backgrounded |
| **Tactile Haptics** | `src/lib/audio.ts` | `@capacitor/haptics` | Uses iPhone Taptic Engine cleanly where `navigator.vibrate` is unavailable |
| **Keep Screen Awake** | `src/lib/wakeLock.ts` | `@capacitor-community/keep-awake` | Prevents screen dim reliably inside iOS/Android WebViews |
| **Share `.fit` / CSV / JSON** | `src/views/HistoryView.tsx`, `src/lib/format.ts` | `@capacitor/filesystem` + `@capacitor/share` | Writes temporary export file and opens native OS Share Sheet |
| **Strava OAuth & Password Reset** | `src/App.tsx`, `src/lib/stravaClient.ts` | `@capacitor/browser` + `@capacitor/app` | Opens Strava OAuth in `ASWebAuthenticationSession` / Chrome Custom Tab and handles `foundrylift://auth-callback` deep links |

---

## Phase 4: Beta Distribution & Launch
1. **iOS (TestFlight -> App Store)**:
   - Run `npx cap open ios`, set Team + Bundle ID (`com.foundrylift.app`), configure `ITSAppUsesNonExemptEncryption = NO` in `Info.plist`.
   - Archive -> Distribute App -> App Store Connect -> Invite internal/external testers via TestFlight.
2. **Android (Closed Test -> Production)**:
   - Run `npx cap open android`, generate a release keystore (back up safely outside git), build signed `.aab`, and upload to **Closed Testing**.
   - Invite 12+ testers to opt in for 14 continuous days, then apply for Production access.
3. **Final Pre-Submit**: Complete `docs/mobile-launch/store-compliance-checklist.md`.
4. **Operating Costs, Pricing & Monetization**: See `docs/mobile-launch/business-and-pricing.md` for fixed/variable cost math, Foundry Pro / Coach pricing tiers, and Stripe + RevenueCat billing architecture.
