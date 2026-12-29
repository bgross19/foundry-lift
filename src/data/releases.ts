export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

/**
 * Ordered newest-first. Every user-facing Foundry PR must prepend a new entry here.
 */
export const RELEASES: ReleaseNote[] = [
  {
    version: '2.48.3',
    date: '2026-12-29',
    title: 'Cleaner TempoHQ Run Card Notes',
    highlights: [
      'Deduplicated repeated TempoHQ note labels (such as "On Your Own · OYO · OYO" and "Routines: Strides Strides:") and preserved multi-line spacing for workout details on Plan cards.',
      'Stopped TempoHQ "OFF" rest days from carrying fake 35-minute Easy Run steps or showing ~0.0 mi subtitles on the Plan tab.',
    ],
  },
  {
    version: '2.48.2',
    date: '2026-12-29',
    title: 'Garmin Watch Branding, Muscle Classification & Superset Rounds',
    highlights: [
      'Prefixed pushed Garmin Connect and Strava workout titles with "Foundry: " (without double-prefixing) and upgraded Garmin-synced Strava strength activities in place instead of creating duplicates.',
      'Reworked inbound Garmin .FIT decoding to infer workout split day and title from decoded muscle groups, mark warmup ramp sets accurately (excluding warmups from volume), detect interleaved supersets, and match planned workouts strictly by Garmin workout ID, title, and exercise overlap.',
      'Compiled contiguous superset pairs into native Garmin WorkoutRepeatStep rounds (with 15s switch rests) and added affected muscle chips plus a 1-tap Split Day / Title reclassifier in History.',
    ],
  },
  {
    version: '2.48.1',
    date: '2026-12-29',
    title: 'Garmin Duplicate Workout & Auto-Sync Fix',
    highlights: [
      'Stopped the nightly 4:00 AM Garmin rolling sync from re-uploading already-synced workouts due to JSON key-order hash mismatches, and made sync hashing canonical across client and server.',
      'Added /workout/{id} and /workout/schedule/{id} delete fallbacks plus automatic rollback on schedule failures so Garmin workout cleanup never leaves duplicate or orphaned entries.',
      'Prevented duplicate planned strength/mobility/PT workouts on the same day with matching day keys when scheduling, moving, or syncing across devices.',
    ],
  },
  {
    version: '2.48.0',
    date: '2026-12-28',
    title: 'Pre-Launch Security, Sync Hardening & Faster Startup',
    highlights: [
      'Cut initial web/mobile JS bundle size by over 1 MB by replacing the full @garmin/fitsdk lookup profile with a slim exercise-name table and lazy-loading ActiveWorkout and secondary modals.',
      'Hardened cloud sync pagination, concurrency locking, quarantine handling, and shared-device local sign-out cleanup alongside Garmin/Strava/wearable OAuth state and server-side security improvements.',
      'Fixed Cycling planned-workout matching and reminders, local-timezone dates across exports and WorkoutKit, CSV formula neutralization, native Legal/Privacy/Support modals, and Cloudflare Worker HSTS/CSP security headers and canonical redirects.',
    ],
  },
  {
    version: '2.47.1',
    date: '2026-12-28',
    title: 'Persistent Train Target Edits Across Cloud Sync',
    highlights: [
      'Fixed an issue where background cloud sync returned a new settings.equipment object reference and silently reset edited target weights/reps on Train back to defaults.',
      'Persisted Today’s Lineup target edits across tab switches via sessionStorage (scoped by date and actual equipment/split signature) and cleared them only on workout start or real lineup/profile changes.',
      'Smoothed inline weight & rep numeric typing (allowing backspacing and decimals without snapping) and ensured Start Scheduled preserves edited target weights.',
    ],
  },
  {
    version: '2.47.0',
    date: '2026-12-28',
    title: 'Editable Train Targets, Muscle-Grouped Lift PRs & Muscle-Scaled Progression',
    highlights: [
      'Added inline target weight and rep/hold editing directly on Today’s Lineup cards in Train (with quick range-preset chips, automatic opener warmup recalculation, and 1-tap Reset) so adjustments flow straight into Start Workout, Schedule, and Garmin sync.',
      'Grouped logged lifts under collapsible muscle-group sections (plus Mobility and Physical Therapy) inside Progress -> Lift Progression & PRs with lift counts, session/PR tags, and auto-expansion while searching.',
      'Upgraded automatic progression to scale by muscle-group tier (+10 lb standard bumps on loaded lower-body compounds, +5 lbs on upper compounds, and +2.5 lb fractional steps on barbell/cable arms & isolations) and surface an actionable target range to shoot for.',
    ],
  },
  {
    version: '2.46.1',
    date: '2026-12-28',
    title: 'Garmin Auto-Sync Deduplication & Rate-Limit Protection',
    highlights: [
      'Fixed a Garmin 429 rate-limit loop caused when Garmin Connect returned no scheduleId field on schedule responses, ensuring workouts already carrying a garminWorkoutId are recognized as synced instead of being re-uploaded on every sync.',
      'Skipped OFF / Rest Day placeholder rows from Garmin sync, added deterministic repeat-mode fallback snapshots for strength workouts, and expanded scheduleId extraction (scheduleId, workoutScheduleId, calendarId, id, or Location header).',
      'Added a 429 circuit breaker in garmin-bridge sync_window/cron_sync_all plus a 30-minute client backoff, 10-minute signature dedup, and 2.5s debounce.',
    ],
  },
  {
    version: '2.46.0',
    date: '2026-12-28',
    title: 'Garmin Watch Completed Lift & Run Result Sync',
    highlights: [
      'Added full inbound Garmin .FIT strength activity decoding in garmin-webhook so completed watch-recorded sets, reps, and weights import straight into History, mark planned lifts Completed, and feed progressive overload.',
      'Synced recent Garmin runs and rides directly into Plan, History, and running leg-fatigue calculations with automatic Strava deduplication so dual-linked athletes never see duplicate sessions.',
      'Added clean Garmin badges and Connect links across Plan and History, plus clarified 1-tap Garmin .FIT export buttons on completed phone-logged lifts.',
    ],
  },
  {
    version: '2.45.0',
    date: '2026-12-28',
    title: 'Garmin Watch Strength Workouts',
    highlights: [
      'Added full STRENGTH_TRAINING workout compilation mapping all 123+ Foundry exercises to Garmin exercise categories, exercise names, set repeat groups, target reps/holds, prescribed weights (kg + POUND/KILOGRAM display unit), and rest timers.',
      'Enabled 1-tap Garmin sync on planned strength cards in Plan and added a Garmin button directly on TrainView pre-workout previews.',
      'Extended the 4-day rolling Garmin auto-sync (both in-app and nightly cron) to automatically push upcoming planned strength workouts.',
    ],
  },
  {
    version: '2.44.0',
    date: '2026-12-28',
    title: 'Automatic 4-Day Rolling Garmin Sync',
    highlights: [
      'Added hands-free rolling 4-day Garmin Connect calendar auto-sync (today through today + 3 days) with smart content-hash diffing so edits automatically replace outdated watch workouts without duplicates.',
      'Automatically unschedules skipped, deleted, or pushed-out workouts from your Garmin Connect calendar.',
      'Added an Auto-push next 4 days toggle and Sync 4 Days Now button inside Settings -> Garmin Connect, plus a nightly pg_cron roll-forward migration (022_garmin_auto_sync.sql).',
    ],
  },
  {
    version: '2.43.2',
    date: '2026-12-28',
    title: 'Cleaner Mobile Workout Cards in Plan',
    highlights: [
      'Reorganized planned workout cards in Plan into a clean 3-row mobile layout so titles, distance, and duration span the full card width instead of wrapping vertically beside the action buttons.',
      'Grouped Edit, Move, and Delete icons cleanly in the top-right corner and moved Complete, RPE, Garmin, Apple Watch, Wahoo, Watch, and .fit controls into a wrapping action bar below the title.',
    ],
  },
  {
    version: '2.43.1',
    date: '2026-12-28',
    title: 'Garmin Training API v2 Workout Sync Fix',
    highlights: [
      'Updated Garmin workout upload payloads to match the official Partner Training API v2 schema (WorkoutStep, WorkoutRepeatStep, durationType, targetValueLow/targetValueHigh, and workoutSourceId).',
      'Added automatic server-side payload normalization and clearer Garmin API error messages instead of generic non-2xx status errors.',
      'Added HTTPS redirect URI fallback for native mobile builds to satisfy Garmin Developer Portal OAuth requirements.',
    ],
  },
  {
    version: '2.43.0',
    date: '2026-12-27',
    title: 'Direct Garmin Connect Watch Sync',
    highlights: [
      'Enabled direct Garmin Connect OAuth 2.0 linking inside Settings once Garmin developer app credentials are saved.',
      'Unlocked 1-tap structured workout scheduling straight to your Garmin Connect calendar from planned runs in Plan.',
      'Deployed automatic completed-run ingestion and one-click disconnect/deregistration support for linked Garmin accounts.',
    ],
  },
  {
    version: '2.42.0',
    date: '2026-12-23',
    title: 'Weekly Strength Gain % & Phone Recap Notification',
    highlights: [
      'Added a Weekly Strength Trend card to the Weekly Progress Email showing your average estimated-1RM (Epley) percentage change across repeated lifts plus your top-moving lift.',
      'Added an optional Weekly Strength Recap phone notification inside Settings (scheduled locally on your chosen day and time — no push server required).',
    ],
  },
  {
    version: '2.41.0',
    date: '2026-12-23',
    title: 'Post-Workout Muscle Readiness Impact',
    highlights: [
      'Added a Muscle Readiness Impact breakdown inside the Session Complete summary and History workout details showing each trained muscle’s exact before-to-after drop (e.g. Quads 100% → 45% -55%) with a depleted readiness bar.',
      'Calculated retroactively across past strength workouts using your pre-workout baseline (including recent sessions and runs) with pure Mobility and PT sessions cleanly excluded.',
    ],
  },
  {
    version: '2.40.7',
    date: '2026-12-23',
    title: 'Android Health Connect Sleep & Recovery Wiring',
    highlights: [
      'Wired and registered the native Android Health Connect bridge so connecting Health Connect prompts for workout write and sleep read permissions.',
      'Connected Health Connect sleep sessions end-to-end into the Train screen, automatically refreshing on launch and resume to surface Deload or Mobility guidance after under-6-hour nights.',
    ],
  },
  {
    version: '2.40.6',
    date: '2026-12-23',
    title: 'Android Health Connect Scope Tightening',
    highlights: [
      'Removed unused heart rate variability and resting heart rate permission requests from Android Health Connect to follow minimum-scope privacy practices.',
      'Clarified Android Health Connect settings copy to focus on workout logging and sleep-based training readiness.',
    ],
  },
  {
    version: '2.40.5',
    date: '2026-12-21',
    title: 'iOS Layout & Native Onboarding Polish',
    highlights: [
      'Fixed iOS input auto-zoom and right-edge clipping when filling out onboarding or account forms inside the native iOS app.',
      'Streamlined onboarding and Settings copy inside native iOS and Android builds to keep account sync and offline tracking clean and straightforward.',
    ],
  },
  {
    version: '2.40.4',
    date: '2026-12-21',
    title: 'Cloud Sync & Background Stability Fix',
    highlights: [
      'Fixed a background sync loop that could repeatedly re-check TempoHQ connection status during an active session.',
      'Stopped automatic background Garmin Connect polling while direct Garmin API approval is pending, keeping cloud sync fast and error-free.',
    ],
  },
  {
    version: '2.40.3',
    date: '2026-12-17',
    title: 'Exercise Form Illustrations & Movement Loop Polish',
    highlights: [
      'Refined 25 movement loops across PT, mobility, and strength exercises for full range of motion, proper biomechanics, and smoother seamless looping.',
      'Upgraded 5 form illustrations (Seated Leg Curl, Barbell Deadlift, Dumbbell Hammer Curl, Active Hamstring Stretch & Floss, and 90/90 Hip Switches) and kept precision lifts cleanly on crisp static illustrations.',
    ],
  },
  {
    version: '2.40.2',
    date: '2026-12-17',
    title: 'Mobile App Store Account & Access Polish',
    highlights: [
      'Streamlined Account & Access settings inside the iOS and Android apps so native builds stay clean and store-compliant while syncing your Foundry account seamlessly across devices.',
      'Removed redundant web/QR phone-install prompts when already running inside the native iOS or Android app.',
    ],
  },
  {
    version: '2.40.1',
    date: '2026-12-17',
    title: 'On-Demand Exercise Movement Previews',
    highlights: [
      'Disabled automatic playback on exercise movement loops so lift detail cards open cleanly on the static form illustration.',
      'Kept full on-demand playback control—tap any exercise preview or the Play Motion pill whenever you want to watch the movement loop.',
    ],
  },
  {
    version: '2.40.0',
    date: '2026-12-17',
    title: 'Native iOS & Android Phone Alerts, Background Rest Timers & Reminder Sync',
    highlights: [
      'Wired native iOS (App Store / TestFlight) and Android (Google Play) notification permissions with live status badges, 1-tap permission requests, and test alert feedback in Settings.',
      'Scheduled rest-timer completion alerts directly with the phone OS so rest chimes and banners fire reliably even when your screen is locked, with +30s and Skip Rest notification actions wired end-to-end.',
      'Added dedicated Android notification channels (Rest Timer Alerts, silent Active Workout Status, and Scheduled Workout Reminders), the Foundry notification icon, and an opt-in Exact Timer Timing control.',
      'Added automatic phone reminder reconciliation across strength, mobility, PT, run, and cycling workouts (including reminder toggles right inside the Run & Cycling workout planner).',
    ],
  },
  {
    version: '2.39.2',
    date: '2026-12-16',
    title: 'FoundryLift.com SEO, Social Preview Card & Search Crawlability',
    highlights: [
      'Added dedicated robots.txt, sitemap.xml, and SoftwareApplication structured metadata for FoundryLift.com.',
      'Generated a 1200x630 social preview card (og-image.png) and tightened page titles and descriptions for search clarity.',
    ],
  },
  {
    version: '2.39.1',
    date: '2026-12-15',
    title: 'Bebop Solutions LLC Links on FoundryLift.com',
    highlights: [
      'Linked Bebop Solutions LLC directly to bebop.solutions across the FoundryLift.com landing page footer and company badge.',
      'Added Bebop Solutions LLC links to the Privacy Policy, Terms of Service, and Support pages.',
    ],
  },
  {
    version: '2.39.0',
    date: '2026-12-13',
    title: 'Pop-Out Hold Timer Dock, Mobility Feel Ratings & Session RPE Tracker',
    highlights: [
      'Added a floating bottom Hold Timer dock whenever a timed hold or stretch is running — matching the Rest Timer drawer with a live clock, progress bar, and an oversized Stop & Log Hold button.',
      'Replaced strength RIR ratings during mobility workouts and drills with intuitive mobility feel feedback (Felt Loose, Good Stretch, Very Tight) while keeping 80/20 lifting effort metrics focused strictly on strength sets.',
      'Added an Overall Session RPE (1–10) tracker to the Finish Workout summary modal, saved to cloud sync, Strava activity summaries, CSV exports, and History inspection/editing.',
    ],
  },
  {
    version: '2.38.0',
    date: '2026-12-13',
    title: 'Shareable Milestone Cards, Day-5 Trial Recap Emails & Updated FoundryLift.com',
    highlights: [
      'Added a 1-tap Shareable Milestone Card generator on the Progress tab (1080×1350 PNG with Dark, Ember, and Light themes) celebrating your Lifetime Weight Moved equivalency, streak, and recent PRs with native Web Share and caption copy.',
      'Added an automated Day-5 Trial Conversion Email in the Resend lifecycle pipeline summarizing workouts, working sets, and volume logged with a 1-click Founding Member unlock link (?billing=unlock) and 1-click unsubscribe.',
      'Upgraded foundrylift.com with Programmed PT highlights, Gift Accounts & Refer-a-Friend breakdowns, expanded FAQ coverage, SEO/OpenGraph tags, plus a complete Founding Member Launch Kit in docs/LAUNCH_KIT.md.',
    ],
  },
  {
    version: '2.37.0',
    date: '2026-12-13',
    title: 'Programmed Physical Therapy (PT) Mode, Rehab Library & Illustrations',
    highlights: [
      'Added an opt-in Programmed Physical Therapy (PT) workout setting in Settings → Training: configure your program name, focus region preset (Knee, Hip & Glute, Ankle & Foot, Shoulder, Low Back & Core, Neck, or Custom), weekly frequency (1×–Daily), duration (1–24 weeks), prescribed sets/reps, and clinician notes.',
      'When enabled, a dedicated PT workout button appears right next to Mobility on Train with live weekly/program adherence tracking and recurring PT scheduling pre-filled to your prescribed frequency and duration.',
      'Added a 14-exercise Physical Therapy library (clamshells, monster walks, straight leg raises, TKEs, eccentric step-downs, wall sit holds, heel drops, 4-way banded ankle drills, shoulder ER, wall slides, prone Y-T-Ws, bird-dogs, bridge marches, and cervical chin tucks) with alternating male/female pose illustrations.',
    ],
  },
  {
    version: '2.36.0',
    date: '2026-12-12',
    title: 'Gift Accounts, Advanced Big-3 Starting Weights & Recurring Deload Schedules',
    highlights: [
      'Added Gift Accounts in Plans & Billing and foundrylift.com: buy a one-time Lifetime Foundry Unlock for a friend with an optional personal note and email delivery (or shareable claim link), plus 1-click gift redemption.',
      'Added Advanced Mode to Onboarding & Settings starting weight setup: enter your Bench Press, Back Squat, and Deadlift weights to estimate every other lift with one tap, plus search and customize individual exercises.',
      'Upgraded Schedule Workout with recurring schedules (Days of the Week or Every Other Day), full multi-lift Split Cycle rotation, and automatic Every-4-Week Deload recovery weeks (-15% load and reduced sets).',
    ],
  },
  {
    version: '2.35.0',
    date: '2026-12-12',
    title: 'Refer a Friend — 3 Months Sync Pass & Stacked 50% Annual Credits',
    highlights: [
      'Added a personal Refer-a-Friend invite link in Plans & Billing and Settings: when a friend joins through your link and unlocks Foundry, they automatically receive 3 months of Cloud & Watch Sync Pass free (90 days on bundle checkout).',
      'Added automatic $7.50 Stripe Customer Credit rewards (50% off Annual Sync Pass) for every referred friend who purchases Foundry — stacking across future years up to 10 rewarded friends (5 full years free).',
    ],
  },
  {
    version: '2.34.0',
    date: '2026-12-12',
    title: 'Optional 1st-Month-Free Sync Pass Bundle & Renewal Reminder',
    highlights: [
      'Added an unchecked opt-in option on Lifetime App Unlock checkout to include your first 30 days of Cloud & Watch Sync Pass free ($0.00 today, then $1.99/mo or $1.00/mo for TempoHQ runners — cancel anytime while keeping Foundry forever).',
      'Added an automated reminder email sent 3 days before your first monthly charge with one-click options to switch to Annual (save 37%) or cancel with zero charge.',
    ],
  },
  {
    version: '2.33.0',
    date: '2026-12-11',
    title: 'TempoHQ One-Click Calendar Sync & 50% Runner Discount',
    highlights: [
      'Added one-click TempoHQ Calendar Sync: connect directly from TempoHQ to import your next 4 weeks of coach-planned runs with baked VDOT pace targets onto your Foundry calendar and keep upcoming workouts synced automatically.',
      'Unlocked automatic 50% off for verified TempoHQ runners across both Lifetime App Unlock ($12.50 one-time) and Sync Pass ($7.50/yr or $1.00/mo forever).',
      'Added a self-serve 1-click "Claim 50% TempoHQ Adjustment" button in Plans & Billing for runners who purchased full price within the last 30 days before linking TempoHQ.',
    ],
  },
  {
    version: '2.32.2',
    date: '2026-12-11',
    title: 'Varied Cumulative Tonnage Celebrations',
    highlights: [
      'Updated the Lifetime Weight Moved comparison banner in Progress so each tier (from bowling balls and Volkswagens up through blue whales and Statues of Liberty) pairs with its own varied celebratory phrase when cycling comparisons.',
      'Mirrored the updated comparison sign-offs into the opt-in Weekly Progress Email digest.',
    ],
  },
  {
    version: '2.32.1',
    date: '2026-12-11',
    title: 'Strava Classic FIT Direct Exercise Matching',
    highlights: [
      'Remapped 49 post-2021 FIT SDK exercise categories and subtypes (including rows, pull-ups, chin-ups, RDLs, lateral raises, band pushdowns, leg extensions, and mobility drills) to classic FIT 20.x IDs so Strava matches every lift directly instead of showing "Not Found".',
      'Expanded custom exercise FIT keyword matching for movements like Back Extension, Good Morning, Chest Press, Hip Abduction/Adduction, Crunches, and Olympic lifts, including fallback resolution from stored exercise IDs.',
    ],
  },
  {
    version: '2.32.0',
    date: '2026-12-11',
    title: 'Standardized Brand Icon, Website Settings, History Filters & Tonnage Fun Facts',
    highlights: [
      'Standardized the signature white-on-red diagonal barbell icon across browser favicons, PWA home screen icons (`192px`, `512px`, `180px`), and all marketing/support pages, plus added a full Pricing & FAQ accordion section to foundrylift.com.',
      'Upgraded Desktop Studio views: Browse Plans now opens a 2-column web catalog with a side-by-side Race Plan Configurator, Settings uses a classic desktop sidebar layout instead of mobile accordions, and Workout History adds Lifts/Runs/Mobility/PRs toggles with a bold "Selected" inspector highlight.',
      'Added a cumulative weight-moved equivalency milestone banner in Progress (e.g. "So far, you\'ve lifted about 22 Volkswagens, nice!") with comparison cycling and included it inside Weekly Progress Emails.',
    ],
  },
  {
    version: '2.31.1',
    date: '2026-12-10',
    title: 'High-Contrast Schedule Button',
    highlights: [
      'Styled the Schedule button next to Start Workout in a high-contrast royal blue (`bg-blue-600`) across desktop and mobile action bars so scheduling stands out clearly against dark and light themes.',
      'Preserved white calendar iconography and bold typography on both desktop Hero and compact mobile action bars for immediate visual contrast.',
    ],
  },
  {
    version: '2.31.0',
    date: '2026-12-10',
    title: 'Desktop Command Center Homepage & Hero Body Readiness Map',
    highlights: [
      'Redesigned the desktop web homepage (`>= 1024px`) with a prominent interactive Anatomical Body Readiness Map positioned right above Start Workout, live muscle hover inspection, and 4 Studio KPIs (Target Readiness, Est. Session, Weekly Rhythm, and Recovery Watch).',
      'Added a synchronized desktop right rail with interactive Target Muscle Readiness bars (hovering highlights that muscle on the hero body map), Scheduled Workouts management, and Last Benchmark progression context while preserving the streamlined mobile layout.',
    ],
  },
  {
    version: '2.30.2',
    date: '2026-12-10',
    title: 'Improved Email Deliverability & One-Click Unsubscribe',
    highlights: [
      'Upgraded Weekly Progress Emails and Workout Reminder emails with plain-text fallbacks, Reply-To support@foundrylift.com, RFC 8058 one-click List-Unsubscribe headers, and high-deliverability light-card HTML styling.',
      'Routed email unsubscribe links through https://app.foundrylift.com/unsubscribe so every link matches the sending domain alongside the new _dmarc.foundrylift.com record.',
    ],
  },
  {
    version: '2.30.1',
    date: '2026-12-10',
    title: 'Desktop Web Lineup Exchange & Delete Buttons',
    highlights: [
      'Replaced horizontal swipe sliders on desktop/laptop web lineup cards with direct Exchange and Delete buttons next to Pin.',
      'Hid desktop card-swipe configuration controls in Train and Settings while preserving touch swipes on phones.',
    ],
  },
  {
    version: '2.30.0',
    date: '2026-12-10',
    title: 'Schedule Workouts, Reminders & Opt-In Weekly Progress Emails',
    highlights: [
      'Added a Schedule button right beside Start Workout in Train so you can assign your exact workout lineup to any date with one click.',
      'Added an optional "Send Reminder Notification?" checkbox with time selection—delivering native mobile local alerts, email reminders, and an in-app Open Workout banner.',
      'Added Opt-In Weekly Progress Emails in Settings with configurable day, delivery hour, timezone, 1-click unsubscribe, and an interactive in-app Email Preview modal.',
    ],
  },
  {
    version: '2.29.0',
    date: '2026-12-10',
    title: 'Desktop Training Studio, Phone PWA Handoff & Web Billing',
    highlights: [
      'Added a persistent left-sidebar Desktop Training Studio on wide screens with multi-column Train, Run, History, and Progress views—plus a Month Calendar view with HTML5 drag-and-drop rescheduling and right-edge weekly mileage summaries.',
      'Expanded Progress into a 12-week hybrid analytics dashboard with Planned vs Strava Running Volume, 5-Zone Pace Intensity splits, 12-week Strength Tonnage, 2-column Lift Progression Explorer, and 1-click CSV export.',
      'Added a local offline SVG QR "Get on Your Phone" PWA install modal and complete Stripe Web Checkout / Customer Portal Edge Functions (`stripe-checkout` + `billing-webhook`, with Early Access remaining free until Stripe secrets are enabled).',
    ],
  },
  {
    version: '2.28.0',
    date: '2026-12-10',
    title: 'Run Tab Upgrade: Race Plans, Weekly Routines & Partner Format',
    highlights: [
      'Renamed the Plan tab to Run and added 8 curated 5K / 10K / Half Marathon / Marathon training plans (Base & Performance levels) with backward Race-Date anchoring, mid-block trimming, Saturday/Sunday long-run placement, and a live Active Race Block banner.',
      'Added an open `foundry-plan/v1` Partner JSON importer so external running coaches, clubs, and future TempoHQ plans preserve attribution while dynamically binding to your live Pace Zones and miles/km unit.',
      'Added 1-tap Copy Previous Week, Saved Weekly Routines, Quick Move / Swap Day controls, Clear Week, and a 6-week Planned vs Strava Block Volume Trend chart.',
    ],
  },
  {
    version: '2.27.0',
    date: '2026-12-10',
    title: 'Garmin Connect Direct Watch Sync Architecture',
    highlights: [
      'Wired full end-to-end Garmin Connect OAuth 2.0 PKCE, Training API v2 workout/calendar scheduling (`garmin-bridge`), and Push/Deregistration webhooks (`garmin-webhook`) ready for one-switch activation upon Garmin API approval.',
      'Added a Garmin Connect integration section in Settings → Runner Features & Watch Sync and a 1-tap Garmin direct workout push button on planned runs in Plan when connected.',
      'Added `supabase/migrations/009_garmin_integration.sql`, Garmin cleanup in `delete-account`, and `docs/mobile-launch/garmin-setup.md`.',
    ],
  },
  {
    version: '2.26.1',
    date: '2026-12-10',
    title: '7-Day Free Trial & Founding Member Launch Pricing',
    highlights: [
      'Expanded the free new-athlete trial window from 3 days to a full 7 days across onboarding, countdown banners, legal Terms, and foundrylift.com.',
      'Set the standard Foundry v2 one-time lifetime unlock to $24.99 and added a single-toggle Founding Members promo ($19.99 one-time via `FOUNDING_MEMBER_PROMO_ENABLED` and `getActiveAppUnlockOffer()`).',
    ],
  },
  {
    version: '2.26.0',
    date: '2026-12-10',
    title: 'Model 2 Pricing: Buy Once, Optional Sync Pass',
    highlights: [
      'Locked in Foundry’s anti-subscription Model 2 pricing on foundrylift.com: start with a 3-day free trial, unlock the complete offline Foundry v2 app for $19.99 one-time, and optionally add a $14.99/yr ($1.99/mo) Cloud & Watch Sync Pass with zero lock-in.',
      'Updated Terms of Service, Help & Support, and mobile launch docs to reflect one-time non-consumable store purchases, optional Sync Pass terms, and Bebop Solutions LLC’s solo-athlete focus.',
      'Added foundational user_entitlements database schema, 7-day offline-grace entitlement resolver, and Early Access pricing guard (billing enforcement kept off while store accounts complete verification).',
    ],
  },
  {
    version: '2.25.1',
    date: '2026-12-09',
    title: 'Streamlined Solo Athlete Focus',
    highlights: [
      'Shelved Coaching & Teams UI behind an internal feature flag so Foundry stays focused on individual strength, mobility, and hybrid athletes (underlying coaching code preserved for future TempoHQ integration).',
      'Updated foundrylift.com showcase sections and metadata to spotlight granular gym equipment profiles and season-aware hybrid running.',
    ],
  },
  {
    version: '2.25.0',
    date: '2026-12-09',
    title: 'Granular Gym Equipment & Saved Gym Profiles',
    highlights: [
      'Split generic Machines into 12 specific machine options (Leg Press, Hack Squat, Leg Extension, Leg Curl, Chest Press, Pec Deck, Lat Pulldown, Row Machine, and more) inside 4 collapsible Settings category dropdowns with 1-tap All/None toggles.',
      'Your Home Gym, Commercial Gym, School Gym, and Body Weight Workout profiles now automatically save and sync your custom equipment tweaks per gym, with a 1-tap Reset Default option anytime.',
    ],
  },
  {
    version: '2.24.1',
    date: '2026-12-09',
    title: 'Display Synced Strava Runs in Plan View',
    highlights: [
      'Synced Strava runs now appear directly on the Plan weekly calendar strip (blue activity dots), weekly mileage total, and chronological run list—even when no planned run was scheduled.',
      'Each unplanned Strava run card shows distance, duration, average pace, heart rate, elevation gain, and a direct View on Strava link.',
    ],
  },
  {
    version: '2.24.0',
    date: '2026-12-09',
    title: 'Sign In with Google',
    highlights: [
      'Added one-tap Continue with Google (PKCE OAuth) across Welcome onboarding, the 3-day trial unlock screen, and Settings -> Cloud Sync.',
      'Onboarding equipment, split, running toggle, and starting weight choices are automatically preserved and synced after Google sign-in on web and Capacitor native builds.',
    ],
  },
  {
    version: '2.23.0',
    date: '2026-12-09',
    title: 'Foundrylift.com Product Showcase & App Subdomain',
    highlights: [
      'Launched a dedicated product showcase site on foundrylift.com matching Foundry’s light/dark design system with an interactive Train/Plan/Progress preview, exercise gallery, and App Store / Google Play coming-soon badges.',
      'Added a Cloudflare Worker router serving the marketing landing page at foundrylift.com and the full offline-first Web App PWA cleanly at app.foundrylift.com.',
    ],
  },
  {
    version: '2.22.3',
    date: '2026-12-09',
    title: 'Connect foundrylift.com Custom Domain',
    highlights: [
      'Bound foundrylift.com as a Cloudflare Workers Custom Domain in wrangler.jsonc with a 301 redirect from www.foundrylift.com to apex.',
      'Enabled Cloudflare Email Routing on foundrylift.com so support@foundrylift.com forwards automatically.',
    ],
  },
  {
    version: '2.22.2',
    date: '2026-12-09',
    title: 'Fix Cloudflare Workers Static Assets Redirect Routing',
    highlights: [
      'Removed public/_redirects whose HTML rewrite rules conflicted with Cloudflare Workers Static Assets and triggered deploy error 100324.',
      'Rely on wrangler.jsonc single-page-application fallback and default clean HTML handling to serve /privacy, /terms, /support, and SPA routes.',
    ],
  },
  {
    version: '2.22.1',
    date: '2026-12-09',
    title: 'Cloudflare Workers Static Assets Deployment Config',
    highlights: [
      'Added root wrangler.jsonc configured for Cloudflare Workers Static Assets with SPA fallback and observability tracing.',
      'Enabled automatic root-path resolution under WORKERS_CI builds alongside Cloudflare Pages and Capacitor targets.',
    ],
  },
  {
    version: '2.22.0',
    date: '2026-12-09',
    title: 'Bebop Solutions LLC Legal Updates & Cloudflare Pages Hosting',
    highlights: [
      'Updated Privacy Policy, Terms of Service, Help & Support, HTML metadata, and in-app footers with Bebop Solutions LLC ownership and copyright notices.',
      'Added Cloudflare Pages root-path build support (build:pages, _headers, _redirects) and portable PWA notification URLs alongside a commercial deployment checklist.',
    ],
  },
  {
    version: '2.21.1',
    date: '2026-12-09',
    title: 'Smarter Weight Progression When Exceeding Rep Caps',
    highlights: [
      'Manually pushing beyond your recommended rep ceiling now earns a weight bump on the next session even if you rate the set effort Hard.',
      'Sessions that hit the exact rep ceiling while feeling Hard now hold cleanly at the top rep target instead of suggesting extra reps.',
    ],
  },
  {
    version: '2.21.0',
    date: '2026-12-08',
    title: 'Readiness-Targeted Mobility Workouts (Least Ready Focus)',
    highlights: [
      'Stretching & Mobility sessions now score and rank drills against your least-ready muscle groups based on recent lifting fatigue and Strava runs, labeling each stretch with the muscles and recovery % it targets.',
      'Train View now displays a Least-Ready Focus banner alongside an ordered Recovery Focus readiness breakdown and body map whenever muscles are fatigued.',
    ],
  },
  {
    version: '2.20.1',
    date: '2026-12-06',
    title: 'Complete Form Illustrations for All 109 Exercises',
    highlights: [
      'Added the remaining 37 minimalist blank-face pose diagrams (cable pulls, curls, core/pallof work, neck flexion, and full bodyweight catalog) so every exercise in Foundry now includes a visual form reference.',
      'All 99 non-mobility diagrams follow strict alternating male and female figure styling and continue respecting your Settings toggle and on-demand device cache.',
    ],
  },
  {
    version: '2.20.0',
    date: '2026-12-05',
    title: '72 Alternating Exercise Form Illustrations & Device Cache Toggle',
    highlights: [
      'Expanded minimalist blank-face exercise reference illustrations to 72 movements (all 10 mobility drills plus 62 strength lifts with alternating male and female figures) across Today’s Lineup, Active Workout cards, Swap/Add pickers, and Lift Details.',
      'Switched exercise image storage to on-demand runtime caching and added an Exercise Form Illustrations toggle in Settings that hides diagrams immediately and clears cached images from your device.',
    ],
  },
  {
    version: '2.19.0',
    date: '2026-12-05',
    title: 'Visual Reference Illustrations for All Mobility Workouts',
    highlights: [
      'Added bespoke minimalist athletic reference illustrations for all 10 Stretching & Mobility movements, cached locally for offline use in any gym or hotel room.',
      'Mobility poses appear inline on Today’s Mobility Flow lineup cards, as quick tappable thumbnails and expandable Cue & Note guides during active sessions, and inside the Lift Detail modal.',
    ],
  },
  {
    version: '2.18.1',
    date: '2026-12-05',
    title: 'Separate Compound & Isolation Set Targets (2 Sets Default for Isolations)',
    highlights: [
      'Isolation lifts now default to 2 working sets while compound lifts keep 3 working sets by default.',
      'Adjust both Compound Sets and Isolation Sets (1–5 sets) independently under Settings → Training Protocol Targets, synced across your devices.',
    ],
  },
  {
    version: '2.18.0',
    date: '2026-12-05',
    title: 'Welcome Experience, 3-Day Free Trial & Pre-Launch Store Hardening',
    highlights: [
      'Redesigned Welcome & onboarding flow: pick your gym equipment, choose whether to incorporate running/hybrid scheduling, set your split, optionally estimate starting weights, then either create a free account right away or Test Free for 3 Days (with sign-up lock screen after 72h).',
      'Extended user preferences (including Running toggle, Pace Zones, Coach Mode, Repeat/Shuffle default lineup mode, and swipe controls) now sync across devices via Supabase.',
      'Pre-launch store compliance hardening: updated account deletion for all Hybrid & Coach tables, added public Terms of Service and support@foundrylift.com contact, aligned Capacitor CLI to v9, and wired native Keep-Awake support.',
    ],
  },
  {
    version: '2.17.1',
    date: '2026-12-05',
    title: 'Default Lineup Mode: Repeat Last Workout or Shuffle New',
    highlights: [
      'New Settings → Workout Experience option to choose whether Today’s Lineup defaults to Repeating Last week’s exact lifts & supersets (with updated weights/reps) or Shuffling fresh variations.',
      'In Repeat Last mode, a Repeating Last badge highlights repeated sessions and tapping Shuffle anytime still lets you rotate to a fresh variation.',
    ],
  },
  {
    version: '2.17.0',
    date: '2026-12-05',
    title: 'Investor-Ready Polish, Interactive Demo Mode & In-Workout Lift Guides',
    highlights: [
      'One-click Interactive Demo Mode (?demo=1 or Settings/Onboarding) preloads 8 weeks of progressive lifts, PRs, Strava runs, 3-activity Consistency Heatmap days, hybrid plan lookahead, and a 3-athlete Coach Workspace without touching your local or cloud data.',
      'In-workout upgrades: tap any lift title for the full Lift Detail guide & history, rate effort directly from auto-minimized completed cards, see an instant All Sets Complete — Finish Workout CTA with PR highlights in Summary, and enjoy a 1-tap Gym Popover in Train.',
      'Faster navigation & insights: interactive tappable data points on Progress charts, Planned vs. Actual run distance badges and a Today button in Plan, filtered History stats strips, direct weight entry in Plate Calculator, and Escape-key / ARIA dialog polish across all modals.',
    ],
  },
  {
    version: '2.16.3',
    date: '2026-12-05',
    title: 'Pre-Launch Reliability, Light Mode & Performance Polish',
    highlights: [
      'Improved reliability across Coach Workspace refreshes, quick gym profile switching, History workout editing, Strava unlink persistence, and starting weight conversions.',
      'Crisper Light Mode contrast on selected Consistency Heatmap squares and the interactive Muscle Heat Map, plus faster in-workout timer and search responsiveness.',
      'Updated app metadata, accessibility controls, and native export handling across mobile and web.',
    ],
  },
  {
    version: '2.16.2',
    date: '2026-12-05',
    title: '3-Second Hold Timer Countdown',
    highlights: [
      'Starting an isometric hold or timed carry now gives a 3-second get-into-position countdown with gentle tick/start sound & haptic cues before counting up.',
      'Includes a Start Now shortcut to begin immediately if you are already set, plus Cancel support without logging an accidental set.',
    ],
  },
  {
    version: '2.16.1',
    date: '2026-12-05',
    title: 'Superset Auto-Scroll to Partner Lift',
    highlights: [
      'Checking off a working set on the first lift in a superset now smoothly scrolls straight down to its partner lift and highlights it in blue.',
      'Keeps your rest timer paused until all partner lifts in the current superset round are completed, even when compound lifts include warmup sets.',
    ],
  },
  {
    version: '2.16.0',
    date: '2026-12-05',
    title: 'Multi-Activity Consistency Heatmap',
    highlights: [
      'Runs (blue) and Mobility routines (amber) now fill your 16-week Consistency calendar in Progress alongside strength Lifts (green).',
      'Completing two activities on the same day slices the calendar square cleanly corner-to-corner with both colors.',
      'Completing all three on one day displays a 3-color diagonal split, with a breakdown of every session when you tap the square.',
    ],
  },
  {
    version: '2.15.1',
    date: '2026-12-05',
    title: 'Distinct Gym Profile Icons',
    highlights: [
      'Assigned distinct icons for School Gym, Commercial Gym, Home Gym, Body Weight Workout, and Custom equipment setups.',
      'Unified gym profile icons across Train’s quick-switch button, Settings presets, Onboarding setup cards, and workout History cards.',
    ],
  },
  {
    version: '2.15.0',
    date: '2026-12-05',
    title: 'Tap-to-Inspect Lift Guides & History',
    highlights: [
      'Tapping any lift in Today’s Lineup now opens a quick-view pop-up with step-by-step instructions on how to perform the movement and your key form cue.',
      'See at-a-glance recent history right inside the pop-up, including when you last performed the lift, weights and reps across sets, all-time bests, and editable setup notes.',
    ],
  },
  {
    version: '2.14.0',
    date: '2026-12-05',
    title: 'Body Weight Travel Gym & Expanded Exercise Library',
    highlights: [
      'Added Body Weight Workout as a selectable gym equipment profile across Settings, Onboarding, and the quick-switch header button in Train.',
      'Expanded the built-in exercise catalog to 109 movements with 18 new zero-equipment bodyweight exercises across legs, push, pull, and core for hotel or travel training.',
    ],
  },
  {
    version: '2.13.0',
    date: '2026-12-04',
    title: 'Smart Strava Run Matching, Searchable History & Deeper Customization',
    highlights: [
      'Planned runs in Plan now automatically match completed Strava runs on the same day, import actual distance, time, pace, heart rate, and elevation, and let you manually link or unlink any run.',
      'Pre-Long-Run tips on Train now combine multiple triggers into a single banner and stay hidden on non-leg days, while restoring the 1-tap Pin staple button on Today’s Lineup cards.',
      'Added full search, month/year jump filters, date ranges, and collapsible months to History so older training logs stay fast to browse.',
      'Flipped the Consistency calendar so Mon–Sun run across the top with your current week at the top, clarified the 30-day 80/20 Effort breakdown on tap, and made Progress cards, weekly goals, auto-minimize, auto-rest, and categorized Settings customizable.',
    ],
  },
  {
    version: '2.12.2',
    date: '2026-12-04',
    title: 'Cleaner Today’s Lineup Cards',
    highlights: [
      'Removed the redundant Pin, Swap, and Remove buttons from Today’s Lineup cards now that customizable swipe gestures handle those actions cleanly.',
      'Lift names and target rows now span the full card width with a subtle Pinned badge on staple exercises.',
    ],
  },
  {
    version: '2.12.1',
    date: '2026-12-04',
    title: 'Swipe Action Color Polish',
    highlights: [
      'Updated the Today’s Lineup Exchange swipe reveal to bright yellow for clear visual separation from the red Remove swipe.',
      'Assigned blue styling to the Pin swipe action so every lineup gesture has its own distinct color cue.',
    ],
  },
  {
    version: '2.12.0',
    date: '2026-12-04',
    title: 'Swipeable Workout Lineup',
    highlights: [
      'Today’s Lineup cards now respond to horizontal swipes: swipe left to exchange an exercise or swipe right to remove it from the workout, with a quick Undo banner.',
      'Added customizable left and right swipe action settings (Exchange, Remove, Pin, or Off) plus a direction flipper right in Today’s Lineup and Settings → Workout Preferences.',
    ],
  },
  {
    version: '2.11.3',
    date: '2026-12-04',
    title: 'Strides Repeat Builder',
    highlights: [
      'Added an Add Strides repeat block to the structured run workout builder, defaulting to 4 × 25s fast strides with a built-in 1:00 recovery jog.',
      'Strides support direct second shorthand (such as 25s) and can be switched to distance reps (defaulting to 100 m) while exporting cleanly to Intervals.icu watch calendars.',
    ],
  },
  {
    version: '2.11.2',
    date: '2026-12-04',
    title: 'Auto-Minimize Completed Lifts',
    highlights: [
      'Lifts in an active workout now automatically collapse into a compact summary card once all working sets are completed, scrolling straight to the next unfinished exercise.',
      'Highlights the next exercise with an Up Next badge and lets you tap any completed lift at any time to expand and edit sets or collapse it back.',
    ],
  },
  {
    version: '2.11.0',
    date: '2026-12-03',
    title: 'Automatic Watch Sync & Native Mobile Foundations',
    highlights: [
      'Added Watch Sync via Intervals.icu in Settings → Runner Features and 1-tap Watch push buttons inside Plan so structured runs automatically sync to linked Garmin, COROS, Wahoo, and Suunto calendars.',
      'Added native Capacitor mobile wrapper foundations (Taptic/Haptics, native local rest notifications, OS Share Sheet exports, deep-link OAuth, and a dedicated mobile build pipeline) alongside a pre-built Garmin Training API compiler.',
      'Your existing GitHub Pages web PWA and Strava workflow continue operating seamlessly.',
    ],
  },
  {
    version: '2.10.0',
    date: '2026-12-03',
    title: 'Coach Workspace, Team Rosters & Hybrid Templates',
    highlights: [
      'Added an opt-in Coach Workspace in Settings (and top Coach header shortcut) with athlete invite codes, training groups/squads, a weekly coaching calendar, and unified 14-day run + strength compliance tracking.',
      'Coaches can prescribe structured running workouts or gym-adaptive strength/mobility sessions to individual athletes or entire squads in one click, and build reusable multi-week hybrid Plan Templates.',
      'Athletes can connect to coaches in Settings → Coaching & Team, launch prescribed strength sessions straight from Plan, and log RPE (1–10) plus session feedback notes for their coach.',
    ],
  },
  {
    version: '2.9.1',
    date: '2026-12-03',
    title: 'Run Distance Input Fix',
    highlights: [
      'Fixed step distance validation in the Run Workout Builder so whole numbers (like 5) and custom decimals (like 13.1 or 26.2) save cleanly without rounding prompts.',
      'Improved empty/partial decimal typing on distance steps while automatically filling sensible defaults when you leave a field blank.',
    ],
  },
  {
    version: '2.9.0',
    date: '2026-12-03',
    title: 'Hybrid Running Plan, Pace Zones & Watch .FIT Export',
    highlights: [
      'When Runner Features are enabled in Settings, a new Plan tab opens a weekly hybrid training calendar alongside a structured Run Workout Builder with Warmup, Repeat blocks (e.g. 6×800m or 4×1K), Pace/HR/RPE targets, and notes.',
      'Added a Training Pace Zones calculator that builds 5 zones (Easy, Marathon, Threshold, Interval, Repetition) from a recent race time or threshold pace, with manual fine-tuning.',
      'Download any planned running workout as a standard binary .fit Workout file compatible with GPS watches and training apps.',
      'Hybrid strength lookahead automatically detects upcoming Long Runs / Key sessions within 48h (1-tap Pre-Long-Run suggestion) and Races within 7 days (automatic Taper Deload with 1-tap override).',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-03',
    title: 'Optional Runner Features in Settings',
    highlights: [
      'Running-specific tools (Pre-Long-Run session mode, Runner / Marathon Strength split, and Strava 7-day run leg recovery) are now an optional Runner Features toggle in Settings so non-runners get a cleaner, focused lifting experience.',
      'Runners can turn Runner Features on anytime in Settings (existing users already on the Runner split or Pre-Long-Run mode stay enabled automatically).',
      'Strava workout uploads continue working for all lifters whether Runner Features are on or off.',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-03',
    title: 'Account Controls, Privacy Policy & Clean Branding',
    highlights: [
      'Added permanent Delete Account & All Data controls directly inside Settings for full cloud account cleanup.',
      'Added public Privacy Policy and Help & Support pages linked inside Settings, plus updated Strava attribution.',
      'Renamed training split labels cleanly (Torso / Limbs Classic) and removed third-party references across the app.',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-03',
    title: 'Starting Weight Estimator (Privacy-First)',
    highlights: [
      'Added an optional setup step (and Settings tool) that uses gender, height, weight, and weightlifting experience once in memory to estimate safe starting weights across barbells, dumbbells, and machines.',
      'Your personal info is never saved locally or sent anywhere — you can skip anytime, and only the estimated gym starting loads are remembered.',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-03',
    title: 'Light Mode Default, Mobility Flow & Dumbbell Clarity',
    highlights: [
      'Light Mode is now the default appearance (your Dark Mode toggle in Settings stays available anytime).',
      'Added an optional Stretching & Mobility routine pill right next to your active split days (e.g. Legs · Push · Pull · Mobility) with 10 runner-friendly timed stretches and zero impact on lifting rotation or muscle freshness.',
      'Dumbbell weights are now clearly labeled per hand ("ea") for paired lifts or "(1 DB)" for single-bell movements like Goblet Squat and Single-Arm Row.',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-12-02',
    title: 'Hold-and-Drag Lineup Reordering',
    highlights: [
      'Hold and drag any lift card (or grab its left grip handle) on Today’s Lineup to reorder exercises smoothly with haptic feedback.',
      'Removed the cramped up/down arrow buttons for cleaner spacing around exercise names and target weights.',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-02',
    title: 'Structured Strava Exports & Gym Polish',
    highlights: [
      'Strava uploads now send structured .fit strength workouts so exercises, sets, reps, weights, and Strava’s muscle map populate automatically — plus 1-tap .fit download from History for compatible fitness platforms.',
      'Rest timers now survive accidental refreshes and lock-screen reloads, paired with stronger vibration haptics when rest ends.',
      'Inline hold stopwatch on timed movements (planks & loaded carries) that chimes when you hit target seconds and auto-logs the set.',
      '1-tap Repeat Workout on any History session to relaunch the same lift lineup with fresh double-progression targets.',
      'Quick "Copy weight to remaining sets" button and tap-to-match previous set hints inside Active Workout.',
      'Instant "New update ready" refresh banner and automatic post-update summary popup.',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-01',
    title: 'Anatomical Muscle Map & Multi-User Polish',
    highlights: [
      'Upgraded the Muscle Freshness diagram to a balanced anatomical front & back body map.',
      'Added quick Cancel Workout and 2-tap Delete Workout controls in Active Workout and History.',
      'Added first-run onboarding, password recovery, and clean local cache isolation across accounts.',
    ],
  },
];

export const LATEST_RELEASE = RELEASES[0];

/**
 * Shows What's New to returning users whenever the app version advances,
 * while skipping first-run onboarding so brand-new users only see onboarding.
 */
export function shouldShowWhatsNew(
  lastSeenVersion: string | null,
  latestVersion: string,
  isFirstRunOnboarding: boolean
): boolean {
  if (isFirstRunOnboarding) return false;
  return lastSeenVersion !== latestVersion;
}
