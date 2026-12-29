import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Dumbbell,
  Footprints,
  Sparkles,
} from 'lucide-react';
import { COPYRIGHT_NOTICE } from '../data/legal';
import { formatGymProfileLabel, SPLITS } from '../data/splits';
import { signInWithGoogle } from '../lib/googleAuth';
import {
  getCanonicalAppOrigin,
  isExternalWebBillingAllowed,
  isNativePlatform,
} from '../lib/nativePlatform';
import { LegalDocModal, type LegalDocKind } from './LegalDocModal';
import { getSupabaseClient } from '../lib/supabase';
import { isSupabaseConfigured } from '../lib/supabaseConfig';
import type {
  GymProfileId,
  SplitId,
  StartingWeightBaselines,
  Units,
} from '../types/workout';
import { GoogleSignInButton } from './GoogleSignInButton';
import { getGymProfileIcon } from './GymProfileIcon';
import { StartingWeightEstimatorForm } from './StartingWeightEstimatorForm';

export type OnboardingCompletionMode = 'trial' | 'account';

interface Props {
  initialUnits: Units;
  onComplete: (
    gymProfile: Exclude<GymProfileId, 'custom'>,
    splitId: SplitId,
    startingWeights: StartingWeightBaselines | null,
    units: Units,
    runnerEnabled: boolean,
    mode: OnboardingCompletionMode
  ) => void;
  onSignedIn: () => void;
  onExploreDemo?: () => void;
}

