import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../data/exercises';
import {
  ALL_EXERCISE_POSE_MEDIA,
  clearCachedExerciseImages,
  EXERCISE_IMAGE_CACHE_NAME,
  getExercisePoseMedia,
} from '../exerciseMedia';

describe('exercise pose illustrations', () => {
  it('covers all mobility exercises and at least 72 catalog movements with valid metadata', () => {
    const byCatalogId = new Map(EXERCISES.map((ex) => [ex.id, ex]));
    const mobilityExercises = EXERCISES.filter(
      (ex) => ex.movementPattern === 'mobility'
    );

    expect(mobilityExercises.length).toBeGreaterThanOrEqual(10);
    expect(ALL_EXERCISE_POSE_MEDIA.length).toBeGreaterThanOrEqual(72);

    for (const ex of mobilityExercises) {
      const media = getExercisePoseMedia(ex.id, true);
      expect(media).not.toBeNull();
    }

    for (const item of ALL_EXERCISE_POSE_MEDIA) {
      expect(byCatalogId.has(item.id)).toBe(true);
      const media = getExercisePoseMedia(item.id, true);
      expect(media).not.toBeNull();
      expect(media?.src).toContain(`exercises/${item.id}.jpg`);
      expect(media?.alt.length).toBeGreaterThan(5);
      expect(media?.caption.length).toBeGreaterThan(5);
    }
  });

  it('matches alternating male/female parity for every non-mobility illustration', () => {
    const nonMobility = EXERCISES.filter((ex) => ex.movementPattern !== 'mobility');
    const nonMobilityIndex = new Map(nonMobility.map((ex, idx) => [ex.id, idx]));

    const coveredNonMobility = ALL_EXERCISE_POSE_MEDIA.filter((entry) =>
      nonMobilityIndex.has(entry.id)
    );
    expect(coveredNonMobility.length).toBeGreaterThanOrEqual(62);

    for (const entry of coveredNonMobility) {
      const idx = nonMobilityIndex.get(entry.id)!;
      expect(entry.figure).toBe(idx % 2 === 0 ? 'male' : 'female');
    }
  });

  it('stores compact non-empty JPEG assets on disk for every registered pose', async () => {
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
      expect(removed).toBe(3);
      expect(store.has(EXERCISE_IMAGE_CACHE_NAME)).toBe(false);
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
});
