# Foundry Native Mobile Launch Guide (iOS & Android via Capacitor)

This folder holds everything needed to package **Foundry** (`foundry-lift`) into native **iOS App Store** and **Google Play Store** builds using **Capacitor** without rewriting the React + TypeScript + Supabase app.

---

## Already Completed Compliance Foundations
The following App Store & Play Store requirements are already implemented in Foundry:
- **In-App Permanent Account Deletion** (Apple Guideline 5.1.1(v)): `Settings -> Delete Account & All Data` backed by Supabase Edge Function `delete-account`.
- **Public Privacy Policy, Terms & Support Pages**: Hosted at `public/privacy.html`, `public/terms.html`, and `public/support.html` (contact `support@foundrylift.com`) and linked directly inside Welcome and Settings.
- **Privacy-First Demographic Estimator**: Ephemeral in-memory calculation in `StartingWeightEstimatorForm.tsx`; personal inputs are never persisted or transmitted.
- **Brand & Trademark Scrub**: Split names, exercise names, protocol labels, and UI copy avoid third-party endorsements, and Strava integration follows "Connect with Strava" / "Powered by Strava" attribution.

---

## Phase 1: Developer Accounts & Tooling Prerequisites
1. **Apple Developer Program** (\$99/year) + Xcode on macOS (enables TestFlight beta testing and App Store release).
2. **Google Play Console** (\$25 one-time) + Android Studio.
   - *Note*: New personal Play Console accounts require a **14-day Closed Test with >= 12 opted-in testers** before Production release is unlocked.

---

## Phase 2: Wrap Foundry with Capacitor (JS/Config Already Wired)
`capacitor.config.ts`, `@capacitor/core`, `@capacitor/cli`, `CAPACITOR_BUILD=true` support in `vite.config.ts`, `npm run build:mobile`, and `npm run cap:sync` are already configured in the repo.

Once **Xcode** and/or **Android Studio** are installed on your Mac, add the native project folders and sync:

```bash
npm install @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npm run cap:sync
```

### Native Icons & Splash Screens
Install `@capacitor/assets` and generate all iOS/Android icons + adaptive foreground/background layers from `public/icon-512.png`:
```bash
npm install -D @capacitor/assets
npx capacitor-assets generate --iconBackgroundColor '#F4F6FA' --splashBackgroundColor '#F4F6FA'
```

---

## Phase 3: Native Capacitor Plugins (Wired in Source Code)
Each module below is already implemented with automatic native Capacitor detection and clean web PWA fallbacks:

| Capability | Existing File | Capacitor Plugin | Status |
|---|---|---|---|
| **Lock-Screen Rest Timers** | `src/lib/notifications.ts` | `@capacitor/local-notifications` | Wired |
| **Tactile Haptics** | `src/lib/audio.ts` | `@capacitor/haptics` | Wired |
| **Keep Screen Awake** | `src/lib/wakeLock.ts` | `@capacitor-community/keep-awake` (+ Web Screen Wake Lock fallback) | Wired |
| **Share `.fit` / CSV / JSON** | `src/lib/format.ts` | `@capacitor/filesystem` + `@capacitor/share` | Wired |
| **Strava OAuth Deep Links** | `src/App.tsx`, `src/lib/nativePlatform.ts` | `@capacitor/browser` + `@capacitor/app` | Wired |

---

## Phase 4: Beta Distribution & Launch
1. **iOS (TestFlight -> App Store)**:
   - Run `npx cap open ios`, set Team + Bundle ID (`com.foundrylift.app`), configure `ITSAppUsesNonExemptEncryption = NO` in `Info.plist`.
   - Archive -> Distribute App -> App Store Connect -> Invite internal/external testers via TestFlight.
2. **Android (Closed Test -> Production)**:
   - Run `npx cap open android`, generate a release keystore (back up safely outside git), build signed `.aab`, and upload to **Closed Testing**.
   - Invite 12+ testers to opt in for 14 continuous days, then apply for Production access.
   - **Automated Play Console CI (`.github/workflows/android-play-console.yml`)**: Builds a signed `app-release.aab` (with Temurin Java 21 + `jarsigner -verify -strict`), archives it as a workflow artifact, and uploads it via `r0adkll/upload-google-play@v1` on manual dispatch or `v*` tag push.
     - Required GitHub Actions secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, and `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (raw or base64 JSON).
     - Play Console prerequisite: Grant the Google Cloud service account **Release manager** (or target track) permissions in **Google Play Console -> Users and permissions**.
     - Keep `release_status: draft` until initial app publishing is live; leave `version_code` / `version_name` blank to default to `android/app/build.gradle`.
3. **Final Pre-Submit**: Complete `docs/mobile-launch/store-compliance-checklist.md`.
4. **Operating Costs, Pricing & Monetization**: See `docs/mobile-launch/business-and-pricing.md` for Model 2 ("Buy Once, Optional Sync Pass": 7-day free trial, $24.99 one-time Foundry v2 unlock with $19.99 Founding Members discount + optional $14.99/yr Cloud & Watch Sync Pass), indie cost math, and RevenueCat + Stripe entitlement architecture.
