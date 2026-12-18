export const EXERCISE_IMAGE_CACHE_NAME = 'foundry-exercise-images-v1';
export const EXERCISE_MOTION_CACHE_NAME = 'foundry-exercise-motion-v1';

/**
 * Explicit opt-in set of exercise IDs whose looping `.mp4` clips have been
 * uploaded to R2 (`foundry-exercise-media`), preventing 404 requests for static lifts.
 */
export const ANIMATED_EXERCISE_IDS: ReadonlySet<string> = new Set<string>([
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
]);

export interface ExercisePoseMedia {
  id: string;
  filename: string;
  figure: 'male' | 'female';
  alt: string;
  caption: string;
}

const EXERCISE_POSE_ENTRIES: Record<string, ExercisePoseMedia> = {
  "bb_back_squat": {
    id: "bb_back_squat",
    filename: "bb_back_squat.jpg",
    figure: "male",
    alt: "Illustration of Barbell Back Squat proper form and position",
    caption: "Brace 360\u00b0, sit between hips, knees track over toes to parallel or below.",
  },
  "bb_front_squat": {
    id: "bb_front_squat",
    filename: "bb_front_squat.jpg",
    figure: "female",
    alt: "Illustration of Barbell Front Squat proper form and position",
    caption: "Elbows high, torso upright, drive straight up through mid-foot.",
  },
  "goblet_squat": {
    id: "goblet_squat",
    filename: "goblet_squat.jpg",
    figure: "male",
    alt: "Illustration of Dumbbell Goblet Squat proper form and position",
    caption: "Cup dumbbell tight to chest, keep elbows tucked inside knees at bottom.",
  },
  "db_bulgarian_split_squat": {
    id: "db_bulgarian_split_squat",
    filename: "db_bulgarian_split_squat.jpg",
    figure: "female",
    alt: "Illustration of Bulgarian Split Squat proper form and position",
    caption: "Slight forward torso lean for glutes or upright for quads; control 2s down.",
  },
  "db_walking_lunge": {
    id: "db_walking_lunge",
    filename: "db_walking_lunge.jpg",
    figure: "male",
    alt: "Illustration of Dumbbell Walking Lunge proper form and position",
    caption: "Long controlled stride, front shin vertical, push through whole front foot.",
  },
  "db_reverse_lunge": {
    id: "db_reverse_lunge",
    filename: "db_reverse_lunge.jpg",
    figure: "female",
    alt: "Illustration of Dumbbell Reverse Lunge proper form and position",
    caption: "Step back softly, keep 85% weight over front heel, knee-friendly deceleration.",
  },
  "db_step_up": {
    id: "db_step_up",
    filename: "db_step_up.jpg",
    figure: "male",
    alt: "Illustration of Weighted Box Step-Up proper form and position",
    caption: "Drive solely through top heel without pushing off the trailing toe.",
  },
  "bb_rdl": {
    id: "bb_rdl",
    filename: "bb_rdl.jpg",
    figure: "female",
    alt: "Illustration of Barbell Romanian Deadlift proper form and position",
    caption: "Soft knee unlock, push hips straight back until hamstrings stretch, bar skims thighs.",
  },
  "db_rdl": {
    id: "db_rdl",
    filename: "db_rdl.jpg",
    figure: "male",
    alt: "Illustration of Dumbbell Romanian Deadlift proper form and position",
    caption: "Lats packed, hinge hips back slowly, snap hips through without hyperextending.",
  },
  "single_leg_db_rdl": {
    id: "single_leg_db_rdl",
    filename: "single_leg_db_rdl.jpg",
    figure: "female",
    alt: "Illustration of Single-Leg Dumbbell RDL proper form and position",
    caption: "Keep pelvis square to floor; hinge like a pendulum and drive through standing heel.",
  },
  "bb_conventional_dl": {
    id: "bb_conventional_dl",
    filename: "bb_conventional_dl.jpg",
    figure: "male",
    alt: "Illustration of Barbell Deadlift proper form and position",
    caption: "Pull slack out of bar, lats tight, push the floor away with legs.",
  },
  "trap_bar_deadlift": {
    id: "trap_bar_deadlift",
    filename: "trap_bar_deadlift.jpg",
    figure: "female",
    alt: "Illustration of Trap Bar (Hex Bar) Deadlift proper form and position",
    caption: "Center handles in line with mid-foot, chest tall, drive floor away without rounding.",
  },
  "trap_bar_farmers_carry": {
    id: "trap_bar_farmers_carry",
    filename: "trap_bar_farmers_carry.jpg",
    figure: "male",
    alt: "Illustration of Trap Bar Loaded Carry proper form and position",
    caption: "Walk brisk 30\u201340 yards tall with packed shoulders and brisk midfoot steps.",
  },
  "bb_hip_thrust": {
    id: "bb_hip_thrust",
    filename: "bb_hip_thrust.jpg",
    figure: "female",
    alt: "Illustration of Barbell Hip Thrust proper form and position",
    caption: "Shins vertical at top, ribs tucked down, pause 1s at full glute lockout.",
  },
  "kb_swing": {
    id: "kb_swing",
    filename: "kb_swing.jpg",
    figure: "male",
    alt: "Illustration of Kettlebell Swing proper form and position",
    caption: "Crisp hip snap, arms act like ropes, bell floats to chest height.",
  },
  "nordic_curl": {
    id: "nordic_curl",
    filename: "nordic_curl.jpg",
    figure: "female",
    alt: "Illustration of Nordic / Eccentric Hamstring Curl proper form and position",
    caption: "Anchor heels, hips straight, lower torso as slowly as possible to floor.",
  },
  "db_hamstring_curl": {
    id: "db_hamstring_curl",
    filename: "db_hamstring_curl.jpg",
    figure: "male",
    alt: "Illustration of Dumbbell Prone Leg Curl proper form and position",
    caption: "Pinch dumbbell between feet on bench, curl smoothly and lower for 3s.",
  },
  "band_glute_bridge": {
    id: "band_glute_bridge",
    filename: "band_glute_bridge.jpg",
    figure: "female",
    alt: "Illustration of Banded Single-Leg Glute Bridge proper form and position",
    caption: "Band above knees, drive through heel without lumbar arching.",
  },
  "standing_bb_calf_raise": {
    id: "standing_bb_calf_raise",
    filename: "standing_bb_calf_raise.jpg",
    figure: "male",
    alt: "Illustration of Standing Barbell Calf Raise proper form and position",
    caption: "Full 2s stretch at bottom, pause 1s at peak contraction on big toe.",
  },
  "single_leg_db_calf_raise": {
    id: "single_leg_db_calf_raise",
    filename: "single_leg_db_calf_raise.jpg",
    figure: "female",
    alt: "Illustration of Single-Leg Dumbbell Calf Raise proper form and position",
    caption: "Stand on plate or step edge; slow 3s eccentric for Achilles tendon resilience.",
  },
  "seated_db_calf_raise": {
    id: "seated_db_calf_raise",
    filename: "seated_db_calf_raise.jpg",
    figure: "male",
    alt: "Illustration of Seated Bent-Knee DB Calf Raise (Soleus) proper form and position",
    caption: "Rest dumbbells on knees, knees at 90\u00b0 to isolate deep soleus for running.",
  },
  "leg_press": {
    id: "leg_press",
    filename: "leg_press.jpg",
    figure: "female",
    alt: "Illustration of Leg Press proper form and position",
    caption: "Keep lower back glued to pad; lower sled until knees reach ~100\u00b0.",
  },
  "hack_squat": {
    id: "hack_squat",
    filename: "hack_squat.jpg",
    figure: "male",
    alt: "Illustration of Hack Squat Machine proper form and position",
    caption: "Feet slightly low for quad bias, control descent and drive heels into sled.",
  },
  "leg_extension": {
    id: "leg_extension",
    filename: "leg_extension.jpg",
    figure: "female",
    alt: "Illustration of Leg Extension proper form and position",
    caption: "Align knee with machine pivot; squeeze quads 1s at top, control descent.",
  },
  "seated_leg_curl": {
    id: "seated_leg_curl",
    filename: "seated_leg_curl.jpg",
    figure: "male",
    alt: "Illustration of Seated Leg Curl proper form and position",
    caption: "Lock thigh pad snugly, curl fully behind seat, 2\u20133s controlled return.",
  },
  "lying_leg_curl": {
    id: "lying_leg_curl",
    filename: "lying_leg_curl.jpg",
    figure: "female",
    alt: "Illustration of Lying Leg Curl proper form and position",
    caption: "Press hips into bench so glutes don\u2019t lift as heels curl.",
  },
  "seated_calf_machine": {
    id: "seated_calf_machine",
    filename: "seated_calf_machine.jpg",
    figure: "male",
    alt: "Illustration of Seated Calf Raise Machine proper form and position",
    caption: "Pause at full bottom stretch to eliminate Achilles bounce.",
  },
  "hip_abduction_machine": {
    id: "hip_abduction_machine",
    filename: "hip_abduction_machine.jpg",
    figure: "female",
    alt: "Illustration of Hip Abduction Machine proper form and position",
    caption: "Sit upright, drive knees outward smoothly to target glute medius.",
  },
  "sissy_bw_squat": {
    id: "sissy_bw_squat",
    filename: "sissy_bw_squat.jpg",
    figure: "male",
    alt: "Illustration of Heels-Elevated DB Squat proper form and position",
    caption: "Heels elevated on 5 lb plates, knees travel forward over toes under control.",
  },
  "bb_bench_press": {
    id: "bb_bench_press",
    filename: "bb_bench_press.jpg",
    figure: "female",
    alt: "Illustration of Barbell Bench Press proper form and position",
    caption: "Shoulder blades pinned back and down, bar touches lower sternum, drive feet.",
  },
  "bb_incline_bench": {
    id: "bb_incline_bench",
    filename: "bb_incline_bench.jpg",
    figure: "male",
    alt: "Illustration of Barbell Incline Bench Press proper form and position",
    caption: "30\u00b0 bench angle, lower bar to upper chest with elbows ~45\u00b0 tucked.",
  },
  "db_bench_press": {
    id: "db_bench_press",
    filename: "db_bench_press.jpg",
    figure: "female",
    alt: "Illustration of Dumbbell Flat Bench Press proper form and position",
    caption: "Deep stretch at chest level, press up in a slight arc without clanking.",
  },
  "db_incline_press": {
    id: "db_incline_press",
    filename: "db_incline_press.jpg",
    figure: "male",
    alt: "Illustration of Dumbbell Incline Press proper form and position",
    caption: "Set bench 30\u00b0, keep forearms vertical from bottom to lockout.",
  },
  "weighted_dip": {
    id: "weighted_dip",
    filename: "weighted_dip.jpg",
    figure: "female",
    alt: "Illustration of Parallel Bar Dips proper form and position",
    caption: "Slight forward lean for chest or upright for triceps; lower to 90\u00b0 elbow bend.",
  },
  "weighted_pushup": {
    id: "weighted_pushup",
    filename: "weighted_pushup.jpg",
    figure: "male",
    alt: "Illustration of Deficit / Weighted Push-Ups proper form and position",
    caption: "Rigid plank line, elbows 45\u00b0, chest touches floor or between dumbbells.",
  },
  "bb_ohp": {
    id: "bb_ohp",
    filename: "bb_ohp.jpg",
    figure: "female",
    alt: "Illustration of Standing Barbell Overhead Press proper form and position",
    caption: "Squeeze glutes & abs tight, lower bar behind head to nape, and press straight overhead.",
  },
  "db_seated_ohp": {
    id: "db_seated_ohp",
    filename: "db_seated_ohp.jpg",
    figure: "male",
    alt: "Illustration of Seated Dumbbell Shoulder Press proper form and position",
    caption: "Bench at 75\u201380\u00b0, keep elbows slightly in front of torso (scapular plane).",
  },
  "db_arnold_press": {
    id: "db_arnold_press",
    filename: "db_arnold_press.jpg",
    figure: "female",
    alt: "Illustration of Dumbbell Arnold Press proper form and position",
    caption: "Start palms facing you, smoothly rotate outward as you press overhead.",
  },
  "landmine_press": {
    id: "landmine_press",
    filename: "landmine_press.jpg",
    figure: "male",
    alt: "Illustration of Half-Kneeling Landmine Press proper form and position",
    caption: "Shoulder-friendly arc; reach long at the top without shrugging ear to shoulder.",
  },
  "db_lateral_raise": {
    id: "db_lateral_raise",
    filename: "db_lateral_raise.jpg",
    figure: "female",
    alt: "Illustration of Dumbbell Lateral Raise proper form and position",
    caption: "Lead with elbows slightly forward, pause at shoulder height, control down.",
  },
  "db_rear_delt_fly": {
    id: "db_rear_delt_fly",
    filename: "db_rear_delt_fly.jpg",
    figure: "male",
    alt: "Illustration of Bent-Over Dumbbell Rear Delt Fly proper form and position",
    caption: "Hinge chest near parallel, sweep dumbbells wide without swinging torso.",
  },
  "db_incline_fly": {
    id: "db_incline_fly",
    filename: "db_incline_fly.jpg",
    figure: "female",
    alt: "Illustration of Incline Dumbbell Chest Fly proper form and position",
    caption: "Soft locked elbow angle, feel deep stretch across upper pecs, hug a barrel up.",
  },
  "machine_chest_press": {
    id: "machine_chest_press",
    filename: "machine_chest_press.jpg",
    figure: "male",
    alt: "Illustration of Machine Chest Press proper form and position",
    caption: "Seat height puts handles at mid-chest; control eccentric to full stretch.",
  },
  "machine_shoulder_press": {
    id: "machine_shoulder_press",
    filename: "machine_shoulder_press.jpg",
    figure: "female",
    alt: "Illustration of Machine Shoulder Press proper form and position",
    caption: "Keep upper back planted on pad; drive cleanly overhead without shrugging.",
  },
  "cable_chest_fly": {
    id: "cable_chest_fly",
    filename: "cable_chest_fly.jpg",
    figure: "male",
    alt: "Illustration of Cable Chest Fly proper form and position",
    caption: "Step into staggered stance, bring hands together cleanly at sternum height.",
  },
  "pec_deck": {
    id: "pec_deck",
    filename: "pec_deck.jpg",
    figure: "female",
    alt: "Illustration of Pec Deck Fly Machine proper form and position",
    caption: "Think of bringing inner elbows together rather than just hands.",
  },
  "cable_lateral_raise": {
    id: "cable_lateral_raise",
    filename: "cable_lateral_raise.jpg",
    figure: "male",
    alt: "Illustration of Cable Lateral Raise proper form and position",
    caption: "Set pulley at wrist height; constant tension through full lateral arc.",
  },
  "bb_close_grip_bench": {
    id: "bb_close_grip_bench",
    filename: "bb_close_grip_bench.jpg",
    figure: "female",
    alt: "Illustration of Close-Grip Barbell Bench Press proper form and position",
    caption: "Hands shoulder-width, tuck elbows close to ribs, press straight to lockout.",
  },
  "ez_skullcrusher": {
    id: "ez_skullcrusher",
    filename: "ez_skullcrusher.jpg",
    figure: "male",
    alt: "Illustration of Barbell / DB Skullcrushers proper form and position",
    caption: "Upper arms angled slightly back behind vertical to keep tension on long head.",
  },
  "db_overhead_tricep_ext": {
    id: "db_overhead_tricep_ext",
    filename: "db_overhead_tricep_ext.jpg",
    figure: "female",
    alt: "Illustration of Overhead Dumbbell Tricep Extension proper form and position",
    caption: "Lower dumbbell deep behind head for maximum stretch; flare elbows minimally.",
  },
  "band_tricep_pushdown": {
    id: "band_tricep_pushdown",
    filename: "band_tricep_pushdown.jpg",
    figure: "male",
    alt: "Illustration of Band Tricep Pushdown proper form and position",
    caption: "Pin elbows to ribs, lock triceps hard at the bottom and spread hands slightly.",
  },
  "cable_tricep_pushdown": {
    id: "cable_tricep_pushdown",
    filename: "cable_tricep_pushdown.jpg",
    figure: "female",
    alt: "Illustration of Cable Rope Tricep Pushdown proper form and position",
    caption: "Keep upper arms motionless; split rope at bottom and squeeze 1s.",
  },
  "cable_overhead_tricep": {
    id: "cable_overhead_tricep",
    filename: "cable_overhead_tricep.jpg",
    figure: "male",
    alt: "Illustration of Cable Overhead Rope Extension proper form and position",
    caption: "Step forward into split stance, extend cleanly forward and upward.",
  },
  "pull_up": {
    id: "pull_up",
    filename: "pull_up.jpg",
    figure: "female",
    alt: "Illustration of Pull-Ups (Pronated) proper form and position",
    caption: "Dead hang start, drive chest toward bar by pulling elbows down to hips.",
  },
  "chin_up": {
    id: "chin_up",
    filename: "chin_up.jpg",
    figure: "male",
    alt: "Illustration of Chin-Ups (Supinated) proper form and position",
    caption: "Shoulder-width underhand grip, full extension at bottom, chin clears bar.",
  },
  "bb_bent_row": {
    id: "bb_bent_row",
    filename: "bb_bent_row.jpg",
    figure: "female",
    alt: "Illustration of Barbell Bent-Over Row proper form and position",
    caption: "45\u00b0 torso hinge, pull bar to belly button and pause briefly against torso.",
  },
  "bb_pendlay_row": {
    id: "bb_pendlay_row",
    filename: "bb_pendlay_row.jpg",
    figure: "male",
    alt: "Illustration of Pendlay Row (From Floor) proper form and position",
    caption: "Torso parallel to floor, explosive pull to lower chest, reset dead stop on floor.",
  },
  "db_single_arm_row": {
    id: "db_single_arm_row",
    filename: "db_single_arm_row.jpg",
    figure: "female",
    alt: "Illustration of Single-Arm Dumbbell Row proper form and position",
    caption: "Brace on bench, row dumbbell toward hip pocket with full lat stretch at bottom.",
  },
  "db_chest_supported_row": {
    id: "db_chest_supported_row",
    filename: "db_chest_supported_row.jpg",
    figure: "male",
    alt: "Illustration of Incline Chest-Supported DB Row proper form and position",
    caption: "Chest flat on 30\u201345\u00b0 incline bench, zero lower-back fatigue, squeeze shoulder blades.",
  },
  "landmine_tbar_row": {
    id: "landmine_tbar_row",
    filename: "landmine_tbar_row.jpg",
    figure: "female",
    alt: "Illustration of Landmine Row proper form and position",
    caption: "Keep chest proud and neutral spine; drive elbows past torso.",
  },
  "inverted_row": {
    id: "inverted_row",
    filename: "inverted_row.jpg",
    figure: "male",
    alt: "Illustration of Inverted Barbell Row proper form and position",
    caption: "Bar set in rack at hip height; body rigid like a plank, pull chest to bar.",
  },
  "band_face_pull": {
    id: "band_face_pull",
    filename: "band_face_pull.jpg",
    figure: "female",
    alt: "Illustration of Band Face Pull + External Rotation proper form and position",
    caption: "Pull toward forehead while rotating thumbs back into a double-biceps pose.",
  },
  "band_pull_apart": {
    id: "band_pull_apart",
    filename: "band_pull_apart.jpg",
    figure: "male",
    alt: "Illustration of Band Pull-Apart proper form and position",
    caption: "Arms straight at chest height, pull band across sternum squeezing mid-traps.",
  },
  "lat_pulldown": {
    id: "lat_pulldown",
    filename: "lat_pulldown.jpg",
    figure: "female",
    alt: "Illustration of Lat Pulldown proper form and position",
    caption: "Slight lean back, pull elbows down toward front pockets to upper chest.",
  },
  "seated_cable_row": {
    id: "seated_cable_row",
    filename: "seated_cable_row.jpg",
    figure: "male",
    alt: "Illustration of Seated Cable Row proper form and position",
    caption: "Stay tall, allow shoulder blades to protract forward slightly before rowing.",
  },
  "machine_row": {
    id: "machine_row",
    filename: "machine_row.jpg",
    figure: "female",
    alt: "Illustration of Chest-Supported Row Machine proper form and position",
    caption: "Keep chest pressed firmly into pad; avoid jerking with torso momentum.",
  },
  "cable_face_pull": {
    id: "cable_face_pull",
    filename: "cable_face_pull.jpg",
    figure: "male",
    alt: "Illustration of Cable Face Pull proper form and position",
    caption: "Rope at eye height, pull handles past ears with high elbows.",
  },
  "bb_curl": {
    id: "bb_curl",
    filename: "bb_curl.jpg",
    figure: "female",
    alt: "Illustration of Barbell Bicep Curl proper form and position",
    caption: "Elbows pinned at sides, curl without swinging hips, 2s controlled lower.",
  },
  "db_incline_curl": {
    id: "db_incline_curl",
    filename: "db_incline_curl.jpg",
    figure: "male",
    alt: "Illustration of Incline Dumbbell Curl proper form and position",
    caption: "45\u00b0 bench lets arms hang straight down for a big long-head stretch.",
  },
  "db_hammer_curl": {
    id: "db_hammer_curl",
    filename: "db_hammer_curl.jpg",
    figure: "female",
    alt: "Illustration of Dumbbell Hammer Curl proper form and position",
    caption: "Neutral palms facing each other; great for brachialis and forearm balance.",
  },
  "db_alternating_curl": {
    id: "db_alternating_curl",
    filename: "db_alternating_curl.jpg",
    figure: "male",
    alt: "Illustration of Standing Dumbbell Curl proper form and position",
    caption: "Supinate pinky upward as you curl; keep shoulders packed down.",
  },
  "cable_curl": {
    id: "cable_curl",
    filename: "cable_curl.jpg",
    figure: "female",
    alt: "Illustration of Cable Straight-Bar Curl proper form and position",
    caption: "Step back slightly for tension at full arm extension.",
  },
  "preacher_curl_machine": {
    id: "preacher_curl_machine",
    filename: "preacher_curl_machine.jpg",
    figure: "male",
    alt: "Illustration of Preacher Curl Machine proper form and position",
    caption: "Armpits flush on top of pad; control bottom inch without snapping elbows.",
  },
  "hanging_leg_raise": {
    id: "hanging_leg_raise",
    filename: "hanging_leg_raise.jpg",
    figure: "female",
    alt: "Illustration of Hanging Knee / Leg Raise proper form and position",
    caption: "Posteriorly tilt pelvis (curl tailbone up) rather than just swinging hip flexors.",
  },
  "ab_wheel_rollout": {
    id: "ab_wheel_rollout",
    filename: "ab_wheel_rollout.jpg",
    figure: "male",
    alt: "Illustration of Ab Wheel / Barbell Rollout proper form and position",
    caption: "Keep ribs tucked and glutes squeezed; only roll as far as low back stays flat.",
  },
  "band_pallof_press": {
    id: "band_pallof_press",
    filename: "band_pallof_press.jpg",
    figure: "female",
    alt: "Illustration of Anti-Rotation Pallof Press (Band) proper form and position",
    caption: "Press straight out from sternum and hold 2s resisting torso twist; runner staple.",
  },
  "cable_pallof_press": {
    id: "cable_pallof_press",
    filename: "cable_pallof_press.jpg",
    figure: "male",
    alt: "Illustration of Cable Pallof Press proper form and position",
    caption: "Athletic quarter-squat stance, resist lateral pull for 2s at full extension.",
  },
  "suitcase_carry": {
    id: "suitcase_carry",
    filename: "suitcase_carry.jpg",
    figure: "female",
    alt: "Illustration of Heavy Dumbbell Suitcase Carry proper form and position",
    caption: "Walk 30\u201340 yards tall without leaning toward or away from the heavy side.",
  },
  "weighted_plank": {
    id: "weighted_plank",
    filename: "weighted_plank.jpg",
    figure: "male",
    alt: "Illustration of Hardstyle / Weighted Forearm Plank proper form and position",
    caption: "Pull elbows toward toes and squeeze glutes hard (count seconds as reps, e.g. 45s).",
  },
  "dead_bug": {
    id: "dead_bug",
    filename: "dead_bug.jpg",
    figure: "female",
    alt: "Illustration of Weighted Dead Bug proper form and position",
    caption: "Smash lower back into floor throughout every opposite arm/leg reach.",
  },
  "neck_flexion_plate": {
    id: "neck_flexion_plate",
    filename: "neck_flexion_plate.jpg",
    figure: "male",
    alt: "Illustration of Plate / Bodyweight Neck Flexion & Extension proper form and position",
    caption: "Controlled full range off bench edge; use light plate/towel and zero jerking.",
  },
  "bw_tempo_squat": {
    id: "bw_tempo_squat",
    filename: "bw_tempo_squat.jpg",
    figure: "female",
    alt: "Illustration of Bodyweight Tempo Squat proper form and position",
    caption: "3-second eccentric down to parallel, 1-second pause, drive up smoothly.",
  },
  "bw_reverse_lunge": {
    id: "bw_reverse_lunge",
    filename: "bw_reverse_lunge.jpg",
    figure: "male",
    alt: "Illustration of Bodyweight Reverse Lunge proper form and position",
    caption: "Step straight back into a 90/90 lunge and drive through the front midfoot.",
  },
  "bw_split_squat": {
    id: "bw_split_squat",
    filename: "bw_split_squat.jpg",
    figure: "female",
    alt: "Illustration of Bodyweight Split Squat proper form and position",
    caption: "Stay tall in a staggered stance and drop rear knee smoothly toward floor.",
  },
  "single_leg_glute_bridge": {
    id: "single_leg_glute_bridge",
    filename: "single_leg_glute_bridge.jpg",
    figure: "male",
    alt: "Illustration of Single-Leg Glute Bridge proper form and position",
    caption: "Drive through planted heel and squeeze glute at lockout without arching low back.",
  },
  "bw_single_leg_rdl": {
    id: "bw_single_leg_rdl",
    filename: "bw_single_leg_rdl.jpg",
    figure: "female",
    alt: "Illustration of Bodyweight Single-Leg RDL proper form and position",
    caption: "Hinge hips back cleanly on one leg while keeping pelvis square to the floor.",
  },
  "bw_single_leg_calf_raise": {
    id: "bw_single_leg_calf_raise",
    filename: "bw_single_leg_calf_raise.jpg",
    figure: "male",
    alt: "Illustration of Single-Leg Bodyweight Calf Raise proper form and position",
    caption: "Use fingertip wall balance, slow stretch down, and 2-second squeeze at top.",
  },
  "pike_pushup": {
    id: "pike_pushup",
    filename: "pike_pushup.jpg",
    figure: "female",
    alt: "Illustration of Pike Push-Up proper form and position",
    caption: "Pike hips high and lower crown of head forward of hands, then press straight up.",
  },
  "decline_pushup": {
    id: "decline_pushup",
    filename: "decline_pushup.jpg",
    figure: "male",
    alt: "Illustration of Feet-Elevated Push-Up proper form and position",
    caption: "Elevate feet on bed/chair/step, keep ribs tucked, and lower chest cleanly.",
  },
  "archer_pushup": {
    id: "archer_pushup",
    filename: "archer_pushup.jpg",
    figure: "female",
    alt: "Illustration of Archer Push-Up proper form and position",
    caption: "Wide hand stance; shift weight smoothly toward working arm while opposite arm assists.",
  },
  "diamond_pushup": {
    id: "diamond_pushup",
    filename: "diamond_pushup.jpg",
    figure: "male",
    alt: "Illustration of Diamond Push-Up proper form and position",
    caption: "Keep elbows tucked close as sternum taps thumbs, locking out triceps at top.",
  },
  "bw_tricep_floor_ext": {
    id: "bw_tricep_floor_ext",
    filename: "bw_tricep_floor_ext.jpg",
    figure: "female",
    alt: "Illustration of Bodyweight Triceps Extension proper form and position",
    caption: "Hinge forearms down to the floor or sturdy counter edge and extend cleanly.",
  },
  "prone_superman_pulldown": {
    id: "prone_superman_pulldown",
    filename: "prone_superman_pulldown.jpg",
    figure: "male",
    alt: "Illustration of Prone Floor Lat Pulldown proper form and position",
    caption: "Lie face down with chest lifted slightly and drive elbows hard toward back pockets.",
  },
  "towel_door_row": {
    id: "towel_door_row",
    filename: "towel_door_row.jpg",
    figure: "female",
    alt: "Illustration of Towel / Sheet Isometric Row proper form and position",
    caption: "Lean back tensioning a towel/anchor and pull shoulder blades together slowly.",
  },
  "reverse_snow_angels": {
    id: "reverse_snow_angels",
    filename: "reverse_snow_angels.jpg",
    figure: "male",
    alt: "Illustration of Reverse Snow Angels proper form and position",
    caption: "Lie prone, hover thumbs off floor, and sweep arms overhead to hips squeezing mid-back.",
  },
  "prone_y_t_w_raises": {
    id: "prone_y_t_w_raises",
    filename: "prone_y_t_w_raises.jpg",
    figure: "female",
    alt: "Illustration of Prone Y-T-W Raises proper form and position",
    caption: "Keep forehead hovering above floor and cycle slow Y, T, and W rear-delt squeezes.",
  },
  "isometric_towel_curl": {
    id: "isometric_towel_curl",
    filename: "isometric_towel_curl.jpg",
    figure: "male",
    alt: "Illustration of Self-Resisted Towel Curl proper form and position",
    caption: "Loop towel under front foot or thigh and match tension smoothly through full curl range.",
  },
  "hollow_body_hold": {
    id: "hollow_body_hold",
    filename: "hollow_body_hold.jpg",
    figure: "female",
    alt: "Illustration of Hollow Body Hold proper form and position",
    caption: "Press low back firmly into floor while reaching arms and extended legs long.",
  },
  "side_plank": {
    id: "side_plank",
    filename: "side_plank.jpg",
    figure: "male",
    alt: "Illustration of Side Plank Hold proper form and position",
    caption: "Stack hips and shoulders vertically and hold straight body line on forearm.",
  },
  "mob_90_90_hip": {
    id: "mob_90_90_hip",
    filename: "mob_90_90_hip.jpg",
    figure: "male",
    alt: "Illustration of seated 90/90 hip switch stretch position",
    caption: "Seated tall with front shin parallel and rear hip bent at 90 degrees.",
  },
  "mob_worlds_greatest": {
    id: "mob_worlds_greatest",
    filename: "mob_worlds_greatest.jpg",
    figure: "male",
    alt: "Illustration of World\u2019s Greatest Stretch runner lunge with thoracic rotation",
    caption: "Deep runner lunge with opposite hand planted and inside arm reaching skyward.",
  },
  "mob_couch_stretch": {
    id: "mob_couch_stretch",
    filename: "mob_couch_stretch.jpg",
    figure: "male",
    alt: "Illustration of half-kneeling hip flexor couch stretch with rear foot elevated",
    caption: "Tuck pelvis gently while driving rear hip forward against elevated shin.",
  },
  "mob_hamstring_floss": {
    id: "mob_hamstring_floss",
    filename: "mob_hamstring_floss.jpg",
    figure: "male",
    alt: "Illustration of supine active hamstring stretch and nerve floss",
    caption: "Lie flat, support behind the raised thigh, and flex toes gently at tension.",
  },
  "mob_pigeon_pose": {
    id: "mob_pigeon_pose",
    filename: "mob_pigeon_pose.jpg",
    figure: "male",
    alt: "Illustration of floor pigeon glute stretch position",
    caption: "Fold front shin diagonally across mat and keep hips square to floor.",
  },
  "mob_ankle_wall_mob": {
    id: "mob_ankle_wall_mob",
    filename: "mob_ankle_wall_mob.jpg",
    figure: "male",
    alt: "Illustration of half-kneeling knee-to-wall ankle dorsiflexion drill",
    caption: "Keep front heel pinned flat while gliding knee smoothly toward wall.",
  },
  "mob_thoracic_open_book": {
    id: "mob_thoracic_open_book",
    filename: "mob_thoracic_open_book.jpg",
    figure: "male",
    alt: "Illustration of side-lying thoracic open-book rotation stretch",
    caption: "Keep top knee grounded and follow opening arm cleanly with your gaze.",
  },
  "mob_cat_cow_child": {
    id: "mob_cat_cow_child",
    filename: "mob_cat_cow_child.jpg",
    figure: "male",
    alt: "Illustration of quadruped cat-cow and child\u2019s pose spinal mobility flow",
    caption: "Articulate ribs and pelvis smoothly before sinking hips toward heels.",
  },
  "mob_doorway_pec_stretch": {
    id: "mob_doorway_pec_stretch",
    filename: "mob_doorway_pec_stretch.jpg",
    figure: "male",
    alt: "Illustration of doorway chest and anterior shoulder stretch",
    caption: "Brace forearm against upright frame and lean chest forward gently.",
  },
  "mob_dead_hang_decompress": {
    id: "mob_dead_hang_decompress",
    filename: "mob_dead_hang_decompress.jpg",
    figure: "male",
    alt: "Illustration of overhead dead hang spine and lat decompression",
    caption: "Relax ribs and shoulders overhead while breathing slowly through nose.",
  },
  "pt_clamshell": {
    id: "pt_clamshell",
    filename: "pt_clamshell.jpg",
    figure: "female",
    alt: "Illustration of Side-Lying Band Clamshell physical therapy drill",
    caption: "Keep hips stacked vertically and open top knee calmly against the mini band.",
  },
  "pt_monster_walk": {
    id: "pt_monster_walk",
    filename: "pt_monster_walk.jpg",
    figure: "male",
    alt: "Illustration of Lateral Band Monster Walk physical therapy drill",
    caption: "Hold an athletic quarter-squat and step laterally while keeping tension on band.",
  },
  "pt_straight_leg_raise": {
    id: "pt_straight_leg_raise",
    filename: "pt_straight_leg_raise.jpg",
    figure: "female",
    alt: "Illustration of Supine Straight Leg Raise physical therapy drill",
    caption: "Lock knee completely straight by squeezing quad before lifting to opposite knee height.",
  },
  "pt_terminal_knee_extension": {
    id: "pt_terminal_knee_extension",
    filename: "pt_terminal_knee_extension.jpg",
    figure: "male",
    alt: "Illustration of Terminal Knee Extension with resistance band",
    caption: "Press back of knee straight against band tension while keeping heel grounded.",
  },
  "pt_step_down": {
    id: "pt_step_down",
    filename: "pt_step_down.jpg",
    figure: "female",
    alt: "Illustration of Eccentric Single-Leg Step-Down physical therapy drill",
    caption: "Track stance knee over second toe and lower opposite heel cleanly for 3 seconds.",
  },
  "pt_wall_sit_iso": {
    id: "pt_wall_sit_iso",
    filename: "pt_wall_sit_iso.jpg",
    figure: "male",
    alt: "Illustration of Isometric Wall Sit Hold physical therapy drill",
    caption: "Stack knees over ankles in a pain-free angle with spine supported cleanly against wall.",
  },
  "pt_eccentric_heel_drop": {
    id: "pt_eccentric_heel_drop",
    filename: "pt_eccentric_heel_drop.jpg",
    figure: "female",
    alt: "Illustration of Alfredson Eccentric Heel Drop physical therapy drill",
    caption: "Lower heel slowly over 3–4 seconds off the step edge for tendon resilience.",
  },
  "pt_ankle_band_4way": {
    id: "pt_ankle_band_4way",
    filename: "pt_ankle_band_4way.jpg",
    figure: "male",
    alt: "Illustration of 4-Way Banded Ankle Strengthening drill",
    caption: "Keep shin still and move solely from the ankle joint through smooth resistance.",
  },
  "pt_shoulder_ext_rotation": {
    id: "pt_shoulder_ext_rotation",
    filename: "pt_shoulder_ext_rotation.jpg",
    figure: "female",
    alt: "Illustration of Band Shoulder External Rotation rotator cuff drill",
    caption: "Pin elbow at 90\u00b0 against your ribs and rotate forearm gently outward.",
  },
  "pt_scapular_wall_slide": {
    id: "pt_scapular_wall_slide",
    filename: "pt_scapular_wall_slide.jpg",
    figure: "male",
    alt: "Illustration of Scapular Wall Slide shoulder rehab drill",
    caption: "Keep lower ribs tucked and glide forearms smoothly upward against the wall.",
  },
  "pt_prone_ytw": {
    id: "pt_prone_ytw",
    filename: "pt_prone_ytw.jpg",
    figure: "female",
    alt: "Illustration of Prone Y-T-W Scapular Raises physical therapy drill",
    caption: "Set shoulder blades down and back before lifting arms gently into a Y position.",
  },
  "pt_bird_dog": {
    id: "pt_bird_dog",
    filename: "pt_bird_dog.jpg",
    figure: "male",
    alt: "Illustration of Quadruped Bird-Dog Stability physical therapy drill",
    caption: "Reach opposite arm and heel long with braced ribs and level hips.",
  },
  "pt_glute_bridge_march": {
    id: "pt_glute_bridge_march",
    filename: "pt_glute_bridge_march.jpg",
    figure: "female",
    alt: "Illustration of Supine Glute Bridge March physical therapy drill",
    caption: "Hold bridge height with squeezed glutes and march knees without hip drop.",
  },
  "pt_chin_tuck": {
    id: "pt_chin_tuck",
    filename: "pt_chin_tuck.jpg",
    figure: "male",
    alt: "Illustration of Seated Cervical Chin Tuck physical therapy drill",
    caption: "Glide chin straight backward cleanly to align ears over relaxed shoulders.",
  },
};

