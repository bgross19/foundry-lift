import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../data/exercises';
import { ALL_MOBILITY_POSE_MEDIA, getMobilityPoseMedia } from '../mobilityMedia';

describe('mobility pose illustrations', () => {
  it('provides a pose illustration entry for every mobility exercise in the catalog', () => {
    const mobilityExercises = EXERCISES.filter(
      (ex) => ex.movementPattern === 'mobility'
    );
    expect(mobilityExercises.length).toBeGreaterThanOrEqual(10);

    for (const ex of mobilityExercises) {
      const media = getMobilityPoseMedia(ex.id);
      expect(media).not.toBeNull();
      expect(media?.src).toContain(`mobility/${ex.id}.jpg`);
      expect(media?.alt.length).toBeGreaterThan(5);
      expect(media?.caption.length).toBeGreaterThan(5);
    }
  });

  it('stores compact non-empty JPEG assets on disk for every mobility pose', async () => {
    const nodeFs = 'node:fs';
    const fs = (await import(/* @vite-ignore */ nodeFs)) as {
      existsSync(fileUrl: URL): boolean;
      statSync(fileUrl: URL): { size: number };
    };
    for (const item of ALL_MOBILITY_POSE_MEDIA) {
      const assetUrl = new URL(`../../../public/mobility/${item.filename}`, import.meta.url);
      expect(fs.existsSync(assetUrl)).toBe(true);
      const stat = fs.statSync(assetUrl);
      expect(stat.size).toBeGreaterThan(1000);
    }
  });

  it('returns null for non-mobility strength lifts', () => {
    expect(getMobilityPoseMedia('bb_back_squat')).toBeNull();
    expect(getMobilityPoseMedia('unknown_exercise')).toBeNull();
  });
});
