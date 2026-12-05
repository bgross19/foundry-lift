import type { ExerciseDef, MovementPattern } from '../types/workout';

export interface FitExerciseMapping {
  /** Numeric ID from Garmin FIT SDK Profile.types.exerciseCategory */
  category: number;
  /** Numeric ID from matching Profile.types.<category>ExerciseName */
  categorySubtype: number;
  /** True when Foundry reps represent hold duration in seconds (e.g. planks) */
  isTimed?: boolean;
}

/**
 * Verified Garmin/ANT+ FIT exerciseCategory IDs from @garmin/fitsdk Profile.types.exerciseCategory
 */
export const FIT_EXERCISE_CATEGORY = {
  benchPress: 0,
  calfRaise: 1,
  cardio: 2,
  carry: 3,
  chop: 4,
  core: 5,
  crunch: 6,
  curl: 7,
  deadlift: 8,
  flye: 9,
  hipRaise: 10,
  hipStability: 11,
  hipSwing: 12,
  hyperextension: 13,
  lateralRaise: 14,
  legCurl: 15,
  legRaise: 16,
  lunge: 17,
  olympicLift: 18,
  plank: 19,
  plyo: 20,
  pullUp: 21,
  pushUp: 22,
  row: 23,
  shoulderPress: 24,
  shoulderStability: 25,
  shrug: 26,
  sitUp: 27,
  squat: 28,
  totalBody: 29,
  tricepsExtension: 30,
  warmUp: 31,
  bandedExercises: 37,
  unknown: 65534,
} as const;

/**
 * Explicit mapping for all 81 built-in Foundry exercises to official Garmin/ANT+ FIT
 * exerciseCategory + categorySubtype identifiers so Strava populates its Exercises tab
 * and Muscle Map automatically on upload.
 */