export const EXERCISE_POSE_REVISIONS: Readonly<Record<string, number>> = {
  bb_conventional_dl: 2,
  seated_leg_curl: 2,
  db_hammer_curl: 2,
  mob_hamstring_floss: 2,
  mob_90_90_hip: 2,
};

export const EXERCISE_MOTION_REVISIONS: Readonly<Record<string, number>> = {
  pt_clamshell: 2,
  pt_monster_walk: 2,
  pt_shoulder_ext_rotation: 2,
  mob_hamstring_floss: 2,
  mob_thoracic_open_book: 2,
  bb_back_squat: 2,
  goblet_squat: 2,
  db_walking_lunge: 2,
  bb_rdl: 2,
  db_rdl: 2,
  bb_conventional_dl: 2,
  trap_bar_deadlift: 2,
  trap_bar_farmers_carry: 2,
  nordic_curl: 2,
  hack_squat: 2,
  seated_leg_curl: 2,
  bb_bench_press: 2,
  db_incline_press: 2,
  weighted_dip: 2,
  bb_ohp: 2,
  bb_bent_row: 2,
  inverted_row: 2,
  lat_pulldown: 2,
  ab_wheel_rollout: 2,
  suitcase_carry: 2,
};

export const ALL_EXERCISE_POSE_MEDIA: ExercisePoseMedia[] = Object.values(
  EXERCISE_POSE_ENTRIES
);

