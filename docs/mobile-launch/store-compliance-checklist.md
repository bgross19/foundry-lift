# App Store & Google Play Compliance Checklist

Use this checklist when completing Store listing questionnaires and third-party API reviews.

---

## 1. Apple App Privacy ("Nutrition Labels")
- **Contact Info -> Email Address**:
  - Collected **only** if user signs up for optional Supabase cloud sync.
  - Purpose: App Functionality (authentication & cross-device backup).
  - Linked to user identity: Yes. Used for tracking: **No**.
- **Health & Fitness -> Fitness / Exercise Data**:
  - Workouts, sets, reps, weights, and recovery estimates synced only if user signs in to Supabase cloud backup.
  - Purpose: App Functionality.
  - Linked to user identity: Yes. Used for tracking: **No**.
- **Starting Weight Estimator Inputs (Gender, Height, Body Weight, Experience)**:
  - **Not Collected** (ephemeral in-memory calculation on device only; never saved locally or transmitted).
- **Diagnostics / Advertising / Analytics**: None collected.

---

## 2. Google Play Data Safety Form
- **Does your app collect or share user data?** Yes (optional Email + User-entered Workout Logs when signed in).
- **Is all user data encrypted in transit?** Yes (HTTPS/TLS via Supabase).
- **Do you provide a way for users to request data deletion?** Yes — in-app via **Settings -> Delete Account & All Data** (permanently deletes cloud DB rows, Strava tokens, and auth user).
- **Data Shared with Third Parties?** No (Strava uploads only occur when the user explicitly connects Strava and triggers/enables activity upload).

---

## 3. App Review Submission Notes
Include these notes for Apple & Google reviewers:
1. **Offline & Demo Access**: Foundry works 100% locally without requiring login (tap **Continue / Skip** on setup). Include a dedicated demo email/password if reviewers wish to test cloud sync.
2. **Guideline 5.1.1(v) Account Deletion**: Reviewers can test permanent in-app account deletion under **Settings -> Supabase Cloud Sync -> Delete Account & All Data**.
3. **Health / Medical Disclaimer**: Foundry provides general strength training and mobility tracking tools and does not provide medical advice.

---

## 4. Strava API Production Review Checklist
Before scaling beyond personal / small friend-group testing on Strava:
1. Verify connected-athlete limit in the Strava API Developer Dashboard (`https://www.strava.com/settings/api`) and request a quota increase when approaching capacity.
2. Ensure **Connect with Strava** button branding (`#FC4C02` official mark) and **Powered by Strava** attribution remain visible wherever Strava data is displayed.
3. Confirm Strava **Authorization Callback Domain** includes both `bgross19.github.io` (web PWA) and the Universal Link / deep-link domain used by native builds.
