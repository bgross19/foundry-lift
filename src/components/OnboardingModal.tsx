import { useState } from 'react';
import { Dumbbell, Footprints, Sparkles } from 'lucide-react';
import { SPLITS } from '../data/splits';
import type {
  GymProfileId,
  SplitId,
  StartingWeightBaselines,
  Units,
} from '../types/workout';
import { getGymProfileIcon } from './GymProfileIcon';
import { StartingWeightEstimatorForm } from './StartingWeightEstimatorForm';

interface Props {
  initialUnits: Units;
  onComplete: (
    gymProfile: Exclude<GymProfileId, 'custom'>,
    splitId: SplitId,
    startingWeights: StartingWeightBaselines | null,
    units: Units,
    runnerEnabled: boolean
  ) => void;
  onGoToSignIn: () => void;
  onExploreDemo?: () => void;
}

const GYM_CHOICES: Array<{
  id: Exclude<GymProfileId, 'custom'>;
  label: string;
  desc: string;
  icon: ReturnType<typeof getGymProfileIcon>;
}> = [
  {
    id: 'commercial',
    label: 'Commercial Gym',
    desc: 'Full barbells, racks, dumbbells, cables & machines',
    icon: getGymProfileIcon('commercial'),
  },
  {
    id: 'school',
    label: 'Barbell / School Gym',
    desc: 'Squat racks, barbells, trap bar, dumbbells & pull-up bars (no machines)',
    icon: getGymProfileIcon('school'),
  },
  {
    id: 'home',
    label: 'Home Gym',
    desc: 'Dumbbells, adjustable bench, kettlebells, bands & pull-up bar',
    icon: getGymProfileIcon('home'),
  },
  {
    id: 'bodyweight',
    label: 'Body Weight Workout',
    desc: 'Travel / zero equipment: squats, push-ups, hinges, isometric pulls & core',
    icon: getGymProfileIcon('bodyweight'),
  },
];

const BASE_SPLIT_CHOICES: SplitId[] = ['ppl', 'torso_limbs', 'upper_lower', 'full_body'];

export function OnboardingModal({
  initialUnits,
  onComplete,
  onGoToSignIn,
  onExploreDemo,
}: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [gym, setGym] = useState<Exclude<GymProfileId, 'custom'>>('commercial');
  const [split, setSplit] = useState<SplitId>('ppl');
  const [runnerEnabled, setRunnerEnabled] = useState(false);

  const splitChoices: SplitId[] = runnerEnabled
    ? ['runner', ...BASE_SPLIT_CHOICES]
    : BASE_SPLIT_CHOICES;

  const isBodyweight = gym === 'bodyweight';

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Foundry setup"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          <span>Foundry Setup</span>
          <span>{isBodyweight ? 'Step 1 of 1' : `Step ${step} of 2`}</span>
        </div>

        {step === 1 ? (
          <>
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[var(--accent)] flex items-center justify-center text-white">
                <Dumbbell className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold leading-tight">Welcome to Foundry</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Pick your gym setup and split (editable anytime in Settings)
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                1. Where do you lift?
              </div>
              {GYM_CHOICES.map((choice) => {
                const Icon = choice.icon;
                const active = gym === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => setGym(choice.id)}
                    className={`w-full text-left rounded-xl p-3 border transition flex items-start gap-3 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 mt-0.5 shrink-0 ${
                        active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <div>
                      <div className="text-sm font-semibold">{choice.label}</div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {choice.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                2. Choose your split
              </div>
              <label className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 px-3 py-2 text-xs cursor-pointer">
                <span className="flex items-center gap-2 min-w-0">
                  <Footprints className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                  <span className="truncate font-medium">I also run / train for races</span>
                </span>
                <input
                  type="checkbox"
                  checked={runnerEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setRunnerEnabled(next);
                    if (next && split === 'ppl') {
                      setSplit('runner');
                    } else if (!next && split === 'runner') {
                      setSplit('ppl');
                    }
                  }}
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {splitChoices.map((id) => {
                  const s = SPLITS[id];
                  const active = split === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSplit(id)}
                      className={`w-full text-left rounded-xl px-3 py-2 border transition ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                      }`}
                    >
                      <div className="text-xs font-bold">{s.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {s.tagline}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (isBodyweight) {
                    onComplete(gym, split, null, initialUnits, runnerEnabled);
                  } else {
                    setStep(2);
                  }
                }}
                className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
              >
                {isBodyweight ? 'Finish Setup →' : 'Continue →'}
              </button>
              {onExploreDemo && (
                <button
                  type="button"
                  onClick={onExploreDemo}
                  className="w-full h-10 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Explore Interactive Demo
                </button>
              )}
              <button
                type="button"
                onClick={onGoToSignIn}
                className="w-full py-1.5 text-xs text-[var(--text-secondary)] underline"
              >
                Already have an account? Sign in & sync
              </button>
            </div>
          </>
        ) : (
          <StartingWeightEstimatorForm
            initialUnits={initialUnits}
            onBack={() => setStep(1)}
            onApply={({ baselines, units }) =>
              onComplete(gym, split, baselines, units, runnerEnabled)
            }
            onSkip={(chosenUnits) =>
              onComplete(gym, split, null, chosenUnits, runnerEnabled)
            }
          />
        )}
      </div>
    </div>
  );
}