type Step = 'welcome' | 'questions' | 'estimator' | 'account' | 'signin';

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
  onSignedIn,
  onExploreDemo,
}: Props) {
  const [step, setStep] = useState<Step>('welcome');
  const [gym, setGym] = useState<Exclude<GymProfileId, 'custom'>>('commercial');
  const [split, setSplit] = useState<SplitId>('ppl');
  const [runnerEnabled, setRunnerEnabled] = useState(false);
  const [chosenBaselines, setChosenBaselines] = useState<StartingWeightBaselines | null>(null);
  const [chosenUnits, setChosenUnits] = useState<Units>(initialUnits);

  // Account creation & sign-in form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetMode, setResetMode] = useState(false);
  const [emailConfirmPending, setEmailConfirmPending] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  const splitChoices: SplitId[] = runnerEnabled
    ? ['runner', ...BASE_SPLIT_CHOICES]
    : BASE_SPLIT_CHOICES;

  const isBodyweight = gym === 'bodyweight';

  const progressLabel =
    step === 'welcome'
      ? 'Welcome'
      : step === 'signin'
      ? 'Sign In'
      : step === 'questions'
      ? isBodyweight
        ? 'Step 1 of 2'
        : 'Step 1 of 3'
      : step === 'estimator'
      ? 'Step 2 of 3'
      : isBodyweight
      ? 'Step 2 of 2'
      : 'Step 3 of 3';

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) return;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      if (data.session) {
        onComplete(gym, split, chosenBaselines, chosenUnits, runnerEnabled, 'account');
      } else {
        setEmailConfirmPending(true);
        setAuthNotice(
          'Account created! Check your email for the confirmation link — your 7-day trial window is unlocked while you confirm.'
        );
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create account');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) return;
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      if (resetMode) {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${getCanonicalAppOrigin()}/`,
        });
        if (error) throw error;
        setAuthNotice('Password reset link sent — check your inbox.');
        setResetMode(false);
      } else {
        const { error } = await sb.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        onSignedIn();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAuth = async (withOnboardingChoices: boolean) => {
    setGoogleBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithGoogle(
        withOnboardingChoices
          ? {
              gymProfile: gym,
              splitId: split,
              startingWeights: chosenBaselines,
              units: chosenUnits,
              runnerEnabled,
            }
          : undefined
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed');
      setGoogleBusy(false);
    }
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Foundry"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          <span>Foundry</span>
          <span>{progressLabel}</span>
        </div>

        {step === 'welcome' && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-[var(--accent)] flex items-center justify-center text-white shadow-md shrink-0">
                <Dumbbell className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-extrabold leading-tight">Welcome to Foundry</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Adaptive progressive overload &amp; optional hybrid running — offline-ready.
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3 flex items-start gap-2.5">
                <Dumbbell className="h-4 w-4 text-[var(--accent)] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold">Smart Strength &amp; Equipment Matching</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Double-progression coaching tailored to Commercial, School, Home, or Body Weight gyms.
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3 flex items-start gap-2.5">
                <Activity className="h-4 w-4 text-[var(--emerald)] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold">Optional Hybrid Running Integration</div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Pair training pace zones, Plan calendar &amp; Strava readiness with automatic leg fatigue tapering.
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3 flex items-start gap-2.5">
                <Cloud className="h-4 w-4 text-[var(--blue)] mt-0.5 shrink-0" />
                <div>
                  <div className="font-bold">
                    {isExternalWebBillingAllowed()
                      ? 'Start Free Right Now or Test for 7 Days'
                      : 'Offline-First with Optional Cloud Sync'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isExternalWebBillingAllowed()
                      ? 'Answer 3 quick setup questions, then create a free account or try Foundry risk-free for 7 days.'
                      : 'Answer 3 quick setup questions, then start training locally right away or create a free account to sync across devices.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => setStep('questions')}
                className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm active:scale-[0.99] transition"
              >
                Get Started →
              </button>
              {isSupabaseConfigured && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setAuthNotice(null);
                    setResetMode(false);
                    setStep('signin');
                  }}
                  className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-primary)]"
                >
                  Already have an account? Sign In
                </button>
              )}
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
            </div>

            <div className="flex items-center justify-center gap-3 text-[11px] text-[var(--text-muted)] pt-1">
              {isNativePlatform() ? (
                <>
                  <button type="button" onClick={() => setLegalDoc('privacy')} className="hover:underline">
                    Privacy Policy
                  </button>
                  <span>·</span>
                  <button type="button" onClick={() => setLegalDoc('terms')} className="hover:underline">
                    Terms of Service
                  </button>
                  <span>·</span>
                  <button type="button" onClick={() => setLegalDoc('support')} className="hover:underline">
                    Support
                  </button>
                </>
              ) : (
                <>
                  <a href="./privacy.html" target="_blank" rel="noreferrer" className="hover:underline">
                    Privacy Policy
                  </a>
                  <span>·</span>
                  <a href="./terms.html" target="_blank" rel="noreferrer" className="hover:underline">
                    Terms of Service
                  </a>
                  <span>·</span>
                  <a href="./support.html" target="_blank" rel="noreferrer" className="hover:underline">
                    Support
                  </a>
                </>
              )}
            </div>
            <p className="text-[10px] text-center text-[var(--text-muted)]">
              {COPYRIGHT_NOTICE}
            </p>
          </div>
        )}

        {step === 'questions' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep('welcome')}
                className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
              <span className="text-[11px] text-[var(--text-muted)]">
                Editable anytime in Settings
              </span>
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
                2. Would you like to incorporate running?
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRunnerEnabled(true);
                    if (split === 'ppl') setSplit('runner');
                  }}
                  className={`text-left rounded-xl p-2.5 border transition ${
                    runnerEnabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Footprints
                      className={`h-3.5 w-3.5 shrink-0 ${
                        runnerEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    Yes, add running
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] mt-1 leading-snug">
                    Plan calendar, Pace Zones &amp; Strava leg recovery
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunnerEnabled(false);
                    if (split === 'runner') setSplit('ppl');
                  }}
                  className={`text-left rounded-xl p-2.5 border transition ${
                    !runnerEnabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Dumbbell
                      className={`h-3.5 w-3.5 shrink-0 ${
                        !runnerEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    Lifting only
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)] mt-1 leading-snug">
                    Keep Foundry focused strictly on strength &amp; mobility
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                3. Choose your split
              </div>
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

            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  if (isBodyweight) {
                    setChosenBaselines(null);
                    setStep('account');
                  } else {
                    setStep('estimator');
                  }
                }}
                className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
              >
                Continue →
              </button>
            </div>
          </>
        )}

        {step === 'estimator' && (
          <StartingWeightEstimatorForm
            initialUnits={chosenUnits}
            onBack={() => setStep('questions')}
            onApply={({ baselines, units }) => {
              setChosenBaselines(baselines);
              setChosenUnits(units);
              setStep('account');
            }}
            onSkip={(units) => {
              setChosenBaselines(null);
              setChosenUnits(units);
              setStep('account');
            }}
          />
        )}

        {step === 'account' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setStep(isBodyweight ? 'questions' : 'estimator')}
              className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>

            <div>
              <h2 className="text-lg font-extrabold leading-tight">
                {isSupabaseConfigured ? 'Save & Sync Your Setup' : 'Your Plan Is Ready'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isSupabaseConfigured
                  ? 'Create a free account now, or test everything free for 7 days before signing up.'
                  : 'Running in local offline mode — start your first workout right away.'}
              </p>
            </div>

            <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-3 py-2 text-[11px] font-semibold text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[var(--text-primary)]">{formatGymProfileLabel(gym)}</span>
              <span>·</span>
              <span>{SPLITS[split].shortName}</span>
              <span>·</span>
              <span className={runnerEnabled ? 'text-[var(--emerald)]' : ''}>
                {runnerEnabled ? 'Running Enabled' : 'Strength & Mobility Only'}
              </span>
            </div>

            {isSupabaseConfigured ? (
              <>
                {emailConfirmPending ? (
                  <div className="rounded-xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] p-3.5 space-y-2.5 text-xs">
                    <div className="font-bold text-[var(--emerald)] flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Check Your Inbox
                    </div>
                    <p className="text-[var(--text-primary)] leading-relaxed">{authNotice}</p>
                    <button
                      type="button"
                      onClick={() =>
                        onComplete(
                          gym,
                          split,
                          chosenBaselines,
                          chosenUnits,
                          runnerEnabled,
                          'account'
                        )
                      }
                      className="w-full h-11 rounded-xl bg-[var(--accent)] text-white font-bold text-sm"
                    >
                      Continue to Foundry →
                    </button>
                  </div>
                ) : (
                  <>
                    <GoogleSignInButton
                      label="Continue with Google"
                      disabled={authBusy || googleBusy}
                      busy={googleBusy}
                      onClick={() => handleGoogleAuth(true)}
                    />

                    <div className="relative flex items-center justify-center py-0.5">
                      <div className="border-t border-[var(--border-subtle)] w-full" />
                      <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider bg-[var(--bg-card)] text-[var(--text-muted)]">
                        or continue with email
                      </span>
                    </div>

                    <form onSubmit={handleCreateAccount} className="space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Create Free Account
                      </div>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create password (6+ chars)"
                        className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
                      />
                      {authError && <p className="text-xs text-red-400">{authError}</p>}
                      <button
                        type="submit"
                        disabled={authBusy || googleBusy}
                        className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm disabled:opacity-60"
                      >
                        {authBusy ? 'Creating Account...' : 'Create Free Account & Start'}
                      </button>
                    </form>

                    <div className="relative flex items-center justify-center py-1">
                      <div className="border-t border-[var(--border-subtle)] w-full" />
                      <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider bg-[var(--bg-card)] text-[var(--text-muted)]">
                        or
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onComplete(
                            gym,
                            split,
                            chosenBaselines,
                            chosenUnits,
                            runnerEnabled,
                            'trial'
                          )
                        }
                        className="w-full h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] text-sm font-bold text-[var(--text-primary)] transition"
                      >
                        {isExternalWebBillingAllowed()
                          ? 'Test Free for 7 Days'
                          : 'Continue Offline (No Account Needed)'}
                      </button>
                      <p className="text-[11px] text-center text-[var(--text-muted)]">
                        {isExternalWebBillingAllowed()
                          ? 'Try Foundry completely offline for 7 days. Sign up anytime to keep your workouts & unlock unlimited access.'
                          : 'Train completely offline on this device. Sign in anytime under Settings to back up and sync across devices.'}
                      </p>
                    </div>
                  </>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onComplete(
                    gym,
                    split,
                    chosenBaselines,
                    chosenUnits,
                    runnerEnabled,
                    'trial'
                  )
                }
                className="w-full h-12 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm"
              >
                Finish Setup &amp; Start Training →
              </button>
            )}
          </div>
        )}

        {step === 'signin' && (
          <form onSubmit={handleSignInSubmit} className="space-y-3">
            <button
              type="button"
              onClick={() => setStep('welcome')}
              className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Welcome
            </button>

            <div>
              <h2 className="text-lg font-extrabold leading-tight">
                {resetMode ? 'Reset Password' : 'Sign In to Foundry'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {resetMode
                  ? 'Enter your email to receive a password reset link.'
                  : 'Sync your cloud workout history, settings, and hybrid schedule.'}
              </p>
            </div>

            {!resetMode && (
              <>
                <GoogleSignInButton
                  label="Sign in with Google"
                  disabled={authBusy || googleBusy}
                  busy={googleBusy}
                  onClick={() => handleGoogleAuth(false)}
                />
                <div className="relative flex items-center justify-center py-0.5">
                  <div className="border-t border-[var(--border-subtle)] w-full" />
                  <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider bg-[var(--bg-card)] text-[var(--text-muted)]">
                    or with email
                  </span>
                </div>
              </>
            )}

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
            />
            {!resetMode && (
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
              />
            )}

            {authError && <p className="text-xs text-red-400">{authError}</p>}
            {authNotice && <p className="text-xs text-[var(--emerald)]">{authNotice}</p>}

            <button
              type="submit"
              disabled={authBusy || googleBusy}
              className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm disabled:opacity-60"
            >
              {authBusy
                ? 'Working...'
                : resetMode
                ? 'Send Reset Link'
                : 'Sign In & Sync'}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setResetMode((prev) => !prev);
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="text-[11px] text-[var(--text-secondary)] underline"
              >
                {resetMode ? 'Back to Sign In' : 'Forgot password?'}
              </button>
            </div>
          </form>
        )}
      </div>
      {legalDoc && <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