export const FOUNDRY_TO_FIT_EXERCISE: Record<string, FitExerciseMapping> = {
  // ==================== LEGS: QUADS / GLUTES / HINGE / CALVES ====================
  bb_back_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 6 }, // barbellBackSquat
  bb_front_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 8 }, // barbellFrontSquat
  goblet_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 37 }, // gobletSquat
  db_bulgarian_split_squat: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 18 }, // dumbbellBulgarianSplitSquat
  db_walking_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 77 }, // walkingDumbbellLunge
  db_reverse_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 82 }, // dumbbellReverseLunge
  db_step_up: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 32 }, // dumbbellStepUp
  bb_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 23 }, // romanianDeadlift
  db_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 4 }, // dumbbellStraightLegDeadlift
  single_leg_db_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 14 }, // singleLegRomanianDeadliftWithDumbbell
  bb_conventional_dl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 0 }, // barbellDeadlift
  trap_bar_deadlift: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 17 }, // trapBarDeadlift
  trap_bar_farmers_carry: { category: FIT_EXERCISE_CATEGORY.carry, categorySubtype: 7 }, // farmersCarry
  bb_hip_thrust: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 1 }, // barbellHipThrustWithBench
  kb_swing: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 23 }, // kettlebellSwing
  nordic_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 0 }, // legCurl
  db_hamstring_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  band_glute_bridge: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 17 }, // gluteBridge
  standing_bb_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 17 }, // standingBarbellCalfRaise
  single_leg_db_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 16 }, // singleLegStandingDumbbellCalfRaise
  seated_db_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 7 }, // weightedSeatedCalfRaise
  leg_press: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 }, // legPress
  hack_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 9 }, // barbellHackSquat
  leg_extension: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 29 }, // legExtension
  seated_leg_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  lying_leg_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  seated_calf_machine: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 7 }, // weightedSeatedCalfRaise
  hip_abduction_machine: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 29 }, // weightedStandingHipAbduction
  sissy_bw_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 29 }, // dumbbellSquat

  // ==================== PUSH: CHEST / SHOULDERS / TRICEPS ====================
  bb_bench_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 }, // barbellBenchPress
  bb_incline_bench: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 8 }, // inclineBarbellBenchPress
  db_bench_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 6 }, // dumbbellBenchPress
  db_incline_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 9 }, // inclineDumbbellBenchPress
  weighted_dip: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 40 }, // weightedDip
  weighted_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 }, // weightedPushUp
  bb_ohp: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 14 }, // overheadBarbellPress
  db_seated_ohp: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 17 }, // seatedDumbbellShoulderPress
  db_arnold_press: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 1 }, // arnoldPress
  landmine_press: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 4 }, // barbellShoulderPress
  db_lateral_raise: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 34 }, // dumbbellLateralRaise
  db_rear_delt_fly: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 3 }, // bentOverLateralRaise
  db_incline_fly: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 3 }, // inclineDumbbellFlye
  machine_chest_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 22 }, // smithMachineBenchPress
  machine_shoulder_press: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 20 }, // smithMachineOverheadPress
  cable_chest_fly: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 0 }, // cableCrossover
  pec_deck: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 0 }, // cableCrossover
  cable_lateral_raise: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 14 }, // oneArmCableLateralRaise

  // ==================== TRICEPS ====================
  bb_close_grip_bench: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 4 }, // closeGripBarbellBenchPress
  ez_skullcrusher: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 13 }, // lyingEzBarTricepsExtension
  db_overhead_tricep_ext: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 15 }, // overheadDumbbellTricepsExtension
  band_tricep_pushdown: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 39 }, // tricepsPressdown
  cable_tricep_pushdown: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 19 }, // ropePressdown
  cable_overhead_tricep: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 5 }, // cableOverheadTricepsExtension

  // ==================== PULL: BACK / REAR DELTS / BICEPS ====================
  pull_up: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 38 }, // pullUp
  chin_up: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 39 }, // chinUp
  bb_bent_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 46 }, // bentOverRowWithBarbell
  bb_pendlay_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 45 }, // barbellRow
  db_single_arm_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 13 }, // oneArmBentOverRow
  db_chest_supported_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 40 }, // chestSupportedDumbbellRow
  landmine_tbar_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 28 }, // tBarRow
  inverted_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 35 }, // invertedRow
  band_face_pull: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 39 }, // bandedFacePulls
  band_pull_apart: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 32 }, // pullApart
  lat_pulldown: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 13 }, // latPulldown
  seated_cable_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 18 }, // seatedCableRow
  machine_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 18 }, // seatedCableRow
  cable_face_pull: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 5 }, // facePull

  // ==================== BICEPS ====================
  bb_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 3 }, // barbellBicepsCurl
  db_incline_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 22 }, // inclineDumbbellBicepsCurl
  db_hammer_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 16 }, // dumbbellHammerCurl
  db_alternating_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 36 }, // standingAlternatingDumbbellCurls
  cable_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 8 }, // cableBicepsCurl
  preacher_curl_machine: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 19 }, // ezBarPreacherCurl

  // ==================== CORE & NECK ====================
  hanging_leg_raise: { category: FIT_EXERCISE_CATEGORY.legRaise, categorySubtype: 1 }, // hangingLegRaise
  ab_wheel_rollout: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 18 }, // kneelingAbWheel
  band_pallof_press: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 6 }, // cableCorePress
  cable_pallof_press: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 6 }, // cableCorePress
  suitcase_carry: { category: FIT_EXERCISE_CATEGORY.carry, categorySubtype: 1 }, // farmersWalk
  weighted_plank: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 43, isTimed: true }, // plank
  dead_bug: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 2 }, // weightedDeadBug
  neck_flexion_plate: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 1 }, // neckTilts

  // ==================== BODYWEIGHT TRAVEL ESSENTIALS ====================
  bw_tempo_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61 }, // squat
  bw_reverse_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 }, // lunge
  bw_split_squat: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 18 }, // splitSquat
  single_leg_glute_bridge: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 17 }, // gluteBridge
  bw_single_leg_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 23 }, // romanianDeadlift
  bw_single_leg_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 }, // standingCalfRaise
  pike_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 }, // pushUp
  decline_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 }, // pushUp
  archer_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 }, // pushUp
  diamond_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 11 }, // closeHandsPushUp
  bw_tricep_floor_ext: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 39 }, // tricepsPressdown
  prone_superman_pulldown: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 13 }, // latPulldown
  towel_door_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 35 }, // invertedRow
  reverse_snow_angels: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 36 }, // row
  prone_y_t_w_raises: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 3 }, // bentOverLateralRaise
  isometric_towel_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 36 }, // bicepsCurl
  hollow_body_hold: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 14, isTimed: true }, // extendedPlank
  side_plank: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 43, isTimed: true }, // plank

  // ==================== STRETCHING & MOBILITY ====================
  mob_90_90_hip: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 74, isTimed: true }, // ninetyNinetyHipSwitch
  mob_worlds_greatest: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 48, isTimed: true }, // stretchLungeWithSpinalTwist
  mob_couch_stretch: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 45, isTimed: true }, // stretchHipFlexorAndQuad
  mob_hamstring_floss: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 44, isTimed: true }, // stretchHamstring
  mob_pigeon_pose: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 59, isTimed: true }, // stretchPigeonPose
  mob_ankle_wall_mob: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 87, isTimed: true }, // ankleStretch
  mob_thoracic_open_book: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 24, isTimed: true }, // thoracicRotation
  mob_cat_cow_child: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 38, isTimed: true }, // stretchCatCow
  mob_doorway_pec_stretch: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 58, isTimed: true }, // stretchPectoral
  mob_dead_hang_decompress: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 63, isTimed: true }, // stretchShoulder
};

