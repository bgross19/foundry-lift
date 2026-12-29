import { buildExerciseMap } from '../data/exercises';
import type { ExerciseDef, Units, Workout } from '../types/workout';
import { isNativePlatform } from './nativePlatform';

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRest(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatVolume(volume: number, units: Units): string {
  if (volume >= 1000) {
    return `${(volume / 1000).toFixed(1)}k ${units}`;
  }
  return `${Math.round(volume).toLocaleString()} ${units}`;
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Fresh';
  const diffMs = Date.now() - new Date(iso).getTime();
  const hrs = Math.floor(diffMs / (1000 * 60 * 60));
  if (hrs < 1) return 'Just now';
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return '1d ago';
  return `${days}d ago`;
}

export function computeWorkoutVolume(workout: Workout): number {
  let vol = 0;
  for (const ex of workout.exercises) {
    for (const s of ex.sets) {
      if (!s.isWarmup && s.completed) {
        vol += (Number(s.weight) || 0) * (Number(s.reps) || 0);
      }
    }
  }
  return Math.round(vol);
}

/**
 * Returns local calendar date formatted as YYYY-MM-DD (avoids UTC evening date shifts).
 */
export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in exported CSV text cells.
 * Numeric strings like "-5" or "+3.5" remain unprefixed.
 */
export function sanitizeCsvCell(value: string): string {
  if (!value) return value;
  const trimmed = value.trimStart();
  const startsWithDanger =
    value.startsWith('\t') ||
    value.startsWith('\r') ||
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@');
  if (!startsWithDanger) return value;
  if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return value;
  return `'${value}`;
}

function escapeCsvText(value: string): string {
  return `"${sanitizeCsvCell(value).replace(/"/g, '""')}"`;
}

export function workoutsToCsv(
  workouts: Workout[],
  customExercises: ExerciseDef[] = []
): string {
  const exerciseMap = buildExerciseMap(customExercises);
  const headers = [
    'date',
    'title',
    'split',
    'gym_profile',
    'duration_min',
    'exercise',
    'category',
    'set_number',
    'is_warmup',
    'weight',
    'reps',
    'completed',
    'is_pr',
    'effort',
    'session_rpe',
  ];
  const rows: string[] = [headers.join(',')];

  for (const w of workouts) {
    const rawIso = w.completedAt ?? w.startedAt;
    const parsedDt = new Date(rawIso);
    const date = Number.isFinite(parsedDt.getTime())
      ? toLocalDateString(parsedDt)
      : rawIso.slice(0, 10);
    const durMin = Math.round(w.durationSec / 60);
    for (const ex of w.exercises) {
      const def = exerciseMap[ex.exerciseId];
      const name = def?.name ?? ex.exerciseId;
      const cat = def?.category ?? '';
      for (const s of ex.sets) {
        rows.push(
          [
            date,
            escapeCsvText(w.title),
            escapeCsvText(w.splitId),
            escapeCsvText(w.gymProfile),
            durMin,
            escapeCsvText(name),
            escapeCsvText(cat),
            s.setIndex + 1,
            s.isWarmup ? 'true' : 'false',
            s.weight,
            s.reps,
            s.completed ? 'true' : 'false',
            s.isPr ? 'true' : 'false',
            ex.effortRating ?? '',
            w.sessionRpe ?? '',
          ].join(',')
        );
      }
    }
  }

  return rows.join('\n');
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function shareNativeFile(filename: string, data: string, utf8: boolean): Promise<void> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const res = await Filesystem.writeFile({
    path: filename,
    data,
    directory: Directory.Cache,
    encoding: utf8 ? Encoding.UTF8 : undefined,
  });
  await Share.share({
    title: filename,
    url: res.uri,
  });
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  if (isNativePlatform()) {
    void shareNativeFile(filename, content, true).catch(() => {});
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadBinaryFile(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream'
): void {
  if (isNativePlatform()) {
    void shareNativeFile(filename, bytesToBase64(bytes), false).catch(() => {});
    return;
  }
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
