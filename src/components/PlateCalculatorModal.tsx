import { useEffect, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { calculatePlates } from '../engine/plates';
import { useBackHandler } from '../lib/useBackHandler';
import type { Units } from '../types/workout';

interface Props {
  initialWeight: number;
  barWeight: number;
  units: Units;
  onClose: () => void;
  onApplyWeight?: (weight: number) => void;
}

const PLATE_COLORS: Record<number, { bg: string; height: string; text: string }> = {
  45: { bg: 'bg-blue-500', height: 'h-20', text: 'text-white' },
  35: { bg: 'bg-amber-400', height: 'h-17', text: 'text-slate-950' },
  25: { bg: 'bg-emerald-500', height: 'h-15', text: 'text-white' },
  20: { bg: 'bg-blue-500', height: 'h-20', text: 'text-white' },
  15: { bg: 'bg-amber-400', height: 'h-16', text: 'text-slate-950' },
  10: { bg: 'bg-slate-200', height: 'h-12', text: 'text-slate-950' },
  5: { bg: 'bg-red-500', height: 'h-10', text: 'text-white' },
  2.5: { bg: 'bg-zinc-400', height: 'h-8', text: 'text-slate-950' },
  1.25: { bg: 'bg-zinc-500', height: 'h-7', text: 'text-white' },
};

export function PlateCalculatorModal({
  initialWeight,
  barWeight,
  units,
  onClose,
  onApplyWeight,
}: Props) {
  useBackHandler(onClose);
  const step = units === 'kg' ? 2.5 : 5;
  const [weight, setWeight] = useState(
    initialWeight > 0 ? initialWeight : units === 'kg' ? 60 : 135
  );
  const [weightInput, setWeightInput] = useState(() =>
    String(initialWeight > 0 ? initialWeight : units === 'kg' ? 60 : 135)
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyWeightVal = (next: number) => {
    const clamped = Math.max(0, next);
    setWeight(clamped);
    setWeightInput(String(clamped));
  };

  const breakdown = calculatePlates(weight, barWeight, units);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Barbell Plate Calculator"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold">Barbell Plate Calculator</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {barWeight} {units} bar · Plates shown per side
            </p>
          </div>
          <button
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
            aria-label="Close plate calculator"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Weight Stepper & Direct Entry */}
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface)] p-3 mb-5">
          <button
            type="button"
            onClick={() => applyWeightVal(Math.max(barWeight, weight - step))}
            className="h-12 w-12 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label={`Subtract ${step} ${units}`}
          >
            <Minus className="h-5 w-5" />
          </button>
          <div className="text-center min-w-0 flex-1">
            <div className="inline-flex items-baseline justify-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                step={step}
                min={0}
                value={weightInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setWeightInput(raw);
                  const parsed = Number(raw);
                  if (Number.isFinite(parsed) && parsed >= 0) {
                    setWeight(parsed);
                  }
                }}
                onBlur={() => setWeightInput(String(weight))}
                aria-label={`Target barbell weight in ${units}`}
                className="w-24 text-center text-3xl font-bold tabular-nums bg-transparent border-b border-dashed border-[var(--border-subtle)] focus:border-[var(--accent)] focus:outline-none"
              />
              <span className="text-base font-medium text-[var(--text-secondary)]">{units}</span>
            </div>
            {breakdown.belowBar ? (
              <p className="text-xs text-[var(--amber)] mt-1">
                Bar alone weighs {barWeight} {units}
              </p>
            ) : (
              breakdown.remainder !== 0 && (
                <p className="text-xs text-[var(--amber)] mt-1">
                  Closest loadable: {breakdown.achievedWeight} {units}
                </p>
              )
            )}
          </div>
          <button
            type="button"
            onClick={() => applyWeightVal(weight + step)}
            className="h-12 w-12 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label={`Add ${step} ${units}`}
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Barbell Sleeve */}
        <div className="rounded-2xl bg-[var(--bg-input)] border border-[var(--border-subtle)] p-4 mb-4">
          <div className="flex items-center justify-center min-h-[96px] overflow-x-auto px-1">
            {/* Bar shaft */}
            <div className="h-3 w-12 bg-zinc-500 rounded-l-full shrink-0" />
            {/* Collar */}
            <div className="h-8 w-3 bg-zinc-400 rounded-xs mr-0.5 shrink-0" />
            {/* Plates */}
            {breakdown.perSide.length === 0 ? (
              <div className="px-4 py-2 text-xs text-[var(--text-secondary)] shrink-0">
                Empty bar ({barWeight} {units})
              </div>
            ) : (
              <div className="flex items-center gap-1 shrink-0">
                {breakdown.perSide.map((plate, i) => {
                  const style = PLATE_COLORS[plate] ?? {
                    bg: 'bg-zinc-500',
                    height: 'h-12',
                    text: 'text-white',
                  };
                  return (
                    <div
                      key={`${plate}-${i}`}
                      className={`${style.bg} ${style.height} ${style.text} min-w-[24px] px-1 rounded-xs flex items-center justify-center text-[11px] font-bold tabular-nums shadow shrink-0`}
                    >
                      {plate}
                    </div>
                  );
                })}
              </div>
            )}
            {/* Sleeve end */}
            <div className="h-3.5 w-8 bg-zinc-600 rounded-r-sm ml-0.5 shrink-0" />
          </div>

          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-secondary)]">Per side:</span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {breakdown.perSide.length > 0
                ? breakdown.perSide.map((p) => `${p}`).join(' + ') + ` ${units}`
                : 'No plates'}
            </span>
          </div>
        </div>

        {/* Quick presets */}
        <div className="flex gap-2 mb-4 overflow-x-auto no-scrollbar">
          {(units === 'kg' ? [40, 60, 80, 100, 120] : [95, 135, 185, 225, 275, 315]).map((preset) => (
            <button
              key={preset}
              onClick={() => applyWeightVal(preset)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums shrink-0 border transition ${
                weight === preset
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {preset} {units}
            </button>
          ))}
        </div>

        {onApplyWeight && (
          <button
            onClick={() => {
              onApplyWeight(breakdown.achievedWeight);
              onClose();
            }}
            className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold text-sm active:scale-[0.99] transition"
          >
            Use {breakdown.achievedWeight} {units}
          </button>
        )}
      </div>
    </div>
  );
}
