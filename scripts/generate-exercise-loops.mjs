#!/usr/bin/env node
/**
 * Foundry Exercise Loop Generator & Cloudflare R2 Uploader
 *
 * Generates compact muted MP4 movement loops via Gemini Omni 1.2 Flash
 * (`gemini-omni-1.2-flash` on the Interactions API, using the existing static
 * `public/exercises/<id>.jpg` pose illustration as both the start and end frame
 * for seamless looping), compresses via ffmpeg, and uploads to Cloudflare R2
 * (`foundry-exercise-media`) under `exercises/<id>.mp4`.
 *
 * Usage examples:
 *   node scripts/generate-exercise-loops.mjs --pilot --dry-run
 *   node scripts/generate-exercise-loops.mjs --mobility --dry-run
 *   node scripts/generate-exercise-loops.mjs --strength-1 --dry-run
 *   node scripts/generate-exercise-loops.mjs --strength-2 --dry-run
 *   node scripts/generate-exercise-loops.mjs --strength-3 --dry-run
 *   GEMINI_API_KEY=... node scripts/generate-exercise-loops.mjs --ids pt_clamshell --skip-upload
 *   GEMINI_API_KEY=... node scripts/generate-exercise-loops.mjs --pilot
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

function normalizeDuration(raw) {
  const cleaned = String(raw ?? '3s').trim().toLowerCase();
  const num = Number(cleaned.endsWith('s') ? cleaned.slice(0, -1) : cleaned);
  if (!Number.isInteger(num) || num < 3 || num > 10) {
    throw new Error(`Invalid --duration "${raw}". First+last frame loops require an integer 3s..10s.`);
  }
  return `${num}s`;
}

function normalizeResolution(raw) {
  const cleaned = String(raw ?? '720p').trim().toLowerCase();
  if (!['360p', '720p', '1080p'].includes(cleaned)) {
    throw new Error(`Invalid --resolution "${raw}". Supported values: 360p, 720p, 1080p.`);
  }
  return cleaned;
}

function parseArgs(argv) {
  const opts = {
    mode: 'pilot',
    ids: [],
    dryRun: false,
    skipUpload: false,
    skipExisting: false,
    model: 'gemini-omni-1.2-flash',
    duration: '3s',
    resolution: '720p',
    bucket: 'foundry-exercise-media',
    outDir: path.join(REPO_ROOT, '.motion-cache'),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pilot') {
      opts.mode = 'pilot';
    } else if (arg === '--mobility') {
      opts.mode = 'mobility';
    } else if (arg === '--strength-1') {
      opts.mode = 'strength-1';
    } else if (arg === '--strength-2') {
      opts.mode = 'strength-2';
    } else if (arg === '--strength-3') {
      opts.mode = 'strength-3';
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
    } else if (arg === '--skip-existing') {
      opts.skipExisting = true;
    } else if (arg === '--model' && argv[i + 1]) {
      opts.model = argv[i + 1];
      i += 1;
    } else if (arg === '--duration' && argv[i + 1]) {
      opts.duration = normalizeDuration(argv[i + 1]);
      i += 1;
    } else if (arg === '--resolution' && argv[i + 1]) {
      opts.resolution = normalizeResolution(argv[i + 1]);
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

const STRENGTH_BATCH_1_IDS = [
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
];

const STRENGTH_BATCH_2_IDS = [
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
];

const STRENGTH_BATCH_3_IDS = [
  'band_pull_apart',
  'lat_pulldown',
  'seated_cable_row',
  'machine_row',
  'cable_face_pull',
  'bb_curl',
  'db_incline_curl',
  'db_hammer_curl',
  'db_alternating_curl',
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

const MOTION_CUES_BY_ID = {
  pt_clamshell:
    'Keep both heels and feet pressed firmly together on the mat throughout the entire movement; only the top knee hinges smoothly upward against the mini band and lowers cleanly back down—never lift the top foot or roll the hips backward.',
  pt_monster_walk:
    'Hold a steady athletic quarter-squat with knees aligned over toes and take controlled lateral steps side to side against mini-band tension without letting the knees cave inward or the torso bob.',
  pt_straight_leg_raise:
    'Keep the working knee completely straight with quad contracted and lift the leg smoothly to opposite-knee height, then lower slowly toward the mat without lifting the lower back.',
  pt_terminal_knee_extension:
    'Stand tall with the foot flat on the floor and press the back of the knee straight against the resistance band behind the knee, squeezing the quad briefly before bending smoothly back to the start.',
  pt_step_down:
    'Stand atop the step with stance knee tracking straight over the second toe, slowly hinge the hips back for a controlled 3-second lowering until the free heel lightly grazes the floor, then press smoothly back up.',
  pt_wall_sit_iso:
    'Maintain a smooth, rock-steady isometric hold against the wall with visible subtle breathing and calm posture—zero knee wobble and spine planted flat.',
  pt_eccentric_heel_drop:
    'On the step edge, smoothly lower the heel below step height in a slow 3-second eccentric stretch while keeping the knee straight, then rise smoothly back to neutral height.',
  pt_ankle_band_4way:
    'Keeping the shin still, smoothly dorsiflex, invert, and evert the ankle cleanly against the anchored resistance band before returning slowly to the resting angle.',
  pt_shoulder_ext_rotation:
    'Keep the upper arm and elbow pinned firmly at 90 degrees against the ribs and towel roll; smoothly rotate only the forearm outward against band tension and control smoothly back in without shrugging.',
  pt_scapular_wall_slide:
    'Keep forearms and backs of wrists flush against the wall with lower ribs tucked down; glide both arms smoothly upward into a comfortable Y reach and pull elbows slowly down without arching the low back.',
  pt_prone_ytw:
    'Keep the forehead hovering calmly off the mat and thumbs pointing skyward; raise both straight arms smoothly into a controlled Y scapular squeeze without shrugging the shoulders toward the ears, then lower smoothly.',
  pt_bird_dog:
    'Keep the lumbar spine flat and pelvis completely level with no hip tilt; smoothly extend opposite arm forward and opposite leg straight backward to body height, pause briefly, and return smoothly to all fours.',
  pt_glute_bridge_march:
    'Hold full glute-bridge hip height evenly with pelvis completely level—no hip drop or lumbar hyperextension—and alternate lifting one bent knee smoothly up and back down to the mat.',
  pt_chin_tuck:
    'The seated man faces LEFT. Keep his torso, shoulders, and eye gaze completely still and level. Glide his chin and head straight horizontally to the RIGHT—backward toward his neck in the direction the red arrow points—creating a gentle double-chin cervical retraction, pause briefly, then glide smoothly back to neutral. Never poke the chin forward to the left and never tilt the chin up or down.',
  mob_90_90_hip:
    'Keep both heels pinned in place on the mat and the chest tall. Smoothly lift both knees upward together and windshield-wiper rotate both hips to the opposite 90/90 side, then smoothly rotate both knees back to the starting 90/90 position without sliding across the mat.',
  mob_ankle_wall_mob:
    'The kneeling man faces RIGHT toward the wall with both hands resting on the wall and the front foot planted completely flat. Keep the front heel firmly glued to the mat (never lift the heel) and glide the front knee smoothly forward to the RIGHT toward the wall in the direction of the red arrow, pause briefly at end range, then glide the knee smoothly back to the start.',
  mob_cat_cow_child:
    'On hands and knees facing RIGHT with hands and knees staying planted in place on the mat, smoothly articulate the spine: first arch the belly gently downward toward the mat while lifting the chest slightly (cow), then round the upper back smoothly skyward while tucking the chin and tailbone (cat), returning cleanly to the starting rounded cat position.',
  mob_couch_stretch:
    'The kneeling man faces LEFT with the rear foot anchored against the wall block behind him and the front foot planted flat. Keeping the torso upright and hands resting on the front thigh, smoothly tuck the pelvis under and glide the hips gently forward to the LEFT to deepen the front-of-hip stretch, pause briefly, then ease smoothly back to the start without overarching the lower back.',
  mob_dead_hang_decompress:
    'Both hands remain firmly gripping the overhead bar with straight arms and legs hanging freely above the mat. Smoothly let the shoulders and ribcage lengthen gently downward in the direction of the red arrow with a calm deep breath, then gently engage the shoulders slightly back to neutral—no swinging and no pull-up.',
  mob_doorway_pec_stretch:
    'Standing in the doorway facing RIGHT with the right forearm pressed flat against the vertical door frame and feet planted in a staggered stance. Keep the forearm and feet anchored completely still while leaning the chest smoothly forward to the RIGHT through the doorway in the direction of the red arrow to open the chest and front shoulder, pause briefly, then ease smoothly back to the start.',
  mob_hamstring_floss:
    'Lying flat on the mat with the head on the LEFT, bottom leg flat on the mat, and both hands firmly holding behind the raised thigh. Keep the upper thigh angle completely still while slowly bending the raised knee to lower the foot slightly, then smoothly extending the knee straight back toward the ceiling while flexing the toes gently toward the shin, returning cleanly to the straight-leg start.',
  mob_pigeon_pose:
    'In floor pigeon pose facing RIGHT with the front shin folded across the mat, rear leg extended straight back to the LEFT, and both hands planted flat on the mat. Keeping hips square and level, gently bend the elbows to lower the chest slightly forward and downward into a calm glute stretch, pause briefly, then press smoothly back up to the tall starting posture.',
  mob_thoracic_open_book:
    'Lying on his side with both bent knees staying firmly stacked and grounded on the mat on the RIGHT and the bottom arm resting flat on the LEFT. Smoothly sweep the top arm up and over in a wide overhead rainbow arc across the chest toward the bottom hand on the LEFT while turning the head to follow the moving hand, then sweep smoothly back open along the same arc to the starting open-book position without letting the knees lift.',
  mob_worlds_greatest:
    'In a deep runner lunge facing RIGHT with the front foot, rear toes, and planted support hand staying completely anchored on the mat. Smoothly lower the raised top arm down to bring the elbow toward the inside of the front ankle while rotating the chest downward, then smoothly rotate the upper back open and reach that arm straight back up toward the ceiling while turning the gaze upward to match the starting pose.',
  bb_back_squat:
    'Starting at the parallel bottom of the barbell back squat facing 3/4 RIGHT in the rack with feet planted firmly flat, drive straight UP through mid-foot to a tall standing lockout with knees and hips extended, pause briefly, then squat smoothly back DOWN to the starting parallel depth with chest proud and knees tracking over toes.',
  bb_front_squat:
    'Starting at the parallel bottom of the barbell front squat facing 3/4 RIGHT in the rack with elbows high and torso upright, drive straight UP through mid-foot to a tall standing lockout while keeping the elbows elevated, pause briefly, then squat smoothly back DOWN to the starting parallel depth.',
  goblet_squat:
    'Starting at the bottom of the dumbbell goblet squat facing 3/4 RIGHT on the mat with the dumbbell cupped vertically tight against the chest, drive straight UP to tall standing with knees and hips extended, pause briefly, then squat smoothly back DOWN between the hips to the starting bottom pose.',
  db_bulgarian_split_squat:
    'Facing RIGHT with the rear left foot resting steadily on the bench to the LEFT, front right foot planted flat on the floor to the RIGHT, and dumbbells held vertically at the sides, drive smoothly straight UP through the front right heel to straighten the front leg while keeping torso tall, pause briefly, then lower smoothly back DOWN to the starting bottom split squat.',
  db_walking_lunge:
    'Facing RIGHT with dumbbells held at the sides and both feet anchored in the split lunge stance without sliding off-frame, drive smoothly straight UP through the front right foot until both legs nearly straighten, pause briefly, then lower smoothly straight back DOWN into the starting bottom lunge with front shin vertical.',
  db_reverse_lunge:
    'Facing RIGHT in the bottom lunge with dumbbells at the sides, drive smoothly UP through the planted front right foot while stepping the rear left foot forward beside the front foot to stand tall, pause briefly, then step the left foot smoothly backward to the LEFT and lower cleanly back into the starting bottom lunge.',
  db_step_up:
    'Facing RIGHT with dumbbells at the sides, right foot planted flat atop the step box on the RIGHT, and trailing left foot on the floor to the LEFT, drive straight UP through the top right heel to stand tall atop the box bringing the left foot up beside it, pause briefly, then step the left foot slowly back DOWN to the floor on the LEFT to return cleanly to the starting pose.',
  bb_rdl:
    'Facing RIGHT in the bottom hinged Romanian deadlift pose with soft knees, flat back, and barbell skimming the shins, keep the bar close to the legs and snap the hips smoothly forward to the RIGHT to stand completely tall at lockout, pause briefly, then hinge the hips smoothly back to the LEFT while sliding the barbell down the thighs to the starting hinged pose.',
  db_rdl:
    'Facing RIGHT on the mat in the bottom hinged pose holding dumbbells close to the shins with a flat spine, drive the hips smoothly forward to the RIGHT to stand tall with dumbbells against the thighs, pause briefly, then push the hips smoothly back to the LEFT in a controlled hip hinge to return to the starting pose.',
  single_leg_db_rdl:
    'Facing LEFT on the mat in the hinged horizontal T-position with the stance foot planted flat, free leg extended straight back to the RIGHT, and dumbbell hanging straight below the shoulders, keep hips square and spine flat while driving smoothly UP to tall standing as the extended right-side leg lowers beside the stance leg, then hinge cleanly forward to the LEFT while extending the rear leg straight back to the RIGHT to return to the starting T-pose.',
  bb_conventional_dl:
    'Facing 3/4 RIGHT in the bottom deadlift setup gripping the barbell over mid-foot with straight arms and a flat back, push the floor away and drive smoothly straight UP to a tall standing lockout with the bar gliding close up the shins and thighs, pause briefly, then hinge the hips and bend the knees smoothly to lower the barbell straight back DOWN to the starting position.',
  trap_bar_deadlift:
    'Facing 3/4 RIGHT inside the loaded hex trap bar on the mat in the bottom setup with chest proud and arms straight, drive straight UP through mid-foot to a tall standing lockout holding the handles at thigh height, pause briefly, then lower the hex bar smoothly straight back DOWN to the starting bottom position.',
  trap_bar_farmers_carry:
    'Facing RIGHT holding the loaded hex trap bar steadily at arm length with packed shoulders and tall upright posture, take smooth, brisk treadmill-style walking steps in place facing RIGHT—alternating strides cleanly without drifting off-frame or letting the hex bar sway—returning smoothly to the starting mid-stride pose.',
  bb_hip_thrust:
    'Facing RIGHT at the top locked-out hip thrust with upper back anchored on the bench on the LEFT, barbell across the hips, and feet planted flat on the RIGHT, keep chin tucked and upper back steady while smoothly hinging the hips DOWN halfway toward the floor, then drive straight UP through the heels to full glute lockout matching the starting pose.',
  kb_swing:
    'Facing RIGHT on the mat at the top lockout standing tall with straight arms holding the kettlebell at chest height, let the kettlebell swing smoothly DOWN between the thighs while hinging the hips cleanly backward to the LEFT with a flat back and soft knees, then snap the hips crisply forward to the RIGHT to float the kettlebell with straight arms back UP to chest height matching the starting pose.',
  nordic_curl:
    'Kneeling on the mat facing RIGHT with ankles anchored under the roller on the LEFT and hands ready in front of the chest, maintain a rigid straight line from knees through hips to shoulders (never bending at the waist) while slowly lowering the torso smoothly forward and downward to the RIGHT toward the mat, pause briefly near low control, then pull smoothly back UP and LEFT using the hamstrings to the starting angle.',
  db_hamstring_curl:
    'Lying face-down on the flat bench facing LEFT with the dumbbell pinched securely between the feet on the RIGHT at the top curled position, keep hips and chest pressed flat into the bench while slowly straightening both knees to lower the dumbbell smoothly DOWN and RIGHT toward horizontal legs, then curl both heels smoothly back UP and LEFT toward the glutes to the starting top curl.',
  band_glute_bridge:
    'Lying flat on the mat with head on the LEFT, mini-band above the knees, stance foot planted flat on the RIGHT, and opposite leg extended straight to the RIGHT in the top glute bridge, keep shoulders flat and extended leg aligned with the stance thigh while smoothly lowering the hips straight DOWN to lightly tap the mat, then driving straight UP through the planted heel to full glute lockout.',
  standing_bb_calf_raise:
    'Facing 3/4 RIGHT in the squat rack standing high on tiptoes on the block edge with the barbell steady across the upper back, keep knees straight and torso tall while slowly lowering both heels straight DOWN past the block edge into a deep calf stretch, pause briefly, then press smoothly straight UP onto the balls of the feet back to peak tiptoe height.',
  single_leg_db_calf_raise:
    'Facing RIGHT holding the dumbbell at the side and balancing high on the ball of one foot on the step edge with the opposite foot tucked behind, keep the standing knee straight and torso tall while slowly lowering the standing heel straight DOWN below step height into a deep calf stretch, pause briefly, then press smoothly straight UP onto the ball of the foot back to peak height.',
  seated_db_calf_raise:
    'Seated upright on the flat bench facing 3/4 RIGHT with two vertical dumbbells resting steadily on the knees and heels raised high, keep torso still while slowly lowering both heels straight DOWN to lightly touch the floor, pause briefly, then press smoothly straight UP onto the balls of the feet lifting knees and dumbbells back to peak height.',
  leg_press:
    'Reclined in the 45-degree leg press machine facing RIGHT at the bottom bent-knee position with lower back and hips glued to the seat pad, press smoothly diagonally UP and RIGHT along the rails until both legs extend nearly straight (soft knee lockout, never hyperextending), pause briefly, then lower the sled smoothly back DOWN and LEFT along the rails to the starting bent-knee pose.',
  hack_squat:
    'Leaning back against the 45-degree hack squat sled facing RIGHT at the bottom bent-knee position with shoulders and back firmly against the pad and feet flat on the footplate, drive smoothly diagonally UP and LEFT along the sled rails until both legs extend nearly straight, pause briefly, then lower smoothly back DOWN and RIGHT along the rails to the starting bottom squat.',
  leg_extension:
    'Seated upright in the leg extension machine facing RIGHT at the top extended position with both legs straight out horizontally to the RIGHT against the ankle roller, keep torso and hips planted while slowly bending both knees to lower the ankle roller smoothly DOWN and LEFT into a 90-degree bend, then smoothly extending both legs back UP and RIGHT along the arc to a full straight-leg quad squeeze.',
  seated_leg_curl:
    'Seated upright in the seated leg curl machine facing RIGHT with the thigh pad locked over the legs and both legs extended diagonally out to the RIGHT, keep torso upright and thighs pinned flat under the pad while smoothly curling both heels DOWN and LEFT back underneath the seat along the red arrow arc to full hamstring contraction, pause briefly, then smoothly extending back UP and RIGHT to the starting pose.',
  lying_leg_curl:
    'Lying face-down on the leg curl machine facing LEFT at the top curled position with the ankle roller high near the glutes, keep hips and chest pressed completely flat into the pad while slowly straightening both knees to lower the roller smoothly DOWN and RIGHT toward horizontal legs, then curl both heels smoothly back UP and LEFT along the arc to full hamstring contraction.',
  seated_calf_machine:
    'Seated upright on the seated calf raise machine facing RIGHT with the thigh pad resting steadily over the knees and heels low at the bottom stretch, keep torso still while pressing smoothly straight UP onto the balls of the feet to raise the knees and weight plates to peak height, pause briefly, then lower both heels smoothly straight back DOWN into the starting stretch.',
  hip_abduction_machine:
    'Seated upright in the hip abduction machine facing 3/4 RIGHT with back planted against the pad and both knees pressed wide apart against the outer thigh pads, smoothly bring both knees INWARD toward each other in a controlled return, then press both knees smoothly OUTWARD wide against the pads back to the starting open position.',
  sissy_bw_squat:
    'Facing 3/4 RIGHT at the bottom of the heels-elevated dumbbell squat with both heels resting on the weight plates and dumbbells held vertically at the sides, keep torso tall and drive smoothly straight UP to full standing with knees and hips extended, pause briefly, then squat smoothly straight back DOWN to the starting bottom pose.',
  bb_bench_press:
    'Lying supine on the flat bench with feet planted flat on the floor and barbell at lower-chest height in the bottom position, keep shoulder blades pinned to the bench and press the barbell smoothly straight UP to full arm lockout, pause briefly, then lower the bar smoothly straight back DOWN to the starting chest position.',
  bb_incline_bench:
    'Lying on the incline bench with feet planted flat and barbell at upper-chest height in the bottom position, keep upper back planted on the pad and press the barbell smoothly straight UP to full arm lockout, pause briefly, then lower the bar smoothly straight back DOWN to the starting upper-chest position.',
  db_bench_press:
    'Lying supine on the flat bench with feet planted flat and both dumbbells lowered wide at chest height in the bottom position, press both dumbbells smoothly straight UP in a slight inward arc to arm lockout above the chest without clanking them, pause briefly, then lower smoothly back DOWN to the starting chest stretch.',
  db_incline_press:
    'Lying on the incline bench facing RIGHT with feet flat and dumbbells held at upper-chest height in the bottom position, keep forearms vertical and press both dumbbells smoothly straight UP to arm lockout above the upper chest, pause briefly, then lower smoothly straight back DOWN to the starting position.',
  weighted_dip:
    'Suspended on the parallel bars facing LEFT at the bottom of the dip with elbows bent 90 degrees and ankles crossed behind, keep hands anchored firmly on the bars and press the entire body smoothly straight UP to straight-arm lockout, pause briefly, then lower smoothly straight back DOWN to the starting 90-degree elbow bend.',
  weighted_pushup:
    'In the bottom deficit push-up position on the mat facing LEFT gripping two hex dumbbells with chest lowered between them, keep the body in a completely rigid straight plank with toes anchored in place and press smoothly straight UP to full straight-arm lockout, pause briefly, then lower smoothly back DOWN to the starting bottom position.',
  bb_ohp:
    'Standing tall facing 3/4 RIGHT in front of the rack at the top overhead lockout with both arms straight holding the barbell overhead, keep feet planted and torso braced while slowly lowering the barbell straight DOWN to upper-chest collarbone height with elbows tucked slightly forward, pause briefly, then press smoothly straight back UP overhead to full lockout.',
  db_seated_ohp:
    'Seated upright on the high-back bench facing 3/4 RIGHT at the bottom press position with elbows bent 90 degrees and dumbbells at ear height, keep back planted against the pad and press both dumbbells smoothly straight UP overhead until arms extend nearly straight, pause briefly, then lower smoothly back DOWN to the starting 90-degree position.',
  db_arnold_press:
    'Seated upright on the bench facing 3/4 RIGHT with dumbbells raised high and palms facing forward, smoothly lower both dumbbells DOWN in front of the shoulders while rotating the wrists inward so palms face the chest and elbows draw forward together, then smoothly rotate palms outward and press UP back to the starting high open position.',
  landmine_press:
    'Half-kneeling on the mat facing LEFT at the top extended landmine press position with the barbell end pressed diagonally UP and LEFT and floor pivot anchored on the LEFT, keep kneeling legs and torso completely frozen while bending the elbow to pull the barbell end smoothly DOWN and RIGHT to the front of the shoulder, then press smoothly diagonally UP and LEFT back to full reach.',
  db_lateral_raise:
    'Standing tall facing 3/4 RIGHT at the top lateral raise T-pose with both straight arms extended wide at shoulder height holding dumbbells, keep torso completely still while slowly lowering both dumbbells smoothly DOWN in wide arcs to the sides of the thighs, then raise smoothly back OUT and UP to shoulder height.',
  db_rear_delt_fly:
    'Hinged forward on the mat facing 3/4 LEFT at the top rear delt fly position with both arms swept wide out to the sides holding dumbbells, keep the hinged torso and knees completely motionless while slowly lowering both dumbbells smoothly DOWN together beneath the chest, then sweep smoothly wide back UP to shoulder height.',
  db_incline_fly:
    'Reclined on the incline bench facing LEFT at the bottom wide chest-fly stretch with arms spread wide out to the sides holding dumbbells, keep a soft locked bend in both elbows and back flat on the pad while sweeping both dumbbells smoothly UP and INWARD in a wide hugging arc until they nearly meet above the upper chest, then open smoothly back WIDE to the starting stretch.',
  machine_chest_press:
    'Seated upright in the chest press machine facing RIGHT at full forward lockout with both arms extended straight RIGHT holding the handles, keep upper back glued to the pad while bending the elbows smoothly BACK to the LEFT until hands reach mid-chest depth, then press smoothly straight forward to the RIGHT back to full lockout.',
  machine_shoulder_press:
    'Seated upright in the shoulder press machine facing 3/4 RIGHT at the bottom position gripping the overhead handles at shoulder height, keep upper back planted against the pad and press both handles smoothly straight UP overhead until arms extend nearly straight, pause briefly, then lower smoothly back DOWN to shoulder height.',
  cable_chest_fly:
    'Standing in a staggered stance between the dual cable columns with both hands brought together in front of the sternum at peak contraction, keep torso and feet rock-steady with a soft elbow bend while opening both arms smoothly WIDE out to the sides into a chest stretch (cables staying taut to the pulleys), then sweep both hands smoothly back INWARD together in front of the chest.',
  pec_deck:
    'Seated upright in the pec deck machine facing 3/4 RIGHT in the wide open stretch with elbows bent against the outer vertical pads, keep upper back planted firmly against the seat pad while sweeping both forearms and pads smoothly FORWARD and INWARD together in front of the chest, pause briefly, then open smoothly back WIDE to the starting stretch.',
  cable_lateral_raise:
    'Standing tall facing forward beside the cable tower on the LEFT with right hand gripping the frame and left arm raised straight out to the RIGHT at shoulder height holding the low-pulley handle, keep torso completely motionless while slowly lowering the left arm smoothly DOWN and LEFT across the front of the hip, then raise smoothly OUT and UP to the RIGHT along the arc back to shoulder height.',
  bb_close_grip_bench:
    'Lying supine on the flat bench with feet planted flat and barbell at lower-chest height using a shoulder-width close grip with elbows tucked tight to the ribs, press the barbell smoothly straight UP to full arm lockout keeping elbows close, pause briefly, then lower smoothly straight back DOWN to the starting chest position.',
  ez_skullcrusher:
    'Lying supine on the flat bench with head on the RIGHT, feet flat on the floor on the LEFT, upper arms pointing straight UP toward the ceiling, and elbows bent 90 degrees holding the dumbbells above the forehead, keep upper arms completely frozen vertical while extending both forearms smoothly UP and LEFT to straighten both arms overhead, pause briefly, then hinge smoothly back DOWN and RIGHT to the starting bent pose.',
  db_overhead_tricep_ext:
    'Seated upright on the flat bench facing 3/4 RIGHT with upper arms vertical beside the ears and elbows bent holding the dumbbell behind the head in the bottom stretch, keep upper arms pinned still beside the ears and torso tall while smoothly extending both forearms straight UP overhead to tricep lockout, pause briefly, then lower smoothly back DOWN behind the head.',
  band_tricep_pushdown:
    'Standing tall facing 3/4 RIGHT beneath the pull-up bar anchor at full bottom tricep lockout with both arms straight down pressing the resistance band against the thighs, keep upper arms and elbows pinned tightly against the ribs and torso motionless while bending only the elbows to let the hands rise smoothly UP to chest height, then press smoothly straight back DOWN to full lockout.',
  cable_tricep_pushdown:
    'Standing facing RIGHT toward the cable column on the RIGHT in a slight athletic stance at full bottom tricep lockout with arms straight down holding the rope, keep upper arms and elbows pinned tightly to the ribs and torso motionless while bending only the elbows to let the rope rise smoothly UP to chest height, then press smoothly straight back DOWN to full tricep lockout.',
  cable_overhead_tricep:
    'In a staggered split stance facing RIGHT away from the cable tower on the LEFT at full overhead tricep lockout with both arms extended diagonally UP and RIGHT holding the rope, keep upper arms angled steadily forward and torso and legs completely frozen while bending only the elbows to let the rope fold smoothly BACK and LEFT behind the head, then smoothly extend both forearms diagonally UP and RIGHT back to lockout.',
  pull_up:
    'Hanging from the overhead pull-up bar with a wide overhand grip at the top of the pull-up with chin near bar height and ankles crossed, keep hands anchored firmly on the bar and slowly lower the entire body straight DOWN until both arms extend nearly straight in a controlled hang without swinging, then pull smoothly straight back UP driving elbows down to return to the top pose.',
  chin_up:
    'Hanging from the overhead bar with a shoulder-width underhand grip at the top of the chin-up with chin above the bar and ankles crossed, keep hands anchored firmly on the bar and slowly lower the entire body straight DOWN into a controlled straight-arm hang without swinging, then pull smoothly straight back UP until the chin clears the bar again.',
  bb_bent_row:
    'Hinged forward at 45 degrees facing 3/4 RIGHT at the top of the barbell bent-over row with the barbell pulled tight against the waist and elbows driven back, keep the hinged torso and planted feet completely motionless while slowly straightening both arms to lower the barbell straight DOWN below knee height, then row the barbell smoothly straight back UP against the torso.',
  bb_pendlay_row:
    'Hinged forward facing LEFT at the top of the Pendlay row with the barbell pulled against the lower chest and elbows tucked back, keep the flat hinged torso and planted feet completely still while lowering the barbell straight DOWN toward the floor until arms are fully straight, pause briefly, then row the barbell smoothly straight back UP to the torso.',
  db_single_arm_row:
    'Braced on the flat bench facing RIGHT with left knee and left hand anchored on the bench, right foot planted flat on the floor, and right arm rowed up with the dumbbell at hip height, keep torso flat and support limbs completely frozen while lowering the right arm smoothly straight DOWN toward the floor for a full lat stretch, then row the dumbbell smoothly straight back UP toward the hip pocket.',
  db_chest_supported_row:
    'Lying chest-down on the incline bench facing RIGHT with legs straight and both dumbbells rowed up beside the torso, keep chest pressed flat against the pad and legs completely motionless while slowly straightening both arms to let the dumbbells hang straight DOWN toward the floor, then row both dumbbells smoothly back UP squeezing the shoulder blades.',
  landmine_tbar_row:
    'Straddling the landmine barbell facing RIGHT with the floor pivot anchored on the LEFT and arms hanging straight down holding the V-handle in the bottom hang, keep the hinged torso and planted feet completely still while smoothly rowing the V-handle UP and back toward the lower chest driving elbows past the ribs, pause briefly, then lower smoothly back DOWN to straight arms.',
  inverted_row:
    'Suspended face-up beneath the racked barbell with heels anchored on the floor to the RIGHT and chest pulled tight up against the bar at the top of the inverted row, keep the body in a completely rigid straight plank and heels planted while slowly straightening both arms to lower the chest smoothly straight DOWN away from the bar, then pull smoothly straight back UP to the bar.',
  band_face_pull:
    'Standing in a staggered stance facing LEFT toward the rack anchor on the LEFT at peak contraction with elbows high and hands pulled back beside the ears holding the resistance band, keep feet and torso completely motionless while smoothly extending both arms forward to the LEFT toward the anchor post (band staying taut), then pull smoothly back to the RIGHT toward the forehead and ears with high elbows.',
  band_pull_apart:
    'Standing tall facing forward with arms straight at chest height holding the taut red resistance band out wide across the chest, smoothly bring both straight arms forward together in front of the chest while keeping band slack-free, then smoothly pull the band wide apart back out to the sides squeezing the upper back matching the starting pose.',
  lat_pulldown:
    'Seated in the lat pulldown machine facing LEFT at the top overhead reach holding the wide bar with arms nearly straight, keep thighs locked under the roller and torso tall while pulling the bar smoothly straight DOWN to upper-chest height driving elbows down, pause briefly, then control smoothly straight back UP to the overhead start.',
  seated_cable_row:
    'Seated upright on the low-row bench facing LEFT toward the cable tower on the LEFT with feet braced flat on the footplate and handle pulled to the torso, keep knees softly bent and torso steady while smoothly straightening both arms forward to the LEFT toward the pulley, then row the handle smoothly back RIGHT to the midsection.',
  machine_row:
    'Seated upright in the chest-supported row machine facing RIGHT with chest pressed against the pad and handles pulled back beside the ribs, keep torso planted against the chest pad while smoothly extending both arms forward to the RIGHT until arms nearly straighten, then row both handles smoothly back LEFT squeezing the shoulder blades.',
  cable_face_pull:
    'Standing in an athletic split stance facing LEFT toward the cable tower on the LEFT at peak contraction with elbows high and rope hands pulled beside the ears, keep feet and torso motionless while smoothly extending both arms forward to the LEFT toward the pulley, then pull smoothly back to the RIGHT toward the forehead and ears with high elbows.',
  bb_curl:
    'Standing tall facing 3/4 RIGHT at the top contracted barbell curl with elbows pinned firmly at the ribs, keep torso and upper arms completely motionless while slowly lowering the barbell DOWN until both arms hang straight at thigh height, then curl smoothly straight back UP to upper-chest height without hip swing.',
  db_incline_curl:
    'Seated reclined on the 45-degree incline bench facing 3/4 RIGHT with the right arm hanging straight down and the left arm curled up with dumbbell near the shoulder, keep the torso, legs, upper arms, and hanging right arm completely motionless while slowly lowering ONLY the curled left forearm smoothly straight DOWN until the left arm extends nearly straight beside the bench, pause briefly, then curl ONLY the left forearm smoothly back UP to upper-chest height matching the starting pose.',
  db_hammer_curl:
    'Standing tall facing 3/4 RIGHT with right arm hanging straight down and left arm curled up with neutral-grip dumbbell near the shoulder, keep torso motionless and elbows pinned at the sides while slowly lowering the left dumbbell straight DOWN as the right dumbbell curls smoothly UP, then reverse cleanly back to the starting position.',
  db_alternating_curl:
    'Standing tall facing forward with right arm hanging straight down and left arm curled up holding the dumbbell, keep shoulders level and torso rock-steady while slowly lowering the left dumbbell DOWN to thigh height as the right dumbbell curls smoothly UP, then cleanly return to the starting pose.',
  cable_curl:
    'Standing tall facing LEFT toward the low-pulley cable tower on the LEFT at the top contracted curl holding the straight bar with elbows pinned at the ribs, keep feet and torso motionless while smoothly lowering the bar DOWN along the cable arc until arms straighten beside the thighs, then curl smoothly back UP to the starting pose.',
  preacher_curl_machine:
    'Seated upright in the preacher curl machine facing LEFT with upper arms planted flat on the angled pad at the top contracted curl, keep upper arms glued to the pad while smoothly lowering both forearms DOWN and LEFT until elbows nearly straighten without snapping, then curl smoothly back UP and RIGHT to full bicep contraction.',
  hanging_leg_raise:
    'Hanging from the overhead pull-up bar with straight arms and knees bent halfway up facing RIGHT, keep hands anchored firmly on the bar and shoulders steady while smoothly lowering both legs DOWN into a calm straight vertical hang without swinging, then curl the knees and pelvis smoothly UP and forward back to the starting tucked raise.',
  ab_wheel_rollout:
    'Kneeling on the mat facing RIGHT with knees anchored on the LEFT and hands gripping the ab wheel angled slightly forward, keep ribs tucked, glutes tight, and low back completely flat while slowly rolling the wheel smoothly forward to the RIGHT until the torso lowers cleanly under control, then pull through the abs back to the LEFT returning smoothly to the starting pose.',
  band_pallof_press:
    'Standing tall facing straight forward with resistance band anchored straight to the LEFT and both hands tightly interlocked together holding the single handle in front of the center of the chest, keep BOTH HANDS CLASPED TOUCHING EACH OTHER AS ONE UNIT AT BODY MIDLINE at all times—never separate the hands and never spread the arms wide sideways. Keeping torso and hips completely square, draw the elbows straight back to pull the clasped hands tight against the center of the sternum, pause briefly resisting the pull, then press both interlocked hands together smoothly straight FORWARD toward the camera back to the starting pose.',
  cable_pallof_press:
    'In an athletic quarter-squat stance facing straight forward with the cable pulley anchored straight to the LEFT and both hands tightly interlocked together holding the single handle in front of the center of the chest, keep BOTH HANDS CLASPED TOUCHING EACH OTHER AS ONE UNIT AT BODY MIDLINE at all times—never unclasp the hands and never open the arms out sideways. Keeping torso and hips completely square without rotating, draw both elbows straight back beside the ribs to pull the clasped hands tight against the sternum, pause briefly, then press both interlocked hands together smoothly straight FORWARD toward the camera back to the starting pose.',
  suitcase_carry:
    'Standing tall facing RIGHT mid-stride holding one dumbbell firmly at the side without leaning left or right, maintain completely level shoulders and tall upright posture while taking crisp, controlled treadmill-style walking steps in place facing RIGHT with natural free-arm swing, returning smoothly to the starting stride pose.',
  weighted_plank:
    'Facing LEFT in a rigid straight forearm plank on the mat with the weight plate balanced flat across the upper back and elbows stacked under shoulders, maintain a rock-steady isometric hold with subtle slow breathing and braced glutes—zero hip sag and zero shifting of the plate.',
  dead_bug:
    'Lying supine on the mat with head on the LEFT, low back pressed completely flat to the floor, right arm vertical, left knee bent 90 degrees, and left arm overhead + right leg extended straight to the RIGHT, smoothly sweep the extended left arm and right leg back to center while lowering the right arm back to the LEFT and extending the left leg straight to the RIGHT, then smoothly reverse back to the exact starting opposite-reach pose.',
  neck_flexion_plate:
    'Lying supine on the flat bench facing skyward with head extending gently off the RIGHT bench edge and hands steadying a small plate across the forehead, keep shoulders and chest planted flat on the bench while smoothly tucking the chin UP and LEFT toward the chest under slow control, pause briefly, then lower smoothly back toward neutral alignment without jerking.',
  bw_tempo_squat:
    'At the parallel bottom of the bodyweight squat facing RIGHT with both straight arms extended forward horizontally, drive smoothly straight UP through mid-foot until legs and hips extend to tall standing, pause briefly, then squat slowly over 2 seconds straight back DOWN to the starting parallel depth.',
  bw_reverse_lunge:
    'In the bottom 90/90 reverse lunge facing RIGHT with hands clasped at chest height and right front shin vertical, drive smoothly straight UP through the planted right foot while stepping the rear left foot forward beside it to stand tall, pause briefly, then step the left foot smoothly back to the LEFT lowering cleanly into the starting 90/90 lunge.',
  bw_split_squat:
    'Facing RIGHT in the bottom split squat stance with hands on hips and both feet staying anchored in place, drive smoothly straight UP until both legs extend tall without shifting feet, pause briefly, then lower smoothly straight back DOWN toward the mat to the starting split squat depth.',
  single_leg_glute_bridge:
    'Lying supine on the mat with head on the LEFT, stance foot planted flat on the RIGHT, and opposite leg extended straight out to the RIGHT at the top glute-bridge lockout, keep shoulders flat and straight leg aligned with the thighs while lowering hips straight DOWN to lightly tap the mat, then driving straight UP through the planted heel to full glute lockout.',
  bw_single_leg_rdl:
    'Facing LEFT on the mat in the horizontal single-leg RDL T-position with right leg extended straight back to the RIGHT and arms reaching straight down below the shoulders, keep spine flat while hinging smoothly UP to tall standing bringing the rear leg beside the stance foot, pause briefly, then hinge cleanly forward to the LEFT back into the starting T-pose.',
  bw_single_leg_calf_raise:
    'Standing upright facing RIGHT on the step block with fingertips resting lightly on the wall on the RIGHT and rear foot tucked behind, keep standing knee straight while lowering the heel smoothly DOWN into a calf stretch below step height, then pressing smoothly straight UP high onto the ball of the foot, returning cleanly to the starting height.',
  pike_pushup:
    'In a high pike-pushup A-frame on the mat facing RIGHT with hips lifted high and heels slightly off the mat, keep hips elevated and elbows angled slightly back while bending the elbows to lower the crown of the head smoothly forward and DOWN toward the mat ahead of the hands, then press straight back UP to starting straight arms.',
  decline_pushup:
    'In a rigid top push-up plank facing LEFT with both feet elevated steadily on the box block on the RIGHT and hands planted flat, keep torso completely straight and ribs tucked while bending elbows to lower the chest smoothly straight DOWN toward the floor, then press smoothly straight back UP to full arm lockout.',
  archer_pushup:
    'In a wide-stance archer push-up facing RIGHT with the left assist arm extended long to the RIGHT and right working arm supporting near the torso, keep body rigid from head to heels while lowering the chest smoothly DOWN toward the bent working hand as the assist arm stays straight out, then press smoothly back UP to the starting archer pose.',
  diamond_pushup:
    'In a rigid top diamond push-up plank facing RIGHT with hands placed close together beneath the chest, keep elbows tucked close to the ribs and body completely straight while lowering the sternum smoothly straight DOWN toward the thumbs, then press smoothly straight back UP to full tricep lockout.',
  bw_tricep_floor_ext:
    'In a forearm-down bodyweight triceps extension plank on the mat facing LEFT with body completely rigid and feet anchored on the RIGHT, press firmly through the palms keeping elbows parallel to extend both forearms smoothly UP off the mat into straight-arm lockout, pause briefly, then lower both elbows smoothly back DOWN to lightly touch the mat.',
  prone_superman_pulldown:
    'Lying face-down on the mat facing RIGHT with chest lifted gently and elbows driven back beside the ribs, keep forehead calm and legs anchored smoothly on the mat while reaching both arms straight forward to the RIGHT into a long overhead Y reach, then sweeping elbows crisply back LEFT toward the ribs squeezing the lats.',
  towel_door_row:
    'Standing leaned back in an athletic stance facing LEFT gripping the anchored towel/strap pulled taut from the door on the LEFT with elbows rowed beside the torso, keep spine rigid and feet planted while slowly extending both arms forward toward the anchor on the LEFT, then pulling shoulder blades together rowing hands smoothly back RIGHT to the torso.',
  reverse_snow_angels:
    'Lying face-down on the mat facing 3/4 RIGHT with straight arms hovering above the mat in a wide overhead Y, keep torso calm and legs anchored while sweeping both straight arms smoothly in wide horizontal arcs BACK toward the hips squeezing the upper back, then sweeping smoothly forward back overhead to the starting Y pose.',
  prone_y_t_w_raises:
    'Lying face-down on the mat facing RIGHT with forehead hovering calmly and both straight arms lifted overhead in a Y with thumbs pointing up, keep legs calm on the mat while lowering both arms smoothly DOWN toward the floor, then lifting smoothly back UP into the Y thumbs-up scapular squeeze.',
  isometric_towel_curl:
    'Standing upright facing RIGHT with the left foot suspended inside the bottom loop of the towel and both forearms curled upward holding the ends, keep torso tall and upper arms pinned at the ribs while smoothly lowering the forearms slightly against steady foot-loop tension, then curling smoothly back UP to match the starting pose.',
  hollow_body_hold:
    'Lying supine on the mat with head on the LEFT, arms extended straight behind the head to the LEFT, shoulders and upper back curled slightly off the floor, and legs held straight out to the RIGHT, keep lower back pressed completely flat into the mat and hold rock-steady with calm, subtle breathing.',
  side_plank:
    'Lying sideways on the mat stacked cleanly on the right forearm on the LEFT with hips lifted into a crisp straight body line, feet stacked on the RIGHT, and left hand resting on the top hip, maintain a rock-steady isometric side plank with calm, subtle breathing and zero hip drop.',
};

function buildMotionPrompt(entry) {
  const movementCue = MOTION_CUES_BY_ID[entry.id] ?? entry.caption;
  return [
    'Use the first image as the starting frame and the second image as the final frame for a seamless loop.',
    'Single unbroken continuous shot, zero camera movement, no scene cuts, no dialogue, no extra sound effects, no text overlays, no watermarks.',
    'Keep any static directional arrow markings unobtrusive and never warp, stretch, or detach them across the frame.',
    `Maintain the exact flat minimalist fitness-illustration style, #F4F6FA light neutral background, and consistent ${entry.figure} athletic figure.`,
    `Demonstrate 1 slow, anatomically accurate repetition: ${movementCue}`,
  ].join(' ');
}

function sanitizeErrorText(text, apiKey) {
  let msg = String(text ?? '');
  if (apiKey && apiKey.length >= 8) {
    msg = msg.replaceAll(apiKey, '[REDACTED_KEY]');
  }
  return msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
}

function findVideoOutput(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findVideoOutput(item);
      if (found) return found;
    }
    return null;
  }

  const rec = node;
  if (
    (rec.type === 'video' ||
      (typeof rec.mime_type === 'string' && rec.mime_type.startsWith('video/'))) &&
    (typeof rec.data === 'string' || typeof rec.uri === 'string')
  ) {
    return rec;
  }

  for (const key of ['output_video', 'outputs', 'steps', 'content']) {
    if (key in rec) {
      const found = findVideoOutput(rec[key]);
      if (found) return found;
    }
  }
  return null;
}

function resolveDownloadUrl(uri) {
  const fileMatch = /files\/([a-zA-Z0-9_-]+)/.exec(uri);
  if (
    fileMatch &&
    !uri.includes(':download') &&
    (!uri.startsWith('http') ||
      uri.includes('googleapis.com/v1beta/files/') ||
      uri.includes('googleapis.com/files/'))
  ) {
    return `https://generativelanguage.googleapis.com/v1beta/files/${fileMatch[1]}:download?alt=media`;
  }
  return uri;
}

function hasCommand(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function generateClipWithGemini({
  apiKey,
  model,
  duration,
  resolution,
  imagePath,
  prompt,
  rawOutPath,
}) {
  const imageBytes = fs.readFileSync(imagePath).toString('base64');

  const createRes = await fetch(INTERACTIONS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: [
        { type: 'image', data: imageBytes, mime_type: 'image/jpeg' },
        { type: 'image', data: imageBytes, mime_type: 'image/jpeg' },
        { type: 'text', text: prompt },
      ],
      response_format: {
        type: 'video',
        aspect_ratio: '16:9',
        duration,
        resolution,
      },
    }),
  });

  if (!createRes.ok) {
    const bodyText = sanitizeErrorText(await createRes.text(), apiKey);
    throw new Error(`Gemini Interactions API failed (${createRes.status}): ${bodyText}`);
  }

  let interaction = await createRes.json();
  const status = String(interaction.status ?? '').toLowerCase();

  if ((status === 'in_progress' || status === 'pending' || status === 'running') && interaction.id) {
    for (let attempt = 0; attempt < 90; attempt += 1) {
      await new Promise((r) => setTimeout(r, 4000));
      const pollRes = await fetch(
        `${INTERACTIONS_ENDPOINT}/${encodeURIComponent(interaction.id)}`,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
        }
      );
      if (!pollRes.ok) {
        const bodyText = sanitizeErrorText(await pollRes.text(), apiKey);
        throw new Error(`Interaction poll failed (${pollRes.status}): ${bodyText}`);
      }
      interaction = await pollRes.json();
      const pollStatus = String(interaction.status ?? '').toLowerCase();
      if (pollStatus === 'completed') break;
      if (pollStatus === 'failed' || pollStatus === 'cancelled') {
        throw new Error(
          `Interaction ${pollStatus}: ${sanitizeErrorText(
            JSON.stringify(interaction.errors ?? interaction),
            apiKey
          )}`
        );
      }
    }
  }

  if (String(interaction.status ?? '').toLowerCase() === 'failed') {
    throw new Error(
      `Interaction failed: ${sanitizeErrorText(
        JSON.stringify(interaction.errors ?? interaction),
        apiKey
      )}`
    );
  }

  const videoOut = findVideoOutput(interaction);
  if (!videoOut) {
    throw new Error(
      `No video output found in interaction response (status=${interaction.status ?? 'unknown'}).`
    );
  }

  if (typeof videoOut.data === 'string' && videoOut.data.length > 0) {
    fs.writeFileSync(rawOutPath, Buffer.from(videoOut.data, 'base64'));
    return;
  }

  if (typeof videoOut.uri === 'string' && videoOut.uri.length > 0) {
    const dlUrl = resolveDownloadUrl(videoOut.uri);
    const dlRes = await fetch(dlUrl, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!dlRes.ok) {
      const bodyText = sanitizeErrorText(await dlRes.text(), apiKey);
      throw new Error(`Video download failed (${dlRes.status}): ${bodyText}`);
    }
    const buffer = Buffer.from(await dlRes.arrayBuffer());
    fs.writeFileSync(rawOutPath, buffer);
    return;
  }

  throw new Error('Video output block had neither inline base64 data nor a download URI.');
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
      '--remote',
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
  } else if (opts.mode === 'mobility') {
    selected = catalog.filter((e) => e.id.startsWith('mob_'));
  } else if (opts.mode === 'strength-1') {
    selected = STRENGTH_BATCH_1_IDS.map((id) => {
      const found = byId.get(id);
      if (!found) {
        throw new Error(`Unknown Strength Batch 1 exercise ID: ${id}`);
      }
      return found;
    });
  } else if (opts.mode === 'strength-2') {
    selected = STRENGTH_BATCH_2_IDS.map((id) => {
      const found = byId.get(id);
      if (!found) {
        throw new Error(`Unknown Strength Batch 2 exercise ID: ${id}`);
      }
      return found;
    });
  } else if (opts.mode === 'strength-3') {
    selected = STRENGTH_BATCH_3_IDS.map((id) => {
      const found = byId.get(id);
      if (!found) {
        throw new Error(`Unknown Strength Batch 3 exercise ID: ${id}`);
      }
      return found;
    });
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
    `[foundry-motion] mode=${opts.mode} count=${selected.length} model=${opts.model} duration=${opts.duration} resolution=${opts.resolution} bucket=${opts.bucket} dryRun=${opts.dryRun}`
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
  const needsGeneration = selected.some(
    (entry) => !(opts.skipExisting && fs.existsSync(path.join(opts.outDir, `${entry.id}.mp4`)))
  );
  if (needsGeneration && !apiKey) {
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

    if (opts.skipExisting && fs.existsSync(finalPath)) {
      console.log(`[foundry-motion] Skipping generation (exists): ${finalPath}`);
    } else {
      console.log(`[foundry-motion] Generating ${entry.id}...`);
      await generateClipWithGemini({
        apiKey,
        model: opts.model,
        duration: opts.duration,
        resolution: opts.resolution,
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
  const apiKey = process.env.GEMINI_API_KEY;
  console.error('[foundry-motion] ERROR:', sanitizeErrorText(err?.message ?? err, apiKey));
  process.exit(1);
});
