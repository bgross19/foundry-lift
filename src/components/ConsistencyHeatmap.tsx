import { useEffect, useState } from 'react';
import { CalendarDays, Flame } from 'lucide-react';
import type { ConsistencyStats, HeatmapDay } from '../engine/freshness';
import { parseLocalDateNoon } from '../engine/hybridPlan';
import {
  formatHeatmapDayDetail,
  formatHeatmapTotals,
  getHeatmapCellVisual,
  HEATMAP_ACTIVITY_META,
} from '../lib/consistencyVisual';
import type { RunDistanceUnit } from '../types/running';

interface Props {
  stats: ConsistencyStats;
  defaultWeeks?: 8 | 16;
  showRuns?: boolean;
  runUnit?: RunDistanceUnit;
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function formatWeekRowLabel(dateKey: string): string {
  return parseLocalDateNoon(dateKey).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function renderSplitCellSvg(mode: 'single' | 'diagonal_split' | 'tri_diagonal', colors: string[]) {
  if (mode === 'single') {
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block h-full w-full"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="100" height="100" fill={colors[0]} />
      </svg>
    );
  }
  if (mode === 'diagonal_split') {
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="block h-full w-full"
        aria-hidden="true"
      >
        <rect x="0" y="0" width="100" height="100" fill={colors[0]} />
        <polygon points="100,0 100,100 0,100" fill={colors[1]} />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="block h-full w-full"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="100" height="100" fill={colors[0]} />
      <polygon points="44,0 100,0 100,100 22,100" fill={colors[1]} />
      <polygon points="78,0 100,0 100,100 56,100" fill={colors[2]} />
    </svg>
  );
}

export function ConsistencyHeatmap({
  stats,
  defaultWeeks = 8,
  showRuns = true,
  runUnit = 'mi',
}: Props) {
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(null);
  const [showAllWeeks, setShowAllWeeks] = useState(defaultWeeks === 16);

  useEffect(() => {
    setShowAllWeeks(defaultWeeks === 16);
  }, [defaultWeeks]);

  const displayRuns = showRuns || stats.totalRuns > 0;

  // Newest week (current week) at top -> older weeks downward
  const orderedWeeks = [...stats.weeks].reverse();
  const visibleWeeks = showAllWeeks ? orderedWeeks : orderedWeeks.slice(0, 8);

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <CalendarDays className="h-4 w-4 text-[var(--emerald)]" />
          {showAllWeeks ? '16-Week Consistency' : '8-Week Consistency'}
        </h3>
        <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
          <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center gap-1">
            <Flame className="h-3 w-3" />
            {stats.currentWeeklyStreak}w streak
          </span>
          <span className="text-[var(--text-muted)]">Best: {stats.longestWeeklyStreak}w</span>
        </div>
      </div>

      {/* Color & Multi-Activity Legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-[2px] inline-block"
            style={{ backgroundColor: HEATMAP_ACTIVITY_META.lift.color }}
          />
          {HEATMAP_ACTIVITY_META.lift.label}
        </span>
        {displayRuns && (
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2.5 w-2.5 rounded-[2px] inline-block"
              style={{ backgroundColor: HEATMAP_ACTIVITY_META.run.color }}
            />
            {HEATMAP_ACTIVITY_META.run.label}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-[2px] inline-block"
            style={{ backgroundColor: HEATMAP_ACTIVITY_META.mobility.color }}
          />
          {HEATMAP_ACTIVITY_META.mobility.label}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-3.5 rounded-[2px] overflow-hidden inline-block">
            {renderSplitCellSvg('diagonal_split', [
              HEATMAP_ACTIVITY_META.lift.color,
              displayRuns ? HEATMAP_ACTIVITY_META.run.color : HEATMAP_ACTIVITY_META.mobility.color,
            ])}
          </span>
          2 = split
        </span>
        {displayRuns && (
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-3.5 rounded-[2px] overflow-hidden inline-block">
              {renderSplitCellSvg('tri_diagonal', [
                HEATMAP_ACTIVITY_META.lift.color,
                HEATMAP_ACTIVITY_META.run.color,
                HEATMAP_ACTIVITY_META.mobility.color,
              ])}
            </span>
            3 = all
          </span>
        )}
      </div>

      {/* X-axis = Mon–Sun columns, Y-axis = Weeks (newest at top) */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <div className="w-11 shrink-0" />
          <div className="grid grid-cols-7 gap-1.5 flex-1 text-center text-[10px] font-semibold text-[var(--text-muted)] select-none">
            {DAY_LABELS.map((lbl, idx) => (
              <div key={idx}>{lbl}</div>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          {visibleWeeks.map((week, wIdx) => (
            <div key={week[0]?.dateKey ?? wIdx} className="flex items-center gap-2">
              <span className="w-11 shrink-0 text-[10px] text-[var(--text-muted)] tabular-nums text-right pr-1">
                {week[0] ? formatWeekRowLabel(week[0].dateKey) : ''}
              </span>
              <div className="grid grid-cols-7 gap-1.5 flex-1">
                {week.map((day) => {
                  const visual = getHeatmapCellVisual(day);
                  const emptyClass =
                    visual.mode === 'future'
                      ? 'bg-[var(--bg-input)] opacity-40'
                      : visual.mode === 'empty'
                      ? 'bg-[var(--bg-surface)]'
                      : '';

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      disabled={day.isFuture}
                      onClick={() => setSelectedDay(day)}
                      title={visual.title}
                      aria-label={visual.title}
                      className={`h-[18px] w-full rounded-[4px] overflow-hidden relative transition ${emptyClass} ${
                        day.isToday ? 'ring-1 ring-[var(--accent)]' : ''
                      } ${
                        selectedDay?.dateKey === day.dateKey
                          ? 'ring-2 ring-[var(--text-primary)]'
                          : ''
                      }`}
                    >
                      {visual.mode !== 'future' &&
                        visual.mode !== 'empty' &&
                        renderSplitCellSvg(visual.mode, visual.colors)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Selected Day Info / Summary */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)] tabular-nums">
        {selectedDay ? (
          <>
            <span className="flex items-center gap-1.5 min-w-0">
              {selectedDay.activities.length > 0 && (
                <span className="inline-flex items-center gap-0.5 shrink-0">
                  {selectedDay.activities.map((a) => (
                    <span
                      key={a}
                      className="h-2 w-2 rounded-full inline-block"
                      style={{ backgroundColor: HEATMAP_ACTIVITY_META[a].color }}
                    />
                  ))}
                </span>
              )}
              <span className="truncate">
                <strong className="text-[var(--text-primary)]">{selectedDay.dateKey}:</strong>{' '}
                {formatHeatmapDayDetail(selectedDay, runUnit)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDay(null)}
              className="text-[var(--text-muted)] underline shrink-0"
            >
              Clear
            </button>
          </>
        ) : (
          <>
            <span className="truncate">{formatHeatmapTotals(stats, displayRuns)}</span>
            {orderedWeeks.length > 8 ? (
              <button
                type="button"
                onClick={() => setShowAllWeeks((prev) => !prev)}
                className="font-semibold text-[var(--accent)] hover:underline shrink-0"
              >
                {showAllWeeks ? 'Show recent 8 weeks' : 'Show all 16 weeks'}
              </button>
            ) : (
              <span>Tap any square for details</span>
            )}
          </>
        )}
      </div>
    </section>
  );
}
