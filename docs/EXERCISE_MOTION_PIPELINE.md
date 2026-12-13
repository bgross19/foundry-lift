# Exercise Movement Loop Pipeline (Cloudflare R2 + Lift Detail Player)

Foundry keeps workout execution cards fast and lightweight using static `.jpg` illustrations (`public/exercises/*.jpg`), while playing muted, looping `.mp4` movement previews inside **`LiftDetailModal`** when a user taps a lift for more information.

## Architecture Overview

1. **Zero App Bundle Bloat:**
   - The `public/exercises/` directory holds 123 compact `.jpg` illustrations (`4.2 MB` total).
   - Looping `.mp4` clips live in Cloudflare R2 (`foundry-exercise-media`, zero egress fees), adding **`0 MB`** to Git, Wrangler asset uploads, and Capacitor mobile builds.
2. **Static Workout View, Animated Detail View:**
   - Workout row thumbnails stay static `.jpg` illustrations so active workouts remain calm and battery-friendly.
   - `LiftDetailModal` renders `<ExerciseMotionPreview />`, which plays a muted `<video autoPlay loop playsInline>` clip (falling back seamlessly to the crisp `.jpg` `poster` if offline, un-uploaded, or on error) and respects `prefers-reduced-motion` with a manual Play/Pause pill.
3. **Opt-In Safe Rollout (`ANIMATED_EXERCISE_IDS`):**
   - `src/lib/exerciseMedia.ts` exports `ANIMATED_EXERCISE_IDS`. Only exercises listed in that set request `/media/exercises/<id>.mp4`, avoiding spurious `404` fetches while exercises are rolled out in batches.
4. **Edge Delivery & Range Support (`worker/index.ts`):**
   - `/media/exercises/<id>.mp4` validates safe filenames (`/^[a-z0-9_]+\.(mp4|webm)$/i`), serves immutable `Cache-Control` headers, and implements HTTP `206 Partial Content` byte ranges required by iOS Safari `<video loop>` playback.
   - Workbox caches fetched clips on-device in `foundry-exercise-motion-v1` (`CacheFirst`, 90 days), cleared cleanly alongside `foundry-exercise-images-v1` from Settings.

---

## Activation Checklist (14-Exercise PT Pilot)

### Step 1: Enable R2 & Bind `EXERCISE_MEDIA`
1. In the **Cloudflare Dashboard**, activate **R2 Object Storage** on your account.
2. Create the bucket:
   ```bash
   npx wrangler r2 bucket create foundry-exercise-media
   ```
3. Uncomment the `r2_buckets` block in `wrangler.jsonc`:
   ```jsonc
   "r2_buckets": [
     {
       "binding": "EXERCISE_MEDIA",
       "bucket_name": "foundry-exercise-media"
     }
   ],
   ```

### Step 2: Generate & Upload the 14 PT Pilot Clips
The generator uses **`gemini-omni-1.2-flash`** via the **Gemini Interactions API** (`/v1beta/interactions`), passing each static `.jpg` as both the start and end keyframe for seamless 3-second looping.

1. Install `ffmpeg` (for `480p` / `24fps` muted H.264 `+faststart` compression) and set `GEMINI_API_KEY`:
   ```bash
   pixi global install ffmpeg   # or: brew install ffmpeg
   export GEMINI_API_KEY="your-key-here"
   ```
2. Preview the pilot batch first (no API calls):
   ```bash
   node scripts/generate-exercise-loops.mjs --pilot --dry-run
   ```
3. Generate and inspect **1 single clip** locally first before running the full pilot:
   ```bash
   node scripts/generate-exercise-loops.mjs --ids pt_clamshell --skip-upload
   ```
4. Generate, compress, and upload the 14 PT loops to R2 (passing `--skip-existing` to reuse any already-generated clip):
   ```bash
   node scripts/generate-exercise-loops.mjs --pilot
   ```
5. Copy the printed IDs into `ANIMATED_EXERCISE_IDS` in `src/lib/exerciseMedia.ts` and deploy.
