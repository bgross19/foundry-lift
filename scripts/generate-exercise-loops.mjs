#!/usr/bin/env node
/**
 * Foundry Exercise Loop Generator & Cloudflare R2 Uploader
 *
 * Generates compact muted MP4 movement loops (using the existing static
 * `public/exercises/<id>.jpg` pose illustration as the starting frame) and
 * uploads them to Cloudflare R2 (`foundry-exercise-media`) under `exercises/<id>.mp4`.
 *
 * Usage examples:
 *   node scripts/generate-exercise-loops.mjs --pilot --dry-run
 *   GEMINI_API_KEY=... node scripts/generate-exercise-loops.mjs --pilot
 *   GEMINI_API_KEY=... node scripts/generate-exercise-loops.mjs --ids pt_clamshell,pt_bird_dog
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    mode: 'pilot',
    ids: [],
    dryRun: false,
    skipUpload: false,
    model: 'veo-3.1-generate-preview',
    bucket: 'foundry-exercise-media',
    outDir: path.join(REPO_ROOT, 'dist', 'exercise-motion'),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pilot') {
      opts.mode = 'pilot';
    } else if (arg === '--all') {
      opts.mode = 'all';
    } else if (arg === '--ids' && argv[i + 1]) {
      opts.mode = 'ids';
      opts.ids = argv[i + 1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      i += 1;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--skip-upload') {
      opts.skipUpload = true;
    } else if (arg === '--model' && argv[i + 1]) {
      opts.model = argv[i + 1];
      i += 1;
    } else if (arg === '--bucket' && argv[i + 1]) {
      opts.bucket = argv[i + 1];
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      opts.outDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return opts;
}

function loadPoseCatalog() {
  const mediaPath = path.join(REPO_ROOT, 'src', 'lib', 'exerciseMedia.ts');
  const source = fs.readFileSync(mediaPath, 'utf8');
  const entries = [];
  const entryRe =
    /"([a-z0-9_]+)":\s*\{\s*id:\s*"([^"]+)",\s*filename:\s*"([^"]+)",\s*figure:\s*"([^"]+)",\s*alt:\s*"([^"]+)",\s*caption:\s*"([^"]+)"/g;
  let match;
  while ((match = entryRe.exec(source)) !== null) {
    entries.push({
      id: match[2],
      filename: match[3],
      figure: match[4],
      alt: match[5],
      caption: match[6],
    });
  }
  return entries;
}

function buildMotionPrompt(entry) {
  return [
    `Smooth, anatomically accurate 3-second seamless instructional movement loop starting directly from the provided clean studio illustration.`,
    `Maintain exact flat minimalist fitness-illustration style, #F4F6FA light neutral background, and consistent ${entry.figure} athletic figure.`,
    `Demonstrate 1 slow controlled repetition: ${entry.caption}`,
    `Zero camera movement, no text overlays, no watermarks, crisp joints and smooth return to starting posture.`,
  ].join(' ');
}

function hasCommand(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function generateClipWithGemini({ apiKey, model, imagePath, prompt, rawOutPath }) {
  const imageBytes = fs.readFileSync(imagePath).toString('base64');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:predictLongRunning?key=${encodeURIComponent(apiKey)}`;

  const startRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [
        {
          prompt,
          image: {
            bytesBase64Encoded: imageBytes,
            mimeType: 'image/jpeg',
          },
        },
      ],
      parameters: {
        aspectRatio: '16:9',
        durationSeconds: 4,
      },
    }),
  });

  if (!startRes.ok) {
    throw new Error(`Gemini API start failed (${startRes.status}): ${await startRes.text()}`);
  }
  const op = await startRes.json();
  const opName = op.name;
  if (!opName) {
    throw new Error('Gemini API did not return a long-running operation name.');
  }

  for (let attempt = 0; attempt < 45; attempt += 1) {
    await new Promise((r) => setTimeout(r, 4000));
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${opName}?key=${encodeURIComponent(
        apiKey
      )}`
    );
    if (!pollRes.ok) {
      throw new Error(`Operation poll failed (${pollRes.status}): ${await pollRes.text()}`);
    }
    const pollJson = await pollRes.json();
    if (!pollJson.done) continue;
    if (pollJson.error) {
      throw new Error(`Generation failed: ${JSON.stringify(pollJson.error)}`);
    }

    const videoUri =
      pollJson.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
    if (!videoUri) {
      throw new Error(`No generated video URI returned for operation ${opName}`);
    }
    const sep = videoUri.includes('?') ? '&' : '?';
    const dlRes = await fetch(`${videoUri}${sep}key=${encodeURIComponent(apiKey)}`);
    if (!dlRes.ok) {
      throw new Error(`Video download failed (${dlRes.status})`);
    }
    const buffer = Buffer.from(await dlRes.arrayBuffer());
    fs.writeFileSync(rawOutPath, buffer);
    return;
  }

  throw new Error(`Timed out waiting for Gemini video operation ${opName}`);
}

function transcodeClip(rawPath, finalPath) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      rawPath,
      '-an',
      '-vf',
      'scale=720:480:force_original_aspect_ratio=increase,crop=720:480,fps=24',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '27',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      finalPath,
    ],
    { stdio: 'inherit' }
  );
}

function uploadToR2(bucket, objectKey, filePath) {
  execFileSync(
    'npx',
    [
      'wrangler',
      'r2',
      'object',
      'put',
      `${bucket}/${objectKey}`,
      '--file',
      filePath,
      '--content-type',
      'video/mp4',
      '--cache-control',
      'public, max-age=31536000, immutable',
    ],
    { stdio: 'inherit', cwd: REPO_ROOT }
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const catalog = loadPoseCatalog();
  const byId = new Map(catalog.map((e) => [e.id, e]));

  let selected = [];
  if (opts.mode === 'pilot') {
    selected = catalog.filter((e) => e.id.startsWith('pt_'));
  } else if (opts.mode === 'ids') {
    selected = opts.ids.map((id) => {
      const found = byId.get(id);
      if (!found) {
        throw new Error(`Unknown exercise ID: ${id}`);
      }
      return found;
    });
  } else {
    selected = catalog;
  }

  console.log(
    `[foundry-motion] mode=${opts.mode} count=${selected.length} model=${opts.model} bucket=${opts.bucket} dryRun=${opts.dryRun}`
  );

  if (opts.dryRun) {
    for (const entry of selected) {
      const jpgPath = path.join('public', 'exercises', entry.filename);
      const mp4Target = path.join(opts.outDir, `${entry.id}.mp4`);
      const r2Key = `exercises/${entry.id}.mp4`;
      console.log(
        `\n- ${entry.id}\n  poster: ${jpgPath}\n  output: ${mp4Target}\n  r2:     ${opts.bucket}/${r2Key}\n  prompt: ${buildMotionPrompt(entry)}`
      );
    }
    console.log(
      `\n[dry-run] Listed ${selected.length} exercises cleanly. Add these IDs to ANIMATED_EXERCISE_IDS once uploaded:\n${JSON.stringify(
        selected.map((e) => e.id),
        null,
        2
      )}`
    );
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is required when not running with --dry-run.');
  }

  fs.mkdirSync(opts.outDir, { recursive: true });
  const ffmpegAvailable = hasCommand('ffmpeg');
  if (!ffmpegAvailable) {
    console.warn('[foundry-motion] ffmpeg not found; skipping H.264 480p compression step.');
  }

  const completedIds = [];
  for (const entry of selected) {
    const imagePath = path.join(REPO_ROOT, 'public', 'exercises', entry.filename);
    const rawPath = path.join(opts.outDir, `${entry.id}.raw.mp4`);
    const finalPath = path.join(opts.outDir, `${entry.id}.mp4`);
    const prompt = buildMotionPrompt(entry);

    console.log(`[foundry-motion] Generating ${entry.id}...`);
    await generateClipWithGemini({
      apiKey,
      model: opts.model,
      imagePath,
      prompt,
      rawOutPath: rawPath,
    });

    if (ffmpegAvailable) {
      transcodeClip(rawPath, finalPath);
      fs.unlinkSync(rawPath);
    } else {
      fs.renameSync(rawPath, finalPath);
    }

    if (!opts.skipUpload) {
      uploadToR2(opts.bucket, `exercises/${entry.id}.mp4`, finalPath);
    }
    completedIds.push(entry.id);
  }

  console.log('\nAdd these IDs to ANIMATED_EXERCISE_IDS in src/lib/exerciseMedia.ts:');
  console.log(JSON.stringify(completedIds, null, 2));
}

main().catch((err) => {
  console.error('[foundry-motion] ERROR:', err.message);
  process.exit(1);
});
