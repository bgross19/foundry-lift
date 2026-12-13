import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../data/exercises';
import {
  ALL_EXERCISE_POSE_MEDIA,
  clearCachedExerciseImages,
  EXERCISE_IMAGE_CACHE_NAME,
  EXERCISE_MOTION_CACHE_NAME,
  getExerciseMotionMedia,
  getExercisePoseMedia,
} from '../exerciseMedia';

describe('exercise pose illustrations', () => {
  it('provides a pose illustration entry for every exercise in the catalog', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(109);
    expect(ALL_EXERCISE_POSE_MEDIA.length).toBeGreaterThanOrEqual(EXERCISES.length);

    for (const ex of EXERCISES) {
      const media = getExercisePoseMedia(ex.id, true);
      expect(media).not.toBeNull();
      expect(media?.src).toContain(`exercises/${ex.id}.jpg`);
      expect(media?.alt.length).toBeGreaterThan(5);
      expect(media?.caption.length).toBeGreaterThan(5);
    }
  });

  it('alternates male and female figures across all non-mobility exercises', () => {
    const nonMobility = EXERCISES.filter((ex) => ex.movementPattern !== 'mobility');
    const byId = new Map(ALL_EXERCISE_POSE_MEDIA.map((entry) => [entry.id, entry]));

    expect(nonMobility.length).toBeGreaterThanOrEqual(99);
    nonMobility.forEach((ex, index) => {
      const entry = byId.get(ex.id);
      expect(entry).toBeDefined();
      expect(entry?.figure).toBe(index % 2 === 0 ? 'male' : 'female');
    });
  });

  it('stores compact non-empty JPEG assets on disk for every exercise pose', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      existsSync(fileUrl: URL): boolean;
      statSync(fileUrl: URL): { size: number };
    };
    for (const item of ALL_EXERCISE_POSE_MEDIA) {
      const assetUrl = new URL(
        `../../../public/exercises/${item.filename}`,
        import.meta.url
      );
      expect(fs.existsSync(assetUrl)).toBe(true);
      const stat = fs.statSync(assetUrl);
      expect(stat.size).toBeGreaterThan(1000);
    }
  });

  it('returns null when disabled by user setting or for unknown exercises', () => {
    expect(getExercisePoseMedia('bb_back_squat', false)).toBeNull();
    expect(getExercisePoseMedia('mob_90_90_hip', false)).toBeNull();
    expect(getExercisePoseMedia('unknown_exercise', true)).toBeNull();
  });

  it('clears cached exercise images from Cache Storage without throwing when unavailable', async () => {
    expect(await clearCachedExerciseImages()).toBe(0);

    const store = new Map<string, Set<string>>([
      [
        EXERCISE_IMAGE_CACHE_NAME,
        new Set([
          'https://app.example/foundry-lift/exercises/bb_back_squat.jpg',
          'https://app.example/foundry-lift/exercises/db_curl.jpg',
        ]),
      ],
      [
        EXERCISE_MOTION_CACHE_NAME,
        new Set(['https://app.example/media/exercises/pt_clamshell.mp4']),
      ],
      [
        'workbox-precache-v2',
        new Set([
          'https://app.example/foundry-lift/index.html',
          'https://app.example/foundry-lift/mobility/mob_90_90_hip.jpg',
        ]),
      ],
    ]);

    const originalWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      caches: {
        async keys() {
          return Array.from(store.keys());
        },
        async open(name: string) {
          const urls = store.get(name) ?? new Set<string>();
          return {
            async keys() {
              return Array.from(urls).map((url) => ({ url }));
            },
            async delete(req: { url: string }) {
              return urls.delete(req.url);
            },
          };
        },
        async delete(name: string) {
          return store.delete(name);
        },
      },
    };

    try {
      const removed = await clearCachedExerciseImages();
      expect(removed).toBe(4);
      expect(store.has(EXERCISE_IMAGE_CACHE_NAME)).toBe(false);
      expect(store.has(EXERCISE_MOTION_CACHE_NAME)).toBe(false);
      expect(
        store.get('workbox-precache-v2')?.has('https://app.example/foundry-lift/index.html')
      ).toBe(true);
      expect(
        store
          .get('workbox-precache-v2')
          ?.has('https://app.example/foundry-lift/mobility/mob_90_90_hip.jpg')
      ).toBe(false);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = originalWindow;
      }
    }
  });

  it('resolves looping motion URLs only for opted-in or forceAnimated exercises', () => {
    // Non-animated exercises return null by default to avoid 404 requests
    expect(getExerciseMotionMedia('bb_back_squat', true)).toBeNull();
    expect(getExerciseMotionMedia('pt_clamshell', false, { forceAnimated: true })).toBeNull();
    expect(
      getExerciseMotionMedia('unknown_exercise', true, { forceAnimated: true })
    ).toBeNull();

    const defaultForced = getExerciseMotionMedia('pt_clamshell', true, {
      forceAnimated: true,
    });
    expect(defaultForced).not.toBeNull();
    expect(defaultForced?.mp4Src).toContain('media/exercises/pt_clamshell.mp4');
    expect(defaultForced?.posterSrc).toContain('exercises/pt_clamshell.jpg');

    const customBase = getExerciseMotionMedia('pt_clamshell', true, {
      forceAnimated: true,
      baseUrl: 'https://cdn.foundrylift.com/exercises/',
    });
    expect(customBase?.mp4Src).toBe('https://cdn.foundrylift.com/exercises/pt_clamshell.mp4');
  });
});
