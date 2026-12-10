import { useId, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { MUSCLE_LABELS } from '../data/splits';
import type { MuscleFreshness, MuscleGroup } from '../types/workout';

interface Props {
  freshness: Record<MuscleGroup, MuscleFreshness>;
  selectedMuscles?: MuscleGroup[];
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
  size?: 'compact' | 'default' | 'hero';
  highlightedMuscle?: MuscleGroup | null;
  onHoverMuscle?: (muscle: MuscleGroup | null) => void;
}

function getMuscleStyle(
  muscle: MuscleGroup,
  freshness: Record<MuscleGroup, MuscleFreshness>,
  selectedMuscles?: MuscleGroup[],
  highlightedMuscle?: MuscleGroup | null
): { fill: string; opacity: number; stroke: string; strokeWidth: number } {
  const pct = freshness[muscle]?.freshnessPct ?? 100;
  const hasSelection = Boolean(selectedMuscles && selectedMuscles.length > 0);
  const isSelected = Boolean(selectedMuscles?.includes(muscle));
  const isHighlighted = highlightedMuscle === muscle;

  let fill = '#10b981'; // 80-100% ready
  if (pct < 50) fill = '#ff5a36'; // <50% fatigued
  else if (pct < 80) fill = '#f59e0b'; // 50-79% recovering

  return {
    fill,
    opacity: isHighlighted ? 1 : hasSelection ? (isSelected ? 0.94 : 0.28) : 0.84,
    stroke: isHighlighted || isSelected ? 'var(--text-primary)' : 'var(--bg-input)',
    strokeWidth: isHighlighted ? 2.1 : isSelected ? 1.5 : 1.05,
  };
}

export function MuscleMapSvg({
  freshness,
  selectedMuscles,
  onSelectMuscle,
  compact = false,
  size,
  highlightedMuscle = null,
  onHoverMuscle,
}: Props) {
  const uid = useId();
  const frontGradId = `foundryBodyGradFront-${uid}`;
  const backGradId = `foundryBodyGradBack-${uid}`;
  const clickable = Boolean(onSelectMuscle);
  const hoverable = Boolean(onHoverMuscle);
  const resolvedSize = size ?? (compact ? 'compact' : 'default');
  const containerMaxWidth =
    resolvedSize === 'hero'
      ? 'max-w-[440px]'
      : resolvedSize === 'compact'
      ? 'max-w-[310px]'
      : 'max-w-[380px]';
  const svgSizeClass =
    resolvedSize === 'hero'
      ? 'w-36 h-64 xl:w-44 xl:h-76'
      : resolvedSize === 'compact'
      ? 'w-32 h-56'
      : 'w-36 h-64';

  const groupClass =
    clickable || hoverable
      ? 'cursor-pointer transition-opacity duration-150 hover:opacity-100 focus:outline-none'
      : '';

  const labelFor = (m: MuscleGroup) =>
    `${MUSCLE_LABELS[m]}: ${freshness[m]?.freshnessPct ?? 100}% fresh`;

  const muscleGroupProps = (m: MuscleGroup) => ({
    className: groupClass,
    onClick: () => onSelectMuscle?.(m),
    ...(hoverable
      ? {
          onMouseEnter: () => onHoverMuscle?.(m),
          onMouseLeave: () => onHoverMuscle?.(null),
        }
      : {}),
    ...(clickable
      ? {
          role: 'button' as const,
          tabIndex: 0,
          'aria-label': labelFor(m),
          onKeyDown: (e: ReactKeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectMuscle?.(m);
            }
          },
        }
      : {}),
  });

  const propsFor = (m: MuscleGroup) => {
    const s = getMuscleStyle(m, freshness, selectedMuscles, highlightedMuscle);
    return {
      fill: s.fill,
      fillOpacity: s.opacity,
      stroke: s.stroke,
      strokeWidth: s.strokeWidth,
      strokeLinejoin: 'round' as const,
    };
  };

  const renderHalfFrontMuscles = () => (
    <>
      {/* Neck: Sternocleidomastoid & upper trap slope */}
      <g {...muscleGroupProps('neck')}>
        <title>{labelFor('neck')}</title>
        <path
          d="M90,52 Q95,56 99.2,72 L94,74 Q88,67 87,56 Z"
          {...propsFor('neck')}
        />
        <path
          d="M87,58 Q81,66 68,72 L84,74 Q89,68 90,60 Z"
          {...propsFor('neck')}
        />
      </g>

      {/* Shoulders: Contoured anterior + lateral deltoid cap */}
      <g {...muscleGroupProps('shoulders')}>
        <title>{labelFor('shoulders')}</title>
        <path
          d="M68,71 C56,72 47,80 46,94 C45,101 49,107 55,107 C58,100 62,92 67,85 C70,80 71,74 68,71 Z"
          {...propsFor('shoulders')}
        />
      </g>

      {/* Chest: Sculpted pectoralis major */}
      <g {...muscleGroupProps('chest')}>
        <title>{labelFor('chest')}</title>
        <path
          d="M98.5,76 C90,74 78,75 68,76 C63,81 59,89 58,99 C61,111 72,118 85,117 C93,116 98,111 98.8,103 Z"
          {...propsFor('chest')}
        />
      </g>

      {/* Biceps: Fusiform biceps brachii & outer brachialis */}
      <g {...muscleGroupProps('biceps')}>
        <title>{labelFor('biceps')}</title>
        <path
          d="M46,105 C42,116 40,132 42,146 C44,151 49,152 52,147 C56,136 58,120 56,107 C53,109 49,108 46,105 Z"
          {...propsFor('biceps')}
        />
      </g>

      {/* Core: 3-tier rectus abdominis + lower taper + external obliques */}
      <g {...muscleGroupProps('core')}>
        <title>{labelFor('core')}</title>
        {/* Rectus segments */}
        <path d="M84,119 Q91,118 98.8,120 L98.8,137 Q91,138 84,136 Z" {...propsFor('core')} />
        <path d="M84,139 Q91,140 98.8,140 L98.8,158 Q91,159 84,157 Z" {...propsFor('core')} />
        <path d="M84,160 Q91,161 98.8,161 L98.8,180 Q92,181 85,178 Z" {...propsFor('core')} />
        <path d="M86,182 Q92,183 98.8,183 L98.8,209 Q92,206 88,196 Z" {...propsFor('core')} />
        {/* External Oblique */}
        <path
          d="M65,120 C67,138 69,156 66,174 C69,184 75,193 84,197 L82,174 C81,155 81,138 82,122 C75,122 69,121 65,120 Z"
          {...propsFor('core')}
        />
      </g>

      {/* Quads: Vastus lateralis, rectus femoris, vastus medialis (VMO) */}
      <g {...muscleGroupProps('quads')}>
        <title>{labelFor('quads')}</title>
        {/* Vastus Lateralis */}
        <path
          d="M64,210 C59,232 59,264 64,295 C67,301 71,303 73,298 C71,272 72,240 75,216 C71,212 67,210 64,210 Z"
          {...propsFor('quads')}
        />
        {/* Rectus Femoris */}
        <path
          d="M76,214 C73,240 72,272 75,302 C78,306 83,306 85,301 C88,274 88,242 86,216 C83,213 79,212 76,214 Z"
          {...propsFor('quads')}
        />
        {/* Vastus Medialis (VMO teardrop) */}
        <path
          d="M88,236 C89,260 88,286 84,304 C88,308 93,305 95,297 C97,280 95,256 91,236 Z"
          {...propsFor('quads')}
        />
      </g>

      {/* Calves (anterior view outer/inner gastroc silhouettes) */}
      <g {...muscleGroupProps('calves')}>
        <title>{labelFor('calves')}</title>
        <path
          d="M67,330 C63,344 64,362 69,375 C72,364 72,346 71,330 Z"
          {...propsFor('calves')}
        />
        <path
          d="M90,331 C93,345 92,362 87,373 C85,362 85,346 86,331 Z"
          {...propsFor('calves')}
        />
      </g>
    </>
  );

  const renderHalfBackMuscles = () => (
    <>
      {/* Posterior Neck */}
      <g {...muscleGroupProps('neck')}>
        <title>{labelFor('neck')}</title>
        <path
          d="M90,48 C93,50 96,50 99.2,49 L99.2,65 C94,66 89,65 86,62 C88,57 89,52 90,48 Z"
          {...propsFor('neck')}
        />
      </g>

      {/* Rear Deltoids */}
      <g {...muscleGroupProps('shoulders')}>
        <title>{labelFor('shoulders')}</title>
        <path
          d="M69,71 C56,72 47,80 45,94 C44,102 48,108 55,106 C59,98 64,90 71,84 C73,79 72,74 69,71 Z"
          {...propsFor('shoulders')}
        />
      </g>

      {/* Back: Diamond Trapezius, Latissimus Dorsi V-taper, Erector Spinae */}
      <g {...muscleGroupProps('back')}>
        <title>{labelFor('back')}</title>
        {/* Trapezius */}
        <path
          d="M99,65 L86,63 C80,69 74,73 69,75 C71,84 74,94 80,104 C88,116 94,126 99,134 Z"
          {...propsFor('back')}
        />
        {/* Latissimus Dorsi */}
        <path
          d="M71,92 C64,96 59,104 59,116 C61,134 65,150 70,164 C77,158 84,151 90,143 C85,127 79,109 71,92 Z"
          {...propsFor('back')}
        />
        {/* Erector Spinae */}
        <path
          d="M90,145 C86,154 83,167 84,185 C89,187 95,187 98.8,185 L98.8,136 C95,139 92,142 90,145 Z"
          {...propsFor('back')}
        />
      </g>

      {/* Triceps: Lateral + Long Head */}
      <g {...muscleGroupProps('triceps')}>
        <title>{labelFor('triceps')}</title>
        <path
          d="M46,105 C41,118 40,134 42,149 C45,153 50,152 53,146 C57,135 58,119 56,106 C53,108 49,108 46,105 Z"
          {...propsFor('triceps')}
        />
      </g>

      {/* Glutes: Gluteus Medius + Gluteus Maximus */}
      <g {...muscleGroupProps('glutes')}>
        <title>{labelFor('glutes')}</title>
        {/* Gluteus Medius shelf */}
        <path
          d="M70,178 C66,184 64,191 63,200 C71,196 81,193 90,192 C86,185 78,180 70,178 Z"
          {...propsFor('glutes')}
        />
        {/* Gluteus Maximus */}
        <path
          d="M63,202 C61,216 62,229 67,237 C77,242 90,240 98.8,231 L98.8,195 C86,194 73,197 63,202 Z"
          {...propsFor('glutes')}
        />
      </g>

      {/* Hamstrings: Biceps Femoris + Semitendinosus */}
      <g {...muscleGroupProps('hamstrings')}>
        <title>{labelFor('hamstrings')}</title>
        {/* Lateral Biceps Femoris */}
        <path
          d="M65,238 C61,260 62,286 67,308 C71,310 76,307 78,300 C79,278 79,256 77,241 C73,241 69,240 65,238 Z"
          {...propsFor('hamstrings')}
        />
        {/* Medial Semitendinosus / Semimembranosus */}
        <path
          d="M79,241 C80,260 80,284 82,304 C86,308 91,305 93,298 C95,278 94,255 92,237 C88,240 83,241 79,241 Z"
          {...propsFor('hamstrings')}
        />
      </g>

      {/* Calves: Medial + Lateral Gastrocnemius + Soleus */}
      <g {...muscleGroupProps('calves')}>
        <title>{labelFor('calves')}</title>
        {/* Lateral Gastrocnemius */}
        <path
          d="M67,328 C63,341 64,356 69,365 C73,362 76,356 77,348 C77,338 74,330 67,328 Z"
          {...propsFor('calves')}
        />
        {/* Medial Gastrocnemius */}
        <path
          d="M79,327 C78,340 78,354 82,366 C87,364 92,354 92,341 C91,332 86,326 79,327 Z"
          {...propsFor('calves')}
        />
        {/* Soleus lower taper */}
        <path
          d="M70,367 C73,378 75,388 77,396 L83,396 C85,388 87,377 89,366 C84,369 75,369 70,367 Z"
          {...propsFor('calves')}
        />
      </g>
    </>
  );

  const renderHalfSilhouette = (gradId: string) => (
    <>
      {/* Head + Ear + Jawline */}
      <path
        d="M100,14 C89,14 84,22 84,33 C84,44 90,53 100,54 Z"
        fill={`url(#${gradId})`}
      />
      <ellipse cx="83.5" cy="35" rx="2.2" ry="5" fill="var(--bg-surface)" />
      {/* Neck + Torso + Arms + Forearms + Hands + Pelvis + Legs + Feet */}
      <path
        d="M100,51 L90,52 L87,60 C80,66 68,69 57,72 C46,76 42,88 41,103 C38,119 37,136 37,151 C33,166 30,186 28,205 C24,212 22,222 24,232 C26,237 31,237 33,231 C35,224 36,216 37,208 C43,190 49,170 54,151 C57,138 59,124 61,111 C63,128 65,152 63,174 C60,192 58,214 59,240 C60,268 63,294 67,316 C64,334 62,356 67,378 L71,397 C68,403 65,409 67,413 C71,416 83,415 86,410 C87,406 85,400 84,395 C88,376 92,354 93,328 C95,302 97,270 98,238 L100,238 Z"
        fill={`url(#${gradId})`}
        stroke="var(--border-subtle)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </>
  );

  return (
    <div className="space-y-2.5">
      <div className={`grid grid-cols-2 gap-3 ${containerMaxWidth} mx-auto`}>
        {/* FRONT VIEW */}
        <div className="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2.5 flex flex-col items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Anterior · Front
          </span>
          <svg
            viewBox="0 0 200 424"
            className={svgSizeClass}
            role="img"
            aria-label="Anterior anatomical muscle freshness map"
          >
            <defs>
              <linearGradient id={frontGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--bg-surface)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--bg-card)" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            {/* Symmetric body silhouette */}
            {renderHalfSilhouette(frontGradId)}
            <g transform="translate(200, 0) scale(-1, 1)">
              {renderHalfSilhouette(frontGradId)}
            </g>

            {/* Subtle anatomical reference landmarks (clavicle, knees) */}
            <path
              d="M72,74 Q88,78 99,77 M128,74 Q112,78 101,77"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="0.9"
              opacity="0.7"
            />
            <ellipse
              cx="80"
              cy="315"
              rx="6"
              ry="5"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="0.8"
              opacity="0.65"
            />
            <ellipse
              cx="120"
              cy="315"
              rx="6"
              ry="5"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="0.8"
              opacity="0.65"
            />

            {/* Symmetric muscle groups */}
            {renderHalfFrontMuscles()}
            <g transform="translate(200, 0) scale(-1, 1)">{renderHalfFrontMuscles()}</g>
          </svg>
        </div>

        {/* BACK VIEW */}
        <div className="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2.5 flex flex-col items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Posterior · Back
          </span>
          <svg
            viewBox="0 0 200 424"
            className={svgSizeClass}
            role="img"
            aria-label="Posterior anatomical muscle freshness map"
          >
            <defs>
              <linearGradient id={backGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--bg-surface)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--bg-card)" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            {/* Symmetric body silhouette */}
            {renderHalfSilhouette(backGradId)}
            <g transform="translate(200, 0) scale(-1, 1)">
              {renderHalfSilhouette(backGradId)}
            </g>

            {/* Subtle spine & popliteal crease landmarks */}
            <line
              x1="100"
              y1="62"
              x2="100"
              y2="195"
              stroke="var(--border-subtle)"
              strokeWidth="0.9"
              opacity="0.6"
            />
            <path
              d="M71,316 Q80,318 89,315 M129,316 Q120,318 111,315"
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="0.8"
              opacity="0.65"
            />

            {/* Symmetric posterior muscle groups */}
            {renderHalfBackMuscles()}
            <g transform="translate(200, 0) scale(-1, 1)">{renderHalfBackMuscles()}</g>
          </svg>
        </div>
      </div>

      {/* Color Legend */}
      <div className="flex items-center justify-center gap-4 text-[10px] text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#10b981]" />
          80–100% Ready
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />
          50–79% Recovering
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#ff5a36]" />
          &lt;50% Fatigued
        </span>
      </div>
    </div>
  );
}
