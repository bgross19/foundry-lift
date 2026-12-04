import { useEffect, useState } from 'react';
import { CalendarDays, Flame } from 'lucide-react';
import type { ConsistencyStats, HeatmapDay } from '../engine/freshness';
import { parseLocalDateNoon } from '../engine/hybridPlan';

interface Props {
  stats: ConsistencyStats;
  defaultWeeks?: 8 | 16;
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function formatWeekRowLabel(dateKey: string): string {
  return parseLocalDateNoon(dateKey).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function ConsistencyHeatmap({ stats, defaultWeeks = 8 }: Props) {
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(null);
  const [showAllWeeks, setShowAllWeeks] = useState(defaultWeeks === 16);

  useEffect(() => {
    setShowAllWeeks(defaultWeeks === 16);
  }, [defaultWeeks]);

  // Newest week (current week) at top -> older weeks downward
  const orderedWeeks = [...stats.weeks].reverse();
  const visibleWeeks = showAllWeeks ? orderedWeeks : orderedWeeks.slice(0, 8);

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold flex items-center gap-1.5">
          <CalendarDays className="h-4 w-4 text-[var(--emerald)]" />
          16-Week Consistency
        </h3>
        <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
          <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center gap-1">
            <Flame className="h-3 w-3" />
            {stats.currentWeeklyStreak}w streak
          </span>
          <span className="text-[var(--text-muted)]">Best: {stats.longestWeeklyStreak}w</span>
        </div>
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
                  let bg = 'bg-[var(--bg-surface)]';
                  if (day.isFuture) bg = 'bg-[var(--bg-input)] opacity-40';
                  else if (day.count >= 2) bg = 'bg-[var(--emerald)]';
                  else if (day.count === 1) {
                    bg =
                      day.workingSets >= 15
                        ? 'bg-[var(--emerald)]'
                        : 'bg-[var(--emerald)]/65';
                  }

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      disabled={day.isFuture}
                      onClick={() => setSelectedDay(day)}
                      title={`${day.dateKey}: ${day.count} workout(s)`}
                      className={`h-4 w-full rounded-[4px] transition ${bg} ${
                        day.isToday ? 'ring-1 ring-[var(--accent)]' : ''
                      } ${
                        selectedDay?.dateKey === day.dateKey
                          ? 'ring-2 ring-white'
                          : ''
                      }`}
                    />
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
            <span className="truncate">
              <strong className="text-[var(--text-primary)]">{selectedDay.dateKey}:</strong>{' '}
              {selectedDay.count > 0
                ? `${selectedDay.titles.join(', ')} (${selectedDay.workingSets} sets)`
                : 'Rest / Run day'}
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
            <span>{stats.totalWorkouts} total logged sessions</span>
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
