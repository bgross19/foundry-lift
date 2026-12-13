import { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCopy,
  FileJson,
  Flag,
  Layers,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BUILT_IN_RUN_PLANS, SAMPLE_PARTNER_PLAN_JSON } from '../data/runPlans';
import {
  addDaysToDateString,
  formatShortCalendarDate,
  toLocalDateString,
} from '../engine/hybridPlan';
import {
  getActivePlanProgress,
  getRemovablePlanWorkoutIds,
  instantiateRunPlan,
  parseAndValidateFoundryPlanJson,
  shiftActiveRunPlanDates,
} from '../engine/runPlans';
import { KM_PER_MILE, RACE_DISTANCE_LABELS } from '../engine/runningZones';
import { useBackHandler } from '../lib/useBackHandler';
import type {
  ActiveRunPlanState,
  FoundryRunPlanV1,
  PlannedWorkout,
  RaceDistanceKey,
  RunDistanceUnit,
  RunningPaceProfile,
} from '../types/running';

type ModalTab = 'browse' | 'partner' | 'active';
type DistanceFilter = 'all' | RaceDistanceKey;
type LevelFilter = 'all' | 'base' | 'performance';

interface Props {
  initialTab?: ModalTab;
  unit: RunDistanceUnit;
  paceProfile: RunningPaceProfile | null;
  plannedWorkouts: PlannedWorkout[];
  activePlan: ActiveRunPlanState | null;
  onApplyBatch: (
    upserts: PlannedWorkout[],
    deleteIds: string[],
    nextActivePlan: ActiveRunPlanState | null,
    feedbackMsg: string
  ) => void;
  onClose: () => void;
}

const DISTANCE_FILTERS: Array<{ id: DistanceFilter; label: string }> = [
  { id: 'all', label: 'All Distances' },
  { id: '5k', label: '5K' },
  { id: '10k', label: '10K' },
  { id: 'half', label: 'Half Marathon' },
  { id: 'marathon', label: 'Marathon' },
];

const LEVEL_FILTERS: Array<{ id: LevelFilter; label: string }> = [
  { id: 'all', label: 'All Levels' },
  { id: 'base', label: 'Base / Finisher' },
  { id: 'performance', label: 'Performance' },
];