export function getExercisePoseMedia(
  exerciseId: string,
  enabled: boolean = true
): { src: string; alt: string; caption: string } | null {
  if (!enabled) return null;
  const entry = EXERCISE_POSE_ENTRIES[exerciseId];
  if (!entry) return null;
  const rawBase = import.meta.env?.BASE_URL ?? '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const rev = EXERCISE_POSE_REVISIONS[exerciseId];
  const suffix = rev ? `?v=${rev}` : '';
  return {
    src: `${base}exercises/${entry.filename}${suffix}`,
    alt: entry.alt,
    caption: entry.caption,
  };
}

export function resolveExerciseMotionUrl(
  exerciseId: string,
  baseOverride?: string | null
): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const rawOverride =
    baseOverride !== undefined ? baseOverride : env?.VITE_EXERCISE_MEDIA_BASE_URL ?? '';
  const customBase = typeof rawOverride === 'string' ? rawOverride.trim().replace(/\/+$/, '') : '';
  const rev = EXERCISE_MOTION_REVISIONS[exerciseId];
  const suffix = rev ? `?v=${rev}` : '';
  if (customBase) {
    return `${customBase}/${exerciseId}.mp4${suffix}`;
  }
  const rawBase = env?.BASE_URL ?? '/';
  if (rawBase === './' || rawBase === '.') {
    return `https://app.foundrylift.com/media/exercises/${exerciseId}.mp4${suffix}`;
  }
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${base}media/exercises/${exerciseId}.mp4${suffix}`;
}

export function getExerciseMotionMedia(
  exerciseId: string,
  enabled: boolean = true,
  options?: { forceAnimated?: boolean; baseUrl?: string | null }
): { mp4Src: string; posterSrc: string; alt: string; caption: string } | null {
  const pose = getExercisePoseMedia(exerciseId, enabled);
  if (!pose) return null;
  if (!options?.forceAnimated && !ANIMATED_EXERCISE_IDS.has(exerciseId)) {
    return null;
  }
  return {
    mp4Src: resolveExerciseMotionUrl(exerciseId, options?.baseUrl),
    posterSrc: pose.src,
    alt: pose.alt,
    caption: pose.caption,
  };
}

const EXERCISE_IMAGE_URL_RE =
  /\/(exercises|mobility|media\/exercises)\/[^/]+\.(jpg|mp4|webm)(\?.*)?$/i;

/**
 * Removes cached exercise pose illustrations and looping motion clips from the
 * Cache Storage API (both dedicated runtime caches and any legacy Workbox entries).
 */
export async function clearCachedExerciseImages(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window) || !window.caches) {
    return 0;
  }
  let removedCount = 0;
  try {
    const cacheNames = await window.caches.keys();
    for (const cacheName of cacheNames) {
      const cache = await window.caches.open(cacheName);
      const requests = await cache.keys();
      if (
        cacheName === EXERCISE_IMAGE_CACHE_NAME ||
        cacheName === EXERCISE_MOTION_CACHE_NAME
      ) {
        removedCount += requests.length;
        await window.caches.delete(cacheName);
        continue;
      }
      for (const req of requests) {
        if (EXERCISE_IMAGE_URL_RE.test(req.url)) {
          const deleted = await cache.delete(req);
          if (deleted) removedCount += 1;
        }
      }
    }
  } catch {
    // Ignore storage/Cache API errors cleanly
  }
  return removedCount;
}
