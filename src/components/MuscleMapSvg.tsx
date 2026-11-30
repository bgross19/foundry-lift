import { MUSCLE_LABELS } from '../data/splits';
import type { MuscleFreshness, MuscleGroup } from '../types/workout';

interface Props {
  freshness: Record<MuscleGroup, MuscleFreshness>;
  selectedMuscles?: MuscleGroup[];
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  compact?: boolean;
}

function getMuscleFill(
  muscle: MuscleGroup,
  freshness: Record<MuscleGroup, MuscleFreshness>,
  selectedMuscles?: MuscleGroup[]
): { fill: string; opacity: number; stroke: string } {
  const pct = freshness[muscle]?.freshnessPct ?? 100;
  const isSelected = selectedMuscles?.includes(muscle);

  let fill = '#10b981'; // >= 80% fresh
  if (pct < 50) fill = '#ff5a36';
  else if (pct < 80) fill = '#f59e0b';

  return {
    fill,
    opacity: selectedMuscles && selectedMuscles.length > 0 ? (isSelected ? 0.92 : 0.32) : 0.78,
    stroke: isSelected ? '#ffffff' : 'rgba(255,255,255,0.18)',
  };
}

export function MuscleMapSvg({
  freshness,
  selectedMuscles,
  onSelectMuscle,
  compact = false,
}: Props) {
  const styleFor = (m: MuscleGroup) => getMuscleFill(m, freshness, selectedMuscles);
  const clickable = Boolean(onSelectMuscle);
  const cls = clickable ? 'cursor-pointer transition-opacity hover:opacity-100' : '';

  const renderLabel = (m: MuscleGroup) =>
    `${MUSCLE_LABELS[m]}: ${freshness[m]?.freshnessPct ?? 100}% fresh`;

  return (
    <div className="space-y-2">
      <div className={`grid grid-cols-2 gap-3 ${compact ? 'max-w-[290px]' : 'max-w-sm'} mx-auto`}>
        {/* FRONT VIEW */}
        <div className="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2.5 flex flex-col items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Front
          </span>
          <svg
            viewBox="0 0 140 230"
            className={compact ? 'w-28 h-44' : 'w-32 h-52'}
            role="img"
            aria-label="Front muscle freshness map"
          >
            {/* Base silhouette head & limbs */}
            <circle cx="70" cy="20" r="13" fill="var(--bg-surface)" stroke="var(--border-subtle)" />
            <path
              d="M52,40 L88,40 L98,95 L86,128 L54,128 L42,95 Z"
              fill="var(--bg-surface)"
              stroke="var(--border-subtle)"
            />
            {/* Forearms / hands */}
            <rect x="20" y="92" width="12" height="36" rx="5" fill="var(--bg-surface)" />
            <rect x="108" y="92" width="12" height="36" rx="5" fill="var(--bg-surface)" />
            {/* Shins / feet */}
            <rect x="46" y="180" width="17" height="38" rx="6" fill="var(--bg-surface)" />
            <rect x="77" y="180" width="17" height="38" rx="6" fill="var(--bg-surface)" />

            {/* Neck */}
            <g
              className={cls}
              onClick={() => onSelectMuscle?.('neck')}
            >
              <title>{renderLabel('neck')}</title>
              <rect
                x="62"
                y="32"
                width="16"
                height="10"
                rx="4"
                fill={styleFor('neck').fill}
                fillOpacity={styleFor('neck').opacity}
                stroke={styleFor('neck').stroke}
              />
            </g>

            {/* Shoulders (Front Delts) */}
            <g className={cls} onClick={() => onSelectMuscle?.('shoulders')}>
              <title>{renderLabel('shoulders')}</title>
              <ellipse
                cx="39"
                cy="51"
                rx="11"
                ry="12"
                fill={styleFor('shoulders').fill}
                fillOpacity={styleFor('shoulders').opacity}
                stroke={styleFor('shoulders').stroke}
              />
              <ellipse
                cx="101"
                cy="51"
                rx="11"
                ry="12"
                fill={styleFor('shoulders').fill}
                fillOpacity={styleFor('shoulders').opacity}
                stroke={styleFor('shoulders').stroke}
              />
            </g>

            {/* Chest */}
            <g className={cls} onClick={() => onSelectMuscle?.('chest')}>
              <title>{renderLabel('chest')}</title>
              <path
                d="M48,46 L69,46 L69,71 Q54,73 46,64 Z"
                fill={styleFor('chest').fill}
                fillOpacity={styleFor('chest').opacity}
                stroke={styleFor('chest').stroke}
              />
              <path
                d="M92,46 L71,46 L71,71 Q86,73 94,64 Z"
                fill={styleFor('chest').fill}
                fillOpacity={styleFor('chest').opacity}
                stroke={styleFor('chest').stroke}
              />
            </g>

            {/* Biceps */}
            <g className={cls} onClick={() => onSelectMuscle?.('biceps')}>
              <title>{renderLabel('biceps')}</title>
              <rect
                x="23"
                y="62"
                width="12"
                height="28"
                rx="6"
                fill={styleFor('biceps').fill}
                fillOpacity={styleFor('biceps').opacity}
                stroke={styleFor('biceps').stroke}
              />
              <rect
                x="105"
                y="62"
                width="12"
                height="28"
                rx="6"
                fill={styleFor('biceps').fill}
                fillOpacity={styleFor('biceps').opacity}
                stroke={styleFor('biceps').stroke}
              />
            </g>

            {/* Core */}
            <g className={cls} onClick={() => onSelectMuscle?.('core')}>
              <title>{renderLabel('core')}</title>
              <rect
                x="55"
                y="74"
                width="30"
                height="48"
                rx="7"
                fill={styleFor('core').fill}
                fillOpacity={styleFor('core').opacity}
                stroke={styleFor('core').stroke}
              />
            </g>

            {/* Quads */}
            <g className={cls} onClick={() => onSelectMuscle?.('quads')}>
              <title>{renderLabel('quads')}</title>
              <path
                d="M44,128 L68,128 L65,178 L45,178 Z"
                fill={styleFor('quads').fill}
                fillOpacity={styleFor('quads').opacity}
                stroke={styleFor('quads').stroke}
              />
              <path
                d="M72,128 L96,128 L95,178 L75,178 Z"
                fill={styleFor('quads').fill}
                fillOpacity={styleFor('quads').opacity}
                stroke={styleFor('quads').stroke}
              />
            </g>
          </svg>
        </div>

        {/* BACK VIEW */}
        <div className="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-2.5 flex flex-col items-center">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Back
          </span>
          <svg
            viewBox="0 0 140 230"
            className={compact ? 'w-28 h-44' : 'w-32 h-52'}
            role="img"
            aria-label="Back muscle freshness map"
          >
            {/* Base silhouette head & limbs */}
            <circle cx="70" cy="20" r="13" fill="var(--bg-surface)" stroke="var(--border-subtle)" />
            <path
              d="M52,40 L88,40 L98,95 L86,128 L54,128 L42,95 Z"
              fill="var(--bg-surface)"
              stroke="var(--border-subtle)"
            />
            <rect x="20" y="92" width="12" height="36" rx="5" fill="var(--bg-surface)" />
            <rect x="108" y="92" width="12" height="36" rx="5" fill="var(--bg-surface)" />

            {/* Neck */}
            <g className={cls} onClick={() => onSelectMuscle?.('neck')}>
              <title>{renderLabel('neck')}</title>
              <rect
                x="62"
                y="32"
                width="16"
                height="10"
                rx="4"
                fill={styleFor('neck').fill}
                fillOpacity={styleFor('neck').opacity}
                stroke={styleFor('neck').stroke}
              />
            </g>

            {/* Rear Delts / Shoulders */}
            <g className={cls} onClick={() => onSelectMuscle?.('shoulders')}>
              <title>{renderLabel('shoulders')}</title>
              <ellipse
                cx="39"
                cy="51"
                rx="11"
                ry="12"
                fill={styleFor('shoulders').fill}
                fillOpacity={styleFor('shoulders').opacity}
                stroke={styleFor('shoulders').stroke}
              />
              <ellipse
                cx="101"
                cy="51"
                rx="11"
                ry="12"
                fill={styleFor('shoulders').fill}
                fillOpacity={styleFor('shoulders').opacity}
                stroke={styleFor('shoulders').stroke}
              />
            </g>

            {/* Back (Traps + Lats) */}
            <g className={cls} onClick={() => onSelectMuscle?.('back')}>
              <title>{renderLabel('back')}</title>
              <path
                d="M47,44 L93,44 L86,104 L70,112 L54,104 Z"
                fill={styleFor('back').fill}
                fillOpacity={styleFor('back').opacity}
                stroke={styleFor('back').stroke}
              />
            </g>

            {/* Triceps */}
            <g className={cls} onClick={() => onSelectMuscle?.('triceps')}>
              <title>{renderLabel('triceps')}</title>
              <rect
                x="23"
                y="62"
                width="12"
                height="28"
                rx="6"
                fill={styleFor('triceps').fill}
                fillOpacity={styleFor('triceps').opacity}
                stroke={styleFor('triceps').stroke}
              />
              <rect
                x="105"
                y="62"
                width="12"
                height="28"
                rx="6"
                fill={styleFor('triceps').fill}
                fillOpacity={styleFor('triceps').opacity}
                stroke={styleFor('triceps').stroke}
              />
            </g>

            {/* Glutes */}
            <g className={cls} onClick={() => onSelectMuscle?.('glutes')}>
              <title>{renderLabel('glutes')}</title>
              <path
                d="M46,112 L69,112 L68,140 Q52,144 45,132 Z"
                fill={styleFor('glutes').fill}
                fillOpacity={styleFor('glutes').opacity}
                stroke={styleFor('glutes').stroke}
              />
              <path
                d="M71,112 L94,112 L95,132 Q88,144 72,140 Z"
                fill={styleFor('glutes').fill}
                fillOpacity={styleFor('glutes').opacity}
                stroke={styleFor('glutes').stroke}
              />
            </g>

            {/* Hamstrings */}
            <g className={cls} onClick={() => onSelectMuscle?.('hamstrings')}>
              <title>{renderLabel('hamstrings')}</title>
              <rect
                x="45"
                y="142"
                width="21"
                height="36"
                rx="7"
                fill={styleFor('hamstrings').fill}
                fillOpacity={styleFor('hamstrings').opacity}
                stroke={styleFor('hamstrings').stroke}
              />
              <rect
                x="74"
                y="142"
                width="21"
                height="36"
                rx="7"
                fill={styleFor('hamstrings').fill}
                fillOpacity={styleFor('hamstrings').opacity}
                stroke={styleFor('hamstrings').stroke}
              />
            </g>

            {/* Calves */}
            <g className={cls} onClick={() => onSelectMuscle?.('calves')}>
              <title>{renderLabel('calves')}</title>
              <ellipse
                cx="55"
                cy="198"
                rx="9"
                ry="18"
                fill={styleFor('calves').fill}
                fillOpacity={styleFor('calves').opacity}
                stroke={styleFor('calves').stroke}
              />
              <ellipse
                cx="85"
                cy="198"
                rx="9"
                ry="18"
                fill={styleFor('calves').fill}
                fillOpacity={styleFor('calves').opacity}
                stroke={styleFor('calves').stroke}
              />
            </g>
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
