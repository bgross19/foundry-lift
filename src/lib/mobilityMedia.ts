export interface MobilityPoseMedia {
  id: string;
  filename: string;
  alt: string;
  caption: string;
}

const MOBILITY_POSE_ENTRIES: Record<string, MobilityPoseMedia> = {
  mob_90_90_hip: {
    id: 'mob_90_90_hip',
    filename: 'mob_90_90_hip.jpg',
    alt: 'Illustration of seated 90/90 hip switch stretch position',
    caption: 'Seated tall with front shin parallel and rear hip bent at 90 degrees.',
  },
  mob_worlds_greatest: {
    id: 'mob_worlds_greatest',
    filename: 'mob_worlds_greatest.jpg',
    alt: 'Illustration of World’s Greatest Stretch runner lunge with thoracic rotation',
    caption: 'Deep runner lunge with opposite hand planted and inside arm reaching skyward.',
  },
  mob_couch_stretch: {
    id: 'mob_couch_stretch',
    filename: 'mob_couch_stretch.jpg',
    alt: 'Illustration of half-kneeling hip flexor couch stretch with rear foot elevated',
    caption: 'Tuck pelvis gently while driving rear hip forward against elevated shin.',
  },
  mob_hamstring_floss: {
    id: 'mob_hamstring_floss',
    filename: 'mob_hamstring_floss.jpg',
    alt: 'Illustration of supine active hamstring stretch and nerve floss',
    caption: 'Lie flat, support behind the raised thigh, and flex toes gently at tension.',
  },
  mob_pigeon_pose: {
    id: 'mob_pigeon_pose',
    filename: 'mob_pigeon_pose.jpg',
    alt: 'Illustration of floor pigeon glute stretch position',
    caption: 'Fold front shin diagonally across mat and keep hips square to floor.',
  },
  mob_ankle_wall_mob: {
    id: 'mob_ankle_wall_mob',
    filename: 'mob_ankle_wall_mob.jpg',
    alt: 'Illustration of half-kneeling knee-to-wall ankle dorsiflexion drill',
    caption: 'Keep front heel pinned flat while gliding knee smoothly toward wall.',
  },
  mob_thoracic_open_book: {
    id: 'mob_thoracic_open_book',
    filename: 'mob_thoracic_open_book.jpg',
    alt: 'Illustration of side-lying thoracic open-book rotation stretch',
    caption: 'Keep top knee grounded and follow opening arm cleanly with your gaze.',
  },
  mob_cat_cow_child: {
    id: 'mob_cat_cow_child',
    filename: 'mob_cat_cow_child.jpg',
    alt: 'Illustration of quadruped cat-cow and child’s pose spinal mobility flow',
    caption: 'Articulate ribs and pelvis smoothly before sinking hips toward heels.',
  },
  mob_doorway_pec_stretch: {
    id: 'mob_doorway_pec_stretch',
    filename: 'mob_doorway_pec_stretch.jpg',
    alt: 'Illustration of doorway chest and anterior shoulder stretch',
    caption: 'Brace forearm against upright frame and lean chest forward gently.',
  },
  mob_dead_hang_decompress: {
    id: 'mob_dead_hang_decompress',
    filename: 'mob_dead_hang_decompress.jpg',
    alt: 'Illustration of overhead dead hang spine and lat decompression',
    caption: 'Relax ribs and shoulders overhead while breathing slowly through nose.',
  },
};

export const ALL_MOBILITY_POSE_MEDIA: MobilityPoseMedia[] = Object.values(
  MOBILITY_POSE_ENTRIES
);

export function getMobilityPoseMedia(
  exerciseId: string
): { src: string; alt: string; caption: string } | null {
  const entry = MOBILITY_POSE_ENTRIES[exerciseId];
  if (!entry) return null;
  const rawBase = import.meta.env?.BASE_URL ?? '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return {
    src: `${base}mobility/${entry.filename}`,
    alt: entry.alt,
    caption: entry.caption,
  };
}
