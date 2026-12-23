import { TrendingDown } from 'lucide-react';
import type { WorkoutMuscleImpact } from '../engine/freshness';

interface Props {
  impacts: WorkoutMuscleImpact[];
}

export function MuscleImpactCard({ impacts }: Props) {
  if (impacts.length === 0) return null;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
          <TrendingDown className="h-3.5 w-3.5 text-[var(--accent)]" />
          Muscle Readiness Impact
        </div>
        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)] tabular-nums">
          {impacts.length} {impacts.length === 1 ? 'muscle' : 'muscles'}
        </span>
      </div>

      <div className="space-y-2">
        {impacts.map((item) => {
          const deltaClass =
            item.deltaPct <= -35
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : item.deltaPct <= -15
              ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
              : 'bg-[var(--blue-soft)] text-[var(--blue)]';

          const remainingBarClass =
            item.afterPct >= 70
              ? 'bg-[var(--emerald)]'
              : item.afterPct >= 40
              ? 'bg-[var(--amber)]'
              : 'bg-[var(--accent)]';

          return (
            <div key={item.muscle} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {item.label}
                </span>
                <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {item.beforePct}% → {item.afterPct}%
                  </span>
                  <span
                    className={`min-w-[44px] text-center px-1.5 py-0.5 rounded-md text-[10px] font-bold ${deltaClass}`}
                  >
                    {item.deltaPct}%
                  </span>
                </div>
              </div>
              <div
                className="h-1.5 rounded-full bg-[var(--bg-card)] overflow-hidden relative"
                aria-label={`${item.label} readiness changed from ${item.beforePct}% to ${item.afterPct}% (${item.deltaPct}%)`}
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]/30"
                  style={{ width: `${Math.max(0, Math.min(100, item.beforePct))}%` }}
                />
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${remainingBarClass}`}
                  style={{ width: `${Math.max(0, Math.min(100, item.afterPct))}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
