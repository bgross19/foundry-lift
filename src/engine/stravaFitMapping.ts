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
 * Verified classic Garmin/ANT+ FIT 20.x exerciseCategory IDs (0..31) supported
 * directly by Strava's FIT strength parser and Muscle Map without falling back to "Not Found".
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
  unknown: 65534,
} as const;

/**
 * Upper bound (inclusive) of original FIT 20.x subtype IDs per category.
 * Subtypes added in later Garmin firmware waves (e.g. 2022–2025 additions) often resolve
 * as "Not Found" when Strava ingests a FIT upload.
 */
export const CLASSIC_FIT_SUBTYPE_MAX: Record<number, number> = {
  [FIT_EXERCISE_CATEGORY.benchPress]: 25,
  [FIT_EXERCISE_CATEGORY.calfRaise]: 19,
  [FIT_EXERCISE_CATEGORY.cardio]: 42,
  [FIT_EXERCISE_CATEGORY.carry]: 4,
  [FIT_EXERCISE_CATEGORY.chop]: 22,
  [FIT_EXERCISE_CATEGORY.core]: 40,
  [FIT_EXERCISE_CATEGORY.crunch]: 80,
  [FIT_EXERCISE_CATEGORY.curl]: 43,
  [FIT_EXERCISE_CATEGORY.deadlift]: 18,
  [FIT_EXERCISE_CATEGORY.flye]: 7,
  [FIT_EXERCISE_CATEGORY.hipRaise]: 42,
  [FIT_EXERCISE_CATEGORY.hipStability]: 33,
  [FIT_EXERCISE_CATEGORY.hipSwing]: 3,
  [FIT_EXERCISE_CATEGORY.hyperextension]: 36,
  [FIT_EXERCISE_CATEGORY.lateralRaise]: 31,
  [FIT_EXERCISE_CATEGORY.legCurl]: 11,
  [FIT_EXERCISE_CATEGORY.legRaise]: 19,
  [FIT_EXERCISE_CATEGORY.lunge]: 80,
  [FIT_EXERCISE_CATEGORY.olympicLift]: 28,
  [FIT_EXERCISE_CATEGORY.plank]: 124,
  [FIT_EXERCISE_CATEGORY.plyo]: 32,
  [FIT_EXERCISE_CATEGORY.pullUp]: 37,
  [FIT_EXERCISE_CATEGORY.pushUp]: 76,
  [FIT_EXERCISE_CATEGORY.row]: 33,
  [FIT_EXERCISE_CATEGORY.shoulderPress]: 23,
  [FIT_EXERCISE_CATEGORY.shoulderStability]: 32,
  [FIT_EXERCISE_CATEGORY.shrug]: 17,
  [FIT_EXERCISE_CATEGORY.sitUp]: 36,
  [FIT_EXERCISE_CATEGORY.squat]: 86,
  [FIT_EXERCISE_CATEGORY.totalBody]: 12,
  [FIT_EXERCISE_CATEGORY.tricepsExtension]: 38,
  [FIT_EXERCISE_CATEGORY.warmUp]: 30,
};

/**
 * Explicit mapping for every built-in Foundry exercise to classic FIT 20.x
 * exerciseCategory + categorySubtype identifiers so Strava populates its Exercises tab
 * and Muscle Map directly on upload.
 */
