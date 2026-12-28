import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../data/splits';
import type { EquipmentMap, Workout } from '../../types/workout';
import {
  buildLineupConfigSignature,
  clearTrainPreviewDraft,
  loadTrainPreviewDraft,
  saveTrainPreviewDraft,
} from '../trainPreviewDraft';

function makeMockStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function makeSampleWorkout(): Workout {
  const now = '2026-12-28T23:00:00.000Z';
  return {
    id: 'w-preview-1',
    splitId: 'ppl',
    dayKey: 'legs',
    title: 'Legs',
    gymProfile: 'school',
    startedAt: now,
    completedAt: null,
    durationSec: 0,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: false,
    updatedAt: now,
    exercises: [
      {
        id: 'ex-1',
        exerciseId: 'bb_back_squat',
        orderIndex: 0,
        supersetGroup: null,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
        effortRating: null,
        updatedAt: now,
        sets: [
          {
            id: 's-1',
            setIndex: 0,
            isWarmup: false,
            weight: 205,
            reps: 7,
            completed: false,
            isPr: false,
            completedAt: null,
            updatedAt: now,
          },
        ],
      },
    ],
  };
}

describe('trainPreviewDraft helpers', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { sessionStorage: makeMockStorage() });
    clearTrainPreviewDraft();
  });

  afterEach(() => {
    clearTrainPreviewDraft();
    vi.unstubAllGlobals();
  });

  it('produces identical signatures across cloned equipment maps with different key orders', () => {
    const reversedEntries = Object.entries(DEFAULT_SETTINGS.equipment).reverse();
    const reversedEquip = Object.fromEntries(reversedEntries) as EquipmentMap;

    const sigA = buildLineupConfigSignature(DEFAULT_SETTINGS);
    const sigB = buildLineupConfigSignature({
      ...DEFAULT_SETTINGS,
      equipment: reversedEquip,
    });
    expect(sigA).toBe(sigB);

    const sigChangedEquip = buildLineupConfigSignature({
      ...DEFAULT_SETTINGS,
      equipment: {
        ...DEFAULT_SETTINGS.equipment,
        cable: !DEFAULT_SETTINGS.equipment.cable,
      },
    });
    expect(sigChangedEquip).not.toBe(sigA);

    const sigChangedSplit = buildLineupConfigSignature({
      ...DEFAULT_SETTINGS,
      activeSplit: 'upper_lower',
    });
    expect(sigChangedSplit).not.toBe(sigA);

    const sigChangedMode = buildLineupConfigSignature({
      ...DEFAULT_SETTINGS,
      defaultLineupMode: 'repeat',
    });
    expect(sigChangedMode).not.toBe(sigA);
  });

  it('persists matching preview drafts, rejects stale dates/configs, and clears cleanly', () => {
    const sig = buildLineupConfigSignature(DEFAULT_SETTINGS);
    const edited = makeSampleWorkout();

    saveTrainPreviewDraft({
      dateStr: '2026-12-28',
      configSignature: sig,
      selectedDayKey: 'legs',
      variationSeed: 2,
      loadedScheduledId: 'sched-1',
      editedPreview: edited,
    });

    const loaded = loadTrainPreviewDraft('2026-12-28', sig);
    expect(loaded).not.toBeNull();
    expect(loaded?.selectedDayKey).toBe('legs');
    expect(loaded?.variationSeed).toBe(2);
    expect(loaded?.loadedScheduledId).toBe('sched-1');
    expect(loaded?.editedPreview?.exercises[0].sets[0].weight).toBe(205);

    expect(loadTrainPreviewDraft('2026-12-29', sig)).toBeNull();
    expect(loadTrainPreviewDraft('2026-12-28', `${sig}|changed`)).toBeNull();

    clearTrainPreviewDraft();
    expect(loadTrainPreviewDraft('2026-12-28', sig)).toBeNull();
  });
});
