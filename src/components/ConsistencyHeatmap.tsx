import { useState } from 'react';
import { CalendarDays, Flame } from 'lucide-react';
import type { ConsistencyStats, HeatmapDay } from '../engine/freshness';

interface Props {
  stats: ConsistencyStats;
}

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function ConsistencyHeatmap({ stats }: Props) {
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(null);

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

      {/* 16-Week Grid */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <div className="grid grid-rows-7 gap-1 text-[9px] text-[var(--text-muted)] pr-1 select-none">
          {DAY_LABELS.map((lbl, idx) => (
            <div key={idx} className="h-3.5 flex items-center">
              {idx % 2 === 0 ? lbl : ''}
            </div>
          ))}
        </div>

        <div className="flex gap-1 flex-1 justify-between">
          {stats.weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-rows-7 gap-1">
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
                    className={`h-3.5 w-3.5 rounded-[3px] transition ${bg} ${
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
          ))}
        </div>
      </div>

      {/* Selected Day Info / Summary */}
      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)] tabular-nums">
        {selectedDay ? (
          <>
            <span>
              <strong className="text-[var(--text-primary)]">{selectedDay.dateKey}:</strong>{' '}
              {selectedDay.count > 0
                ? `${selectedDay.titles.join(', ')} (${selectedDay.workingSets} sets)`
                : 'Rest / Run day'}
            </span>
            <button
              onClick={() => setSelectedDay(null)}
              className="text-[var(--text-muted)] underline"
            >
              Clear
            </button>
          </>
        ) : (
          <>
            <span>{stats.totalWorkouts} total logged sessions</span>
            <span>Tap any square for details</span>
          </>
        )}
      </div>
    </section>
  );
}
