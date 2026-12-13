import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { RUN_WORKOUT_TEMPLATES } from '../engine/runningZones';
import { useBackHandler } from '../lib/useBackHandler';
import type { PlanTemplate, PlanTemplateItem } from '../types/coach';
import type { PlannedWorkoutSport, RunDistanceUnit } from '../types/running';

interface Props {
  initialTemplate?: PlanTemplate | null;
  coachId: string;
  unit: RunDistanceUnit;
  onSave: (
    template: Omit<PlanTemplate, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void>;
  onClose: () => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function PlanTemplateModal({
  initialTemplate,
  coachId,
  unit,
  onSave,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [name, setName] = useState(initialTemplate?.name ?? '');
  const [description, setDescription] = useState(initialTemplate?.description ?? '');
  const [weeks, setWeeks] = useState(initialTemplate?.weeks ?? 1);
  const [items, setItems] = useState<PlanTemplateItem[]>(initialTemplate?.items ?? []);
  const [busy, setBusy] = useState(false);

  // Quick-item composer state
  const [newWeek, setNewWeek] = useState(0);
  const [newDay, setNewDay] = useState(0);
  const [newPresetKey, setNewPresetKey] = useState<string>('run:easy');
  const [newNotes, setNewNotes] = useState('');

  const handleAddItem = () => {
    const [kind, key] = newPresetKey.split(':');
    const id = `tpl-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (kind === 'run') {
      const tpl = RUN_WORKOUT_TEMPLATES.find((t) => t.id === key) ?? RUN_WORKOUT_TEMPLATES[0];
      setItems([
        ...items,
        {
          id,
          weekOffset: Math.min(weeks - 1, Math.max(0, newWeek)),
          dayOfWeek: newDay,
          sport: 'run',
          title: tpl.title,
          notes: newNotes.trim(),
          runCategory: tpl.runCategory,
          priority: tpl.priority,
          steps: tpl.buildSteps(unit),
        },
      ]);
    } else {
      const strengthMap: Record<string, { sport: PlannedWorkoutSport; title: string; dayKey: string }> = {
        runner_lower: { sport: 'strength', title: 'Lower Stability & Power', dayKey: 'runner_lower' },
        runner_upper: { sport: 'strength', title: 'Upper Posture & Trunk', dayKey: 'runner_upper' },
        legs: { sport: 'strength', title: 'Strength: Legs', dayKey: 'legs' },
        full_a: { sport: 'strength', title: 'Full Body Strength', dayKey: 'full_a' },
        mobility: { sport: 'mobility', title: 'Stretching & Mobility', dayKey: 'mobility' },
      };
      const picked = strengthMap[key] ?? strengthMap.full_a;
      setItems([
        ...items,
        {
          id,
          weekOffset: Math.min(weeks - 1, Math.max(0, newWeek)),
          dayOfWeek: newDay,
          sport: picked.sport,
          title: picked.title,
          notes: newNotes.trim(),
          strengthDayKey: picked.dayKey,
        },
      ]);
    }
    setNewNotes('');
  };

  const sortedItems = [...items].sort((a, b) =>
    a.weekOffset !== b.weekOffset ? a.weekOffset - b.weekOffset : a.dayOfWeek - b.dayOfWeek
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSave({
        id: initialTemplate?.id,
        coachId,
        name: name.trim(),
        description: description.trim(),
        weeks,
        items: sortedItems,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-no-ptr="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold">
              {initialTemplate ? 'Edit Hybrid Template' : 'New Hybrid Plan Template'}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Build reusable multi-week run + strength blocks for athletes or groups
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close template modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs safe-bottom">
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Template Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. 4-Week Base + Strength"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[var(--text-secondary)] block">Weeks</span>
              <input
                type="number"
                min={1}
                max={16}
                value={weeks}
                onChange={(e) => {
                  const nextWeeks = Math.max(1, Math.min(16, Number(e.target.value) || 1));
                  setWeeks(nextWeeks);
                  setItems((prev) => prev.filter((item) => item.weekOffset < nextWeeks));
                  setNewWeek((prev) => Math.min(prev, nextWeeks - 1));
                }}
                className="w-full h-10 px-2 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center font-bold tabular-nums"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium text-[var(--text-secondary)] block">Description</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Target athlete level, focus, or race distance"
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]"
            />
          </label>

          {/* Add session to template */}
          <div className="rounded-xl bg-[var(--bg-surface)] p-3 space-y-2 border border-[var(--border-subtle)]">
            <div className="font-bold text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              Add Session Slot
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <select
                value={newWeek}
                onChange={(e) => setNewWeek(Number(e.target.value) || 0)}
                className="h-9 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              >
                {Array.from({ length: weeks }, (_, w) => (
                  <option key={w} value={w}>
                    Week {w + 1}
                  </option>
                ))}
              </select>
              <select
                value={newDay}
                onChange={(e) => setNewDay(Number(e.target.value) || 0)}
                className="h-9 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              >
                {WEEKDAYS.map((d, idx) => (
                  <option key={d} value={idx}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={newPresetKey}
                onChange={(e) => setNewPresetKey(e.target.value)}
                className="h-9 px-2 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)] font-semibold"
              >
                <optgroup label="Running">
                  {RUN_WORKOUT_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={`run:${tpl.id}`}>
                      Run: {tpl.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Strength & Mobility">
                  <option value="strength:runner_lower">Lift: Lower Stability</option>
                  <option value="strength:runner_upper">Lift: Upper & Core</option>
                  <option value="strength:legs">Lift: Legs</option>
                  <option value="strength:full_a">Lift: Full Body</option>
                  <option value="strength:mobility">Mobility Flow</option>
                </optgroup>
              </select>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional coaching note..."
                className="flex-1 h-9 px-2.5 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]"
              />
              <button
                type="button"
                onClick={handleAddItem}
                className="h-9 px-3 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] font-bold flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                Add
              </button>
            </div>
          </div>

          {/* Items list */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Scheduled Sessions ({sortedItems.length})
            </div>
            {sortedItems.length === 0 ? (
              <div className="rounded-xl bg-[var(--bg-surface)] p-3 text-center text-[var(--text-muted)]">
                No sessions added yet.
              </div>
            ) : (
              sortedItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      W{item.weekOffset + 1} · {WEEKDAYS[item.dayOfWeek]} — {item.title}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">
                      {item.sport}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setItems(items.filter((x) => x.id !== item.id))}
                    className="h-7 w-7 rounded-lg bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 shrink-0"
                    aria-label="Remove template session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm disabled:opacity-55"
          >
            {busy ? 'Saving...' : 'Save Template'}
          </button>
        </form>
      </div>
    </div>
  );
}