export const FOUNDRY_TO_FIT_EXERCISE: Record<string, FitExerciseMapping> = {
  // ==================== LEGS: QUADS / GLUTES / HINGE / CALVES ====================
  bb_back_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 6 }, // barbellBackSquat
  bb_front_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 8 }, // barbellFrontSquat
  goblet_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 37 }, // gobletSquat
  db_bulgarian_split_squat: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 18 }, // dumbbellBulgarianSplitSquat
  db_walking_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 77 }, // walkingDumbbellLunge
  db_reverse_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 21 }, // dumbbellLunge
  db_step_up: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 32 }, // dumbbellStepUp
  bb_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 1 }, // barbellStraightLegDeadlift
  db_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 4 }, // dumbbellStraightLegDeadlift
  single_leg_db_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 14 }, // singleLegRomanianDeadliftWithDumbbell
  bb_conventional_dl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 0 }, // barbellDeadlift
  trap_bar_deadlift: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 17 }, // trapBarDeadlift
  trap_bar_farmers_carry: { category: FIT_EXERCISE_CATEGORY.carry, categorySubtype: 1 }, // farmersWalk
  bb_hip_thrust: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 1 }, // barbellHipThrustWithBench
  kb_swing: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 23 }, // kettlebellSwing
  nordic_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 0 }, // legCurl
  db_hamstring_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  band_glute_bridge: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 11 }, // hipRaise
  standing_bb_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 17 }, // standingBarbellCalfRaise
  single_leg_db_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 16 }, // singleLegStandingDumbbellCalfRaise
  seated_db_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 7 }, // weightedSeatedCalfRaise
  leg_press: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 }, // legPress
  hack_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 9 }, // barbellHackSquat
  leg_extension: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 }, // legPress
  seated_leg_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  lying_leg_curl: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 1 }, // weightedLegCurl
  seated_calf_machine: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 7 }, // weightedSeatedCalfRaise
  hip_abduction_machine: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 29 }, // weightedStandingHipAbduction
  sissy_bw_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61 }, // squat

  // ==================== PUSH: CHEST / SHOULDERS / TRICEPS ====================
  bb_bench_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 }, // barbellBenchPress
  bb_incline_bench: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 8 }, // inclineBarbellBenchPress
  db_bench_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 6 }, // dumbbellBenchPress
  db_incline_press: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 9 }, // inclineDumbbellBenchPress
  weighted_dip: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 1 }, // weightedBenchDip
  weighted_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 }, // weightedPushUp
  bb_ohp: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 14 }, // overheadBarbellPress
  db_seated_ohp: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 17 }, // seatedDumbbellShoulderPress
  db_arnold_press: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 1 }, // arnoldPress
  landmine_press: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 4 }, // barbellShoulderPress
  db_lateral_raise: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 11 }, // leaningDumbbellLateralRaise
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
  band_tricep_pushdown: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 19 }, // ropePressdown
  cable_tricep_pushdown: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 19 }, // ropePressdown
  cable_overhead_tricep: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 5 }, // cableOverheadTricepsExtension

  // ==================== PULL: BACK / REAR DELTS / BICEPS ====================
  pull_up: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 26 }, // wideGripPullUp
  chin_up: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 3 }, // closeGripChinUp
  bb_bent_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 16 }, // reverseGripBarbellRow
  bb_pendlay_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 16 }, // reverseGripBarbellRow
  db_single_arm_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 13 }, // oneArmBentOverRow
  db_chest_supported_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 19 }, // seatedDumbbellRow
  landmine_tbar_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 28 }, // tBarRow
  inverted_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 10 }, // modifiedInvertedRow
  band_face_pull: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 5 }, // facePull
  band_pull_apart: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 6 }, // singleArmStandingCableReverseFlye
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
  weighted_plank: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 117, isTimed: true }, // weightedPlank
  dead_bug: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 2 }, // weightedDeadBug
  neck_flexion_plate: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 1 }, // neckTilts

  // ==================== BODYWEIGHT TRAVEL ESSENTIALS ====================
  bw_tempo_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61 }, // squat
  bw_reverse_lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 }, // lunge
  bw_split_squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 64 }, // staggeredSquat
  single_leg_glute_bridge: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 30 }, // singleLegHipRaise
  bw_single_leg_rdl: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 14 }, // singleLegRomanianDeadliftWithDumbbell
  bw_single_leg_calf_raise: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 }, // standingCalfRaise
  pike_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 49 }, // shoulderPushUp
  decline_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 13 }, // declinePushUp
  archer_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 69 }, // wideHandsPushUp
  diamond_pushup: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 15 }, // diamondPushUp
  bw_tricep_floor_ext: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 38 }, // tricepsExtensionOnFloor
  prone_superman_pulldown: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 13 }, // latPulldown
  towel_door_row: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 29 }, // towelGripInvertedRow
  reverse_snow_angels: { category: FIT_EXERCISE_CATEGORY.shoulderStability, categorySubtype: 8 }, // floorTRaise
  prone_y_t_w_raises: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 3 }, // bentOverLateralRaise
  isometric_towel_curl: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 36 }, // standingAlternatingDumbbellCurls
  hollow_body_hold: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 14, isTimed: true }, // extendedPlank
  side_plank: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 66, isTimed: true }, // sidePlank

  // ==================== STRETCHING & MOBILITY ====================
  mob_90_90_hip: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 10, isTimed: true }, // groiners
  mob_worlds_greatest: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 8, isTimed: true }, // elbowToFootLunge
  mob_couch_stretch: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 28, isTimed: true }, // walkingLegCradles
  mob_hamstring_floss: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 11, isTimed: true }, // invertedHamstringStretch
  mob_pigeon_pose: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 27, isTimed: true }, // walkingKneeHugs
  mob_ankle_wall_mob: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 3, isTimed: true }, // ankleDorsiflexionWithBand
  mob_thoracic_open_book: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 24, isTimed: true }, // thoracicRotation
  mob_cat_cow_child: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 7, isTimed: true }, // catCamel
  mob_doorway_pec_stretch: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 17, isTimed: true }, // shoulderCircles
  mob_dead_hang_decompress: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 15, isTimed: true }, // reachRollAndLift

  // ==================== PHYSICAL THERAPY ====================
  pt_clamshell: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 6 }, // clamBridge
  pt_monster_walk: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 29 }, // weightedStandingHipAbduction
  pt_straight_leg_raise: { category: FIT_EXERCISE_CATEGORY.legRaise, categorySubtype: 8 }, // lyingStraightLegRaise
  pt_terminal_knee_extension: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 }, // legPress
  pt_step_down: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 66 }, // stepUp
  pt_wall_sit_iso: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61, isTimed: true }, // squat
  pt_eccentric_heel_drop: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 }, // standingCalfRaise
  pt_ankle_band_4way: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 3 }, // ankleDorsiflexionWithBand
  pt_shoulder_ext_rotation: { category: FIT_EXERCISE_CATEGORY.shoulderStability, categorySubtype: 1 }, // bandExternalRotation
  pt_scapular_wall_slide: { category: FIT_EXERCISE_CATEGORY.shoulderStability, categorySubtype: 6 }, // floorIRaise
  pt_prone_ytw: { category: FIT_EXERCISE_CATEGORY.shoulderStability, categorySubtype: 8 }, // floorTRaise
  pt_bird_dog: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 1 }, // deadBug
  pt_glute_bridge_march: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 4 }, // bridgeWithLegExtension
  pt_chin_tuck: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 1 }, // neckTilts
};

