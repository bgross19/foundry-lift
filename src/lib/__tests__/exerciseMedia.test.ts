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

  it('resolves looping motion URLs across the 119 opted-in exercises while keeping 4 exercises static-image-only', () => {
    expect(getExerciseMotionMedia('pt_clamshell', false)).toBeNull();
    expect(
      getExerciseMotionMedia('unknown_exercise', true, { forceAnimated: true })
    ).toBeNull();

    const optedInIds = [
      'pt_clamshell',
      'pt_monster_walk',
      'pt_straight_leg_raise',
      'pt_step_down',
      'pt_wall_sit_iso',
      'pt_eccentric_heel_drop',
      'pt_ankle_band_4way',
      'pt_shoulder_ext_rotation',
      'pt_scapular_wall_slide',
      'pt_prone_ytw',
      'pt_bird_dog',
      'pt_glute_bridge_march',
      'pt_chin_tuck',
      'mob_worlds_greatest',
      'mob_couch_stretch',
      'mob_hamstring_floss',
      'mob_pigeon_pose',
      'mob_ankle_wall_mob',
      'mob_thoracic_open_book',
      'mob_cat_cow_child',
      'mob_doorway_pec_stretch',
      'mob_dead_hang_decompress',
      'bb_back_squat',
      'bb_front_squat',
      'goblet_squat',
      'db_bulgarian_split_squat',
      'db_walking_lunge',
      'db_reverse_lunge',
      'db_step_up',
      'bb_rdl',
      'db_rdl',
      'single_leg_db_rdl',
      'bb_conventional_dl',
      'trap_bar_deadlift',
      'trap_bar_farmers_carry',
      'bb_hip_thrust',
      'kb_swing',
      'nordic_curl',
      'db_hamstring_curl',
      'band_glute_bridge',
      'standing_bb_calf_raise',
      'single_leg_db_calf_raise',
      'seated_db_calf_raise',
      'leg_press',
      'hack_squat',
      'leg_extension',
      'seated_leg_curl',
      'lying_leg_curl',
      'seated_calf_machine',
      'hip_abduction_machine',
      'sissy_bw_squat',
      'bb_bench_press',
      'bb_incline_bench',
      'db_bench_press',
      'db_incline_press',
      'weighted_dip',
      'weighted_pushup',
      'bb_ohp',
      'db_seated_ohp',
      'db_arnold_press',
      'landmine_press',
      'db_lateral_raise',
      'db_rear_delt_fly',
      'db_incline_fly',
      'machine_chest_press',
      'machine_shoulder_press',
      'cable_chest_fly',
      'pec_deck',
      'cable_lateral_raise',
      'bb_close_grip_bench',
      'ez_skullcrusher',
      'db_overhead_tricep_ext',
      'band_tricep_pushdown',
      'cable_tricep_pushdown',
      'cable_overhead_tricep',
      'pull_up',
      'chin_up',
      'bb_bent_row',
      'bb_pendlay_row',
      'db_single_arm_row',
      'db_chest_supported_row',
      'landmine_tbar_row',
      'inverted_row',
      'band_face_pull',
      'band_pull_apart',
      'lat_pulldown',
      'seated_cable_row',
      'machine_row',
      'cable_face_pull',
      'bb_curl',
      'db_incline_curl',
      'cable_curl',
      'preacher_curl_machine',
      'hanging_leg_raise',
      'ab_wheel_rollout',
      'band_pallof_press',
      'cable_pallof_press',
      'suitcase_carry',
      'weighted_plank',
      'dead_bug',
      'neck_flexion_plate',
      'bw_tempo_squat',
      'bw_reverse_lunge',
      'bw_split_squat',
      'single_leg_glute_bridge',
      'bw_single_leg_rdl',
      'bw_single_leg_calf_raise',
      'pike_pushup',
      'decline_pushup',
      'archer_pushup',
      'diamond_pushup',
      'bw_tricep_floor_ext',
      'prone_superman_pulldown',
      'towel_door_row',
      'reverse_snow_angels',
      'prone_y_t_w_raises',
      'isometric_towel_curl',
      'hollow_body_hold',
      'side_plank',
    ];
    const staticOnlyIds = [
      'pt_terminal_knee_extension',
      'mob_90_90_hip',
      'db_hammer_curl',
      'db_alternating_curl',
    ];
    expect(optedInIds.length + staticOnlyIds.length).toBe(ALL_EXERCISE_POSE_MEDIA.length);
    for (const id of optedInIds) {
      const motion = getExerciseMotionMedia(id, true);
      expect(motion).not.toBeNull();
      expect(motion?.mp4Src).toContain(`media/exercises/${id}.mp4`);
      expect(motion?.posterSrc).toContain(`exercises/${id}.jpg`);
    }
    for (const id of staticOnlyIds) {
      expect(getExerciseMotionMedia(id, true)).toBeNull();
      expect(getExercisePoseMedia(id, true)?.src).toContain(`exercises/${id}.jpg`);
    }

    expect(getExerciseMotionMedia('bb_back_squat', true)?.mp4Src).toContain('?v=2');
    expect(getExercisePoseMedia('db_hammer_curl', true)?.src).toContain('?v=2');

    const customBase = getExerciseMotionMedia('bb_curl', true, {
      forceAnimated: true,
      baseUrl: 'https://cdn.foundrylift.com/exercises/',
    });
    expect(customBase?.mp4Src).toBe('https://cdn.foundrylift.com/exercises/bb_curl.mp4');
  });
});