export function RunPlansModal({
  initialTab,
  unit,
  paceProfile,
  plannedWorkouts,
  activePlan,
  onApplyBatch,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const todayStr = toLocalDateString();
  const [tab, setTab] = useState<ModalTab>(
    initialTab ?? (activePlan ? 'active' : 'browse')
  );
  const [distanceFilter, setDistanceFilter] = useState<DistanceFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [selectedPlan, setSelectedPlan] = useState<FoundryRunPlanV1 | null>(null);

  const [raceName, setRaceName] = useState('');
  const [raceDate, setRaceDate] = useState(() => addDaysToDateString(todayStr, 56));
  const [longRunDay, setLongRunDay] = useState<5 | 6>(activePlan?.longRunDay ?? 6);
  const [conflictMode, setConflictMode] = useState<'replace' | 'keep'>('replace');

  const [partnerJsonInput, setPartnerJsonInput] = useState('');
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const [copiedSample, setCopiedSample] = useState(false);

  const [shiftDateDraft, setShiftDateDraft] = useState(
    activePlan?.raceDate ?? addDaysToDateString(todayStr, 56)
  );
  const [confirmRemoveBlock, setConfirmRemoveBlock] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSelectPlan = (plan: FoundryRunPlanV1) => {
    setSelectedPlan(plan);
    setRaceName(`${RACE_DISTANCE_LABELS[plan.distance]} Goal Race`);
    const recommendedOffsetDays = plan.weeksCount * 7;
    setRaceDate(addDaysToDateString(todayStr, recommendedOffsetDays));
  };

  const handleSwitchTab = (nextTab: ModalTab) => {
    setTab(nextTab);
    if (nextTab !== tab) {
      setSelectedPlan(null);
    }
  };

  const previewResult =
    selectedPlan && raceDate >= todayStr
      ? instantiateRunPlan({
          plan: selectedPlan,
          raceDate,
          raceName,
          longRunDay,
          unit,
          paceProfile,
          existingWorkouts: plannedWorkouts,
          conflictMode,
          todayDateStr: todayStr,
        })
      : null;

  const handleImportPlan = () => {
    if (!previewResult || !selectedPlan) return;
    const trimmedNote =
      previewResult.trimmedWeeks > 0
        ? ` (trimmed ${previewResult.trimmedWeeks} early base wk${
            previewResult.trimmedWeeks === 1 ? '' : 's'
          } to match Race Day)`
        : '';
    onApplyBatch(
      previewResult.workoutsToUpsert,
      previewResult.workoutIdsToDelete,
      previewResult.activePlan,
      `Imported ${selectedPlan.name}: ${previewResult.workoutsToUpsert.length} runs scheduled${trimmedNote}.`
    );
    onClose();
  };

  const handleValidatePartnerJson = () => {
    setPartnerError(null);
    const res = parseAndValidateFoundryPlanJson(partnerJsonInput);
    if (!res.ok) {
      setPartnerError(res.error);
      return;
    }
    handleSelectPlan(res.plan);
  };

  const handleUploadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setPartnerJsonInput(text);
      const res = parseAndValidateFoundryPlanJson(text);
      if (res.ok) {
        setPartnerError(null);
        handleSelectPlan(res.plan);
      } else {
        setPartnerError(res.error);
      }
    } catch {
      setPartnerError('Could not read the selected JSON file.');
    }
  };

  const filteredPlans = BUILT_IN_RUN_PLANS.filter((p) => {
    if (distanceFilter !== 'all' && p.distance !== distanceFilter) return false;
    if (levelFilter !== 'all' && p.level !== levelFilter) return false;
    return true;
  });

  const formatPeakVolume = (peakMiles: number): string => {
    if (unit === 'km') {
      return `~${Math.round(peakMiles * KM_PER_MILE)} km/wk`;
    }
    return `~${peakMiles} mi/wk`;
  };

  const activeProgress = activePlan ? getActivePlanProgress(activePlan, todayStr) : null;
  const removableCount = activePlan
    ? getRemovablePlanWorkoutIds(plannedWorkouts, activePlan.blockId).length
    : 0;

  const renderPlanConfigurator = (backLabel?: string) => {
    if (!selectedPlan) return null;
    return (
      <div className="space-y-3.5 text-xs">
        {backLabel && (
          <button
            type="button"
            onClick={() => setSelectedPlan(null)}
            className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
          >
            {backLabel}
          </button>
        )}

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold text-sm">{selectedPlan.name}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold uppercase">
              {selectedPlan.provider.badgeLabel ?? 'Plan'} · {selectedPlan.provider.name}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            {selectedPlan.summary}
          </p>
          <div className="text-[11px] font-semibold text-[var(--text-primary)] tabular-nums pt-0.5">
            {selectedPlan.weeksCount} weeks · {selectedPlan.daysPerWeek} runs/wk ·{' '}
            {formatPeakVolume(selectedPlan.peakWeeklyMiles)} peak
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
          <label className="space-y-1 block">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Race Name
            </span>
            <input
              type="text"
              value={raceName}
              onChange={(e) => setRaceName(e.target.value)}
              placeholder="e.g. Indy Half Marathon"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
              Target Race Date
            </span>
            <input
              type="date"
              min={todayStr}
              value={raceDate}
              onChange={(e) => setRaceDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </label>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Preferred Long Run Day
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { day: 5 as const, label: 'Saturday' },
                { day: 6 as const, label: 'Sunday' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.day}
                type="button"
                onClick={() => setLongRunDay(opt.day)}
                className={`h-9 rounded-xl border text-xs font-bold transition ${
                  longRunDay === opt.day
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Existing Planned Runs Before Race Day
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConflictMode('replace')}
              className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold text-left transition ${
                conflictMode === 'replace'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              Replace uncompleted future runs
            </button>
            <button
              type="button"
              onClick={() => setConflictMode('keep')}
              className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold text-left transition ${
                conflictMode === 'keep'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              Keep existing runs (skip overlap)
            </button>
          </div>
        </div>

        {previewResult ? (
          <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/35 p-3 space-y-1 text-[11px]">
            <div className="font-bold text-[var(--emerald)] flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Ready to schedule {previewResult.workoutsToUpsert.length} runs
            </div>
            <div className="text-[var(--text-secondary)]">
              Starts week of <strong>{formatShortCalendarDate(previewResult.startMonday)}</strong>{' '}
              &rarr; Race Day <strong>{formatShortCalendarDate(raceDate)}</strong>.
              {previewResult.trimmedWeeks > 0 && (
                <span>
                  {' '}
                  Trimmed {previewResult.trimmedWeeks} early base week
                  {previewResult.trimmedWeeks === 1 ? '' : 's'} so your taper still hits Race Day.
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-2.5 text-[11px] text-red-400">
            Choose a Race Date on or after today.
          </div>
        )}

        <button
          type="button"
          disabled={!previewResult}
          onClick={handleImportPlan}
          className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm transition disabled:opacity-45"
        >
          Import Race Plan
        </button>
      </div>
    );
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Race Plan Library & Partner Templates"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4 lg:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg lg:max-w-5xl max-h-[92vh] lg:h-[84vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] overflow-hidden shadow-2xl"
      >
        {/* Modal Header */}
        <div className="px-5 lg:px-7 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg lg:text-xl font-extrabold leading-tight">
              {selectedPlan ? (
                <>
                  <span className="lg:hidden">Configure Race Plan</span>
                  <span className="hidden lg:inline">Race Plan Library</span>
                </>
              ) : (
                <>
                  <span className="lg:hidden">Race Plans &amp; Templates</span>
                  <span className="hidden lg:inline">Race Plan Library</span>
                </>
              )}
            </h2>
            <p className="text-[11px] lg:text-xs text-[var(--text-secondary)] mt-0.5 truncate">
              {selectedPlan
                ? 'Anchor backwards from Race Day — paces stay linked to your live zones.'
                : 'Structured 5K–Marathon training blocks & open foundry-plan/v1 partner import.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Desktop Inline Section Navigation */}
            <div className="hidden lg:flex items-center gap-1 rounded-xl bg-[var(--bg-surface)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleSwitchTab('browse')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  tab === 'browse'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Built-In Plans ({BUILT_IN_RUN_PLANS.length})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab('partner')}
                className={`px-3 py-1.5 rounded-lg transition ${
                  tab === 'partner'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Partner JSON
              </button>
              {activePlan && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab('active')}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    tab === 'active'
                      ? 'bg-[var(--bg-card)] shadow-xs text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Active Block
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-input)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 lg:p-6 safe-bottom space-y-4">
          {/* Mobile-only Tab Switcher */}
          {!selectedPlan && (
            <div className="flex lg:hidden rounded-xl bg-[var(--bg-surface)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleSwitchTab('browse')}
                className={`flex-1 py-1.5 rounded-lg ${
                  tab === 'browse'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Built-In Plans
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab('partner')}
                className={`flex-1 py-1.5 rounded-lg ${
                  tab === 'partner'
                    ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Partner JSON
              </button>
              {activePlan && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab('active')}
                  className={`flex-1 py-1.5 rounded-lg ${
                    tab === 'active'
                      ? 'bg-[var(--bg-card)] shadow-xs text-[var(--accent)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Active Block
                </button>
              )}
            </div>
          )}

          {/* Mobile Single-Screen Configurator */}
          {selectedPlan && (
            <div className="lg:hidden">{renderPlanConfigurator('← Choose a different plan')}</div>
          )}

          {/* Main Tab Bodies (Always shown on lg:, hidden on mobile when selectedPlan is open) */}
          <div className={selectedPlan ? 'hidden lg:block lg:h-full' : 'lg:h-full'}>
            {tab === 'browse' ? (
              <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_350px] lg:gap-6 lg:h-full lg:items-start space-y-4 lg:space-y-0">
                {/* Left Column: Filters + Catalog Grid */}
                <div className="space-y-4 lg:flex lg:flex-col lg:h-full lg:min-h-0">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 p-3 space-y-2.5 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:space-y-0 shrink-0">
                    <div className="flex flex-wrap gap-1.5">
                      {DISTANCE_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setDistanceFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border transition ${
                            distanceFilter === f.id
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="lg:hidden">
                            {f.id === 'all' ? 'All' : f.id === 'half' ? 'Half' : f.label}
                          </span>
                          <span className="hidden lg:inline">{f.label}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Filter by experience level"
                        value={levelFilter}
                        onChange={(e) => setLevelFilter(e.target.value as LevelFilter)}
                        className="h-8 px-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {LEVEL_FILTERS.map((lf) => (
                          <option key={lf.id} value={lf.id}>
                            {lf.label}
                          </option>
                        ))}
                      </select>
                      <span className="hidden sm:inline text-[11px] font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
                        {filteredPlans.length} of {BUILT_IN_RUN_PLANS.length}
                      </span>
                    </div>
                  </div>

                  {filteredPlans.length === 0 ? (
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-8 text-center space-y-2">
                      <p className="text-sm font-bold">No plans match those filters</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Try clearing your distance or experience level filter to view all training blocks.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setDistanceFilter('all');
                          setLevelFilter('all');
                        }}
                        className="mt-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-bold"
                      >
                        Reset Filters
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 max-h-[56vh] lg:max-h-none lg:flex-1 overflow-y-auto pr-1">
                      {filteredPlans.map((plan) => {
                        const isSelected = selectedPlan?.id === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => handleSelectPlan(plan)}
                            className={`w-full text-left rounded-2xl p-4 flex flex-col justify-between gap-3 transition border ${
                              isSelected
                                ? 'border-2 border-[var(--accent)] ring-2 ring-[var(--accent)]/20 bg-[var(--accent-soft)]/20 shadow-sm'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/55 hover:border-[var(--accent)]/60 hover:bg-[var(--bg-card)]'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold uppercase">
                                    {RACE_DISTANCE_LABELS[plan.distance]}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                      plan.level === 'performance'
                                        ? 'bg-[var(--blue-soft)] text-[var(--blue)]'
                                        : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                                    }`}
                                  >
                                    {plan.level === 'performance'
                                      ? 'Performance'
                                      : 'Base / Finisher'}
                                  </span>
                                </div>
                                <span className="text-[10px] font-semibold text-[var(--text-muted)] shrink-0">
                                  {isSelected ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent)] text-white font-bold uppercase">
                                      Selected
                                    </span>
                                  ) : (
                                    plan.provider.badgeLabel ?? plan.provider.name
                                  )}
                                </span>
                              </div>

                              <div>
                                <h3 className="text-sm lg:text-base font-bold leading-snug">
                                  {plan.name}
                                </h3>
                                <p className="text-[11px] lg:text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                                  {plan.summary}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[var(--border-subtle)] text-[11px] tabular-nums">
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                  Duration
                                </div>
                                <div className="font-bold text-[var(--text-primary)]">
                                  {plan.weeksCount} wks
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                  Frequency
                                </div>
                                <div className="font-bold text-[var(--text-primary)]">
                                  {plan.daysPerWeek} days/wk
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                                  Peak Vol
                                </div>
                                <div className="font-bold text-[var(--text-primary)]">
                                  {formatPeakVolume(plan.peakWeeklyMiles)}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Desktop Right Column: Always-visible Plan Configurator */}
                <aside className="hidden lg:flex lg:flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-4 lg:max-h-full overflow-y-auto">
                  {selectedPlan ? (
                    renderPlanConfigurator()
                  ) : (
                    <div className="py-10 px-3 text-center space-y-3">
                      <div className="h-11 w-11 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
                        <Layers className="h-5 w-5" />
                      </div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        Configure &amp; Preview Schedule
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Choose any 5K, 10K, Half Marathon, or Marathon plan from the catalog on the
                        left to set your Target Race Date, pick your long-run day, and preview every
                        scheduled workout.
                      </p>
                      <div className="pt-2 text-[11px] text-[var(--text-muted)] border-t border-[var(--border-subtle)]">
                        Workouts scale automatically to your current Pace Zones.
                      </div>
                    </div>
                  )}
                </aside>
              </div>
            ) : tab === 'partner' ? (
              <div className="lg:grid lg:grid-cols-2 lg:gap-6 space-y-4 lg:space-y-0 text-xs">
                <div className="space-y-3">
                  <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-1.5">
                    <div className="font-bold text-sm flex items-center gap-1.5">
                      <FileJson className="h-4 w-4 text-[var(--accent)]" />
                      <span>Open Partner Format (foundry-plan/v1)</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      Coaches, running clubs, and partner plan authors can distribute portable{' '}
                      <code>.json</code> race blocks using <code>foundry-plan/v1</code>. Every pace
                      zone target binds automatically to your personal profile.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <label className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[var(--accent)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition">
                      <Upload className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Upload .json File</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleUploadJsonFile}
                        className="sr-only"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setPartnerJsonInput(SAMPLE_PARTNER_PLAN_JSON);
                        setPartnerError(null);
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[var(--accent)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Load Sample Partner Plan
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(SAMPLE_PARTNER_PLAN_JSON);
                        setCopiedSample(true);
                        window.setTimeout(() => setCopiedSample(false), 2000);
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] hover:border-[var(--accent)] border border-[var(--border-subtle)] text-xs font-semibold flex items-center gap-1.5 transition"
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      {copiedSample ? 'Copied!' : 'Copy Schema'}
                    </button>
                  </div>

                  <textarea
                    rows={10}
                    value={partnerJsonInput}
                    onChange={(e) => {
                      setPartnerJsonInput(e.target.value);
                      setPartnerError(null);
                    }}
                    placeholder='Paste foundry-plan/v1 JSON here (or click "Load Sample Partner Plan")...'
                    className="w-full p-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] font-mono text-[11px] focus:outline-none focus:border-[var(--accent)]"
                  />

                  {partnerError && (
                    <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-2.5 text-[11px] text-red-400">
                      {partnerError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!partnerJsonInput.trim()}
                    onClick={handleValidatePartnerJson}
                    className="w-full h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold transition disabled:opacity-45"
                  >
                    Preview &amp; Set Race Date
                  </button>
                </div>

                {/* Desktop Right Column for Partner Plan Configurator */}
                <aside className="hidden lg:flex lg:flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 p-4">
                  {selectedPlan ? (
                    renderPlanConfigurator('← Edit Partner JSON')
                  ) : (
                    <div className="py-12 px-4 text-center space-y-2.5">
                      <FileJson className="h-8 w-8 text-[var(--accent)] mx-auto" />
                      <div className="text-sm font-bold">Partner Plan Preview</div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        Upload or paste a <code>foundry-plan/v1</code> JSON block on the left, then
                        click <strong>Preview &amp; Set Race Date</strong> to inspect and import it.
                      </p>
                    </div>
                  )}
                </aside>
              </div>
            ) : (
              activePlan &&
              activeProgress && (
                <div className="lg:grid lg:grid-cols-2 lg:gap-6 space-y-3 lg:space-y-0 text-xs">
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5 h-fit">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Flag className="h-4 w-4 text-[var(--accent)]" />
                          <span className="font-bold text-sm lg:text-base">
                            {activePlan.raceName}
                          </span>
                        </div>
                        <div className="text-[11px] lg:text-xs text-[var(--text-secondary)] mt-1">
                          {activePlan.planName} ·{' '}
                          <strong>
                            Week {activeProgress.currentWeek} of {activeProgress.totalWeeks}
                          </strong>{' '}
                          · {activeProgress.phase} Phase
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[10px] font-bold shrink-0">
                        {activeProgress.daysUntilRace === 0
                          ? 'Race Day!'
                          : activeProgress.daysUntilRace > 0
                          ? `${activeProgress.daysUntilRace}d out`
                          : 'Complete'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
                      <Award className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                      <span>
                        Provider: <strong>{activePlan.provider.name}</strong>
                        {activePlan.provider.websiteUrl && (
                          <>
                            {' '}
                            ·{' '}
                            <a
                              href={activePlan.provider.websiteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="underline text-[var(--accent)]"
                            >
                              Website
                            </a>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>Shift Race Date</span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="date"
                          value={shiftDateDraft}
                          onChange={(e) => setShiftDateDraft(e.target.value)}
                          className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-xs"
                        />
                        <button
                          type="button"
                          disabled={!shiftDateDraft || shiftDateDraft === activePlan.raceDate}
                          onClick={() => {
                            const shifted = shiftActiveRunPlanDates(
                              plannedWorkouts,
                              activePlan,
                              shiftDateDraft
                            );
                            onApplyBatch(
                              shifted.workoutsToUpsert,
                              [],
                              shifted.nextActivePlan,
                              `Shifted ${shifted.workoutsToUpsert.length} upcoming runs by ${
                                shifted.deltaDays >= 0 ? '+' : ''
                              }${shifted.deltaDays} days.`
                            );
                            onClose();
                          }}
                          className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white font-bold disabled:opacity-45"
                        >
                          Shift Schedule
                        </button>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Moves all uncompleted workouts from this block proportionally while
                        keeping completed logs unchanged.
                      </p>
                    </div>

                    <div className="pt-2 border-t border-[var(--border-subtle)]">
                      {!confirmRemoveBlock ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveBlock(true)}
                          className="text-[11px] font-semibold text-red-500 hover:underline flex items-center gap-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove Remaining Plan Workouts ({removableCount})
                        </button>
                      ) : (
                        <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 space-y-2">
                          <div className="font-bold text-red-400">
                            Remove {removableCount} uncompleted workouts from this block?
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)]">
                            Completed runs &amp; Strava logs are always kept.
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveBlock(false)}
                              className="flex-1 h-8 rounded-lg bg-[var(--bg-surface)] font-semibold"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const ids = getRemovablePlanWorkoutIds(
                                  plannedWorkouts,
                                  activePlan.blockId
                                );
                                onApplyBatch(
                                  [],
                                  ids,
                                  null,
                                  `Removed ${ids.length} uncompleted workouts from "${activePlan.planName}".`
                                );
                                onClose();
                              }}
                              className="flex-1 h-8 rounded-lg bg-red-600 text-white font-bold"
                            >
                              Remove Plan
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