const PATTERN_FALLBACKS: Record<MovementPattern, FitExerciseMapping> = {
  squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61 }, // squat
  hinge: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 23 }, // romanianDeadlift
  lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 }, // lunge
  calf: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 }, // standingCalfRaise
  horizontal_push: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 }, // barbellBenchPress
  vertical_push: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 24 }, // dumbbellShoulderPress
  horizontal_pull: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 36 }, // row
  vertical_pull: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 38 }, // pullUp
  fly_raise: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 2 }, // dumbbellFlye
  biceps: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 46 }, // dumbbellBicepsCurl
  triceps: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 39 }, // tricepsPressdown
  core: { category: FIT_EXERCISE_CATEGORY.crunch, categorySubtype: 83 }, // crunch
  neck: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 1 }, // neckTilts
  mobility: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 45, isTimed: true }, // stretchHipFlexorAndQuad
};

const KEYWORD_RULES: Array<{ test: RegExp; mapping: FitExerciseMapping }> = [
  { test: /\bplank\b/, mapping: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 43, isTimed: true } },
  { test: /\bincline.*(bench|press)\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 8 } },
  { test: /\bclose[- ]grip.*bench\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 4 } },
  { test: /\bbench press\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 } },
  { test: /\bfront squat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 8 } },
  { test: /\bgoblet squat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 37 } },
  { test: /\bsplit squat\b|\bbulgarian\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 18 } },
  { test: /\bleg press\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 } },
  { test: /\bleg extension\b/, mapping: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 29 } },
  { test: /\bsquat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 6 } },
  { test: /\bstep[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 66 } },
  { test: /\blunge\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 } },
  { test: /\btrap bar\b|\bhex bar\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 17 } },
  { test: /\brdl\b|\bromanian\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 23 } },
  { test: /\bdeadlift\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 0 } },
  { test: /\bhip thrust\b|\bglute bridge\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 1 } },
  { test: /\bswing\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 23 } },
  { test: /\bleg curl\b|\bhamstring curl\b|\bnordic\b/, mapping: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 0 } },
  { test: /\bcalf\b/, mapping: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 } },
  { test: /\bpull[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 38 } },
  { test: /\bchin[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 39 } },
  { test: /\blat pulldown\b|\bpulldown\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 13 } },
  { test: /\bface pull\b/, mapping: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 5 } },
  { test: /\bpull[- ]?apart\b/, mapping: { category: FIT_EXERCISE_CATEGORY.bandedExercises, categorySubtype: 32 } },
  { test: /\brow\b/, mapping: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 36 } },
  { test: /\barnold\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 1 } },
  { test: /\boverhead press\b|\bshoulder press\b|\bmilitary press\b|\bohp\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 14 } },
  { test: /\blateral raise\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 34 } },
  { test: /\brear delt\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 3 } },
  { test: /\bfly\b|\bflye\b|\bpec deck\b/, mapping: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 2 } },
  { test: /\bdip\b/, mapping: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 40 } },
  { test: /\bpush[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 77 } },
  { test: /\bhammer curl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 16 } },
  { test: /\bpreacher curl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 19 } },
  { test: /\bcurl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 46 } },
  { test: /\bskullcrusher\b|\btricep\b|\bpushdown\b|\bpressdown\b/, mapping: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 39 } },
  { test: /\bleg raise\b|\bknee raise\b/, mapping: { category: FIT_EXERCISE_CATEGORY.legRaise, categorySubtype: 1 } },
  { test: /\brollout\b|\bab wheel\b/, mapping: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 18 } },
  { test: /\bpallof\b/, mapping: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 6 } },
  { test: /\bcarry\b|\bfarmer/, mapping: { category: FIT_EXERCISE_CATEGORY.carry, categorySubtype: 1 } },
  { test: /\bshrug\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shrug, categorySubtype: 1 } },
  { test: /\bdead bug\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 1 } },
];

/**
 * Resolves any built-in or custom Foundry exercise into a valid Garmin FIT exercise mapping.
 */
export function resolveFitExercise(def?: ExerciseDef): FitExerciseMapping {
  if (!def) {
    return { category: FIT_EXERCISE_CATEGORY.totalBody, categorySubtype: 0 };
  }

  const direct = FOUNDRY_TO_FIT_EXERCISE[def.id];
  if (direct) return direct;

  const lowerName = def.name.toLowerCase();
  for (const rule of KEYWORD_RULES) {
    if (rule.test.test(lowerName)) {
      return rule.mapping;
    }
  }

  return (
    PATTERN_FALLBACKS[def.movementPattern] ?? {
      category: FIT_EXERCISE_CATEGORY.unknown,
      categorySubtype: 0,
    }
  );
}