export const PATTERN_FALLBACKS: Record<MovementPattern, FitExerciseMapping> = {
  squat: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 61 }, // squat
  hinge: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 1 }, // barbellStraightLegDeadlift
  lunge: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 }, // lunge
  calf: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 }, // standingCalfRaise
  horizontal_push: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 }, // barbellBenchPress
  vertical_push: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 15 }, // overheadDumbbellPress
  horizontal_pull: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 2 }, // dumbbellRow
  vertical_pull: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 26 }, // wideGripPullUp
  fly_raise: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 2 }, // dumbbellFlye
  biceps: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 37 }, // standingDumbbellBicepsCurl
  triceps: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 19 }, // ropePressdown
  core: { category: FIT_EXERCISE_CATEGORY.crunch, categorySubtype: 79 }, // weightedCrunch
  neck: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 1 }, // neckTilts
  mobility: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 8, isTimed: true }, // elbowToFootLunge
  physical_therapy: { category: FIT_EXERCISE_CATEGORY.warmUp, categorySubtype: 0 }, // quadrupedRocking
};

export const KEYWORD_RULES: Array<{ test: RegExp; mapping: FitExerciseMapping }> = [
  { test: /\bside plank\b/, mapping: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 66, isTimed: true } }, // sidePlank
  { test: /\bweighted plank\b/, mapping: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 117, isTimed: true } }, // weightedPlank
  { test: /\bplank\b/, mapping: { category: FIT_EXERCISE_CATEGORY.plank, categorySubtype: 43, isTimed: true } }, // plank
  { test: /\bback extension\b|\bhyperextension\b|\bsuperman\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hyperextension, categorySubtype: 28 } }, // weightedStaticBackExtension
  { test: /\bgood morning\b/, mapping: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 2 } }, // goodMorning
  { test: /\bincline.*(bench|press)\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 8 } }, // inclineBarbellBenchPress
  { test: /\bclose[- ]grip.*bench\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 4 } }, // closeGripBarbellBenchPress
  { test: /\bchest press\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 22 } }, // smithMachineBenchPress
  { test: /\bbench press\b/, mapping: { category: FIT_EXERCISE_CATEGORY.benchPress, categorySubtype: 1 } }, // barbellBenchPress
  { test: /\bfront squat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 8 } }, // barbellFrontSquat
  { test: /\bgoblet squat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 37 } }, // gobletSquat
  { test: /\bsplit squat\b|\bbulgarian\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 18 } }, // dumbbellBulgarianSplitSquat
  { test: /\bleg press\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 } }, // legPress
  { test: /\bleg extension\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 0 } }, // legPress
  { test: /\bsquat\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 6 } }, // barbellBackSquat
  { test: /\bstep[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.squat, categorySubtype: 66 } }, // stepUp
  { test: /\blunge\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lunge, categorySubtype: 32 } }, // lunge
  { test: /\btrap bar\b|\bhex bar\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 17 } }, // trapBarDeadlift
  { test: /\brdl\b|\bromanian\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 1 } }, // barbellStraightLegDeadlift
  { test: /\bdeadlift\b/, mapping: { category: FIT_EXERCISE_CATEGORY.deadlift, categorySubtype: 0 } }, // barbellDeadlift
  { test: /\bhip abduction\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 29 } }, // weightedStandingHipAbduction
  { test: /\bhip adduction\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 26 } }, // weightedStandingAdduction
  { test: /\bhip thrust\b|\bglute bridge\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 1 } }, // barbellHipThrustWithBench
  { test: /\bswing\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipRaise, categorySubtype: 23 } }, // kettlebellSwing
  { test: /\bleg curl\b|\bhamstring curl\b|\bnordic\b/, mapping: { category: FIT_EXERCISE_CATEGORY.legCurl, categorySubtype: 0 } }, // legCurl
  { test: /\bcalf\b/, mapping: { category: FIT_EXERCISE_CATEGORY.calfRaise, categorySubtype: 18 } }, // standingCalfRaise
  { test: /\bpull[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 26 } }, // wideGripPullUp
  { test: /\bchin[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 3 } }, // closeGripChinUp
  { test: /\blat pulldown\b|\bpulldown\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pullUp, categorySubtype: 13 } }, // latPulldown
  { test: /\bface pull\b/, mapping: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 5 } }, // facePull
  { test: /\bpull[- ]?apart\b/, mapping: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 6 } }, // singleArmStandingCableReverseFlye
  { test: /\brow\b/, mapping: { category: FIT_EXERCISE_CATEGORY.row, categorySubtype: 2 } }, // dumbbellRow
  { test: /\barnold\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 1 } }, // arnoldPress
  { test: /\boverhead press\b|\bshoulder press\b|\bmilitary press\b|\bohp\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shoulderPress, categorySubtype: 14 } }, // overheadBarbellPress
  { test: /\blateral raise\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 11 } }, // leaningDumbbellLateralRaise
  { test: /\brear delt\b/, mapping: { category: FIT_EXERCISE_CATEGORY.lateralRaise, categorySubtype: 3 } }, // bentOverLateralRaise
  { test: /\bfly\b|\bflye\b|\bpec deck\b/, mapping: { category: FIT_EXERCISE_CATEGORY.flye, categorySubtype: 2 } }, // dumbbellFlye
  { test: /\bdip\b/, mapping: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 1 } }, // weightedBenchDip
  { test: /\bpush[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.pushUp, categorySubtype: 40 } }, // weightedPushUp
  { test: /\bhammer curl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 16 } }, // dumbbellHammerCurl
  { test: /\bpreacher curl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 19 } }, // ezBarPreacherCurl
  { test: /\bcurl\b/, mapping: { category: FIT_EXERCISE_CATEGORY.curl, categorySubtype: 37 } }, // standingDumbbellBicepsCurl
  { test: /\bskullcrusher\b|\btricep\b|\bpushdown\b|\bpressdown\b/, mapping: { category: FIT_EXERCISE_CATEGORY.tricepsExtension, categorySubtype: 19 } }, // ropePressdown
  { test: /\bleg raise\b|\bknee raise\b/, mapping: { category: FIT_EXERCISE_CATEGORY.legRaise, categorySubtype: 1 } }, // hangingLegRaise
  { test: /\brollout\b|\bab wheel\b/, mapping: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 18 } }, // kneelingAbWheel
  { test: /\bpallof\b/, mapping: { category: FIT_EXERCISE_CATEGORY.core, categorySubtype: 6 } }, // cableCorePress
  { test: /\bcrunch\b/, mapping: { category: FIT_EXERCISE_CATEGORY.crunch, categorySubtype: 79 } }, // weightedCrunch
  { test: /\bsit[- ]?up\b/, mapping: { category: FIT_EXERCISE_CATEGORY.sitUp, categorySubtype: 34 } }, // weightedSitUp
  { test: /\bcarry\b|\bfarmer/, mapping: { category: FIT_EXERCISE_CATEGORY.carry, categorySubtype: 1 } }, // farmersWalk
  { test: /\bshrug\b/, mapping: { category: FIT_EXERCISE_CATEGORY.shrug, categorySubtype: 1 } }, // barbellShrug
  { test: /\bdead bug\b/, mapping: { category: FIT_EXERCISE_CATEGORY.hipStability, categorySubtype: 1 } }, // deadBug
  { test: /\bclean\b|\bsnatch\b/, mapping: { category: FIT_EXERCISE_CATEGORY.olympicLift, categorySubtype: 0 } }, // barbellHangPowerClean
];

/**
 * Resolves any built-in or custom Foundry exercise into a classic FIT 20.x exercise mapping
 * for direct Strava workout recognition.
 */
export function resolveFitExercise(
  def?: ExerciseDef,
  fallbackId?: string
): FitExerciseMapping {
  const id = def?.id ?? fallbackId;
  if (id) {
    const direct = FOUNDRY_TO_FIT_EXERCISE[id];
    if (direct) return direct;
  }

  const candidateName = (
    def?.name ??
    (fallbackId ? fallbackId.replace(/_/g, ' ') : '')
  ).toLowerCase();

  if (candidateName) {
    for (const rule of KEYWORD_RULES) {
      if (rule.test.test(candidateName)) {
        return rule.mapping;
      }
    }
  }

  if (def?.movementPattern) {
    return (
      PATTERN_FALLBACKS[def.movementPattern] ?? {
        category: FIT_EXERCISE_CATEGORY.totalBody,
        categorySubtype: 0,
      }
    );
  }

  return { category: FIT_EXERCISE_CATEGORY.totalBody, categorySubtype: 0 };
}
