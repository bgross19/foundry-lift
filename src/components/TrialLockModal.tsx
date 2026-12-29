import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, Download, Lock, Sparkles, X } from 'lucide-react';
import { COPYRIGHT_NOTICE } from '../data/legal';
import { signInWithGoogle } from '../lib/googleAuth';
import { getCanonicalAppOrigin, isNativePlatform } from '../lib/nativePlatform';
import { getSupabaseClient } from '../lib/supabase';
import { useBackHandler } from '../lib/useBackHandler';
import { GoogleSignInButton } from './GoogleSignInButton';
import { LegalDocModal, type LegalDocKind } from './LegalDocModal';

interface Props {
  locked: boolean;
  workoutsCount: number;
  plannedCount: number;
  onExportBackup: () => void;
  onAuthenticated: () => void;
  onClose?: () => void;
}

export function TrialLockModal({
  locked,
  workoutsCount,
  plannedCount,
  onExportBackup,
  onAuthenticated,
  onClose,
}: Props) {
  useBackHandler(onClose, !locked && Boolean(onClose));
  const [authMode, setAuthMode] = useState<'signup' | 'signin' | 'reset'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  useEffect(() => {
    if (locked || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [locked, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) {
      setErrorMsg('Cloud authentication is unavailable right now.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (authMode === 'reset') {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${getCanonicalAppOrigin()}/`,
        });
        if (error) throw error;
        setNoticeMsg('Password reset email sent! Check your inbox.');
        setAuthMode('signin');
      } else if (authMode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.session) {
          onAuthenticated();
        } else {
          setNoticeMsg(
            'Account created! Click the confirmation link in your email, then tap Sign In below to unlock and sync your workouts.'
          );
          setAuthMode('signin');
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        onAuthenticated();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed');
      setGoogleBusy(false);
    }
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label={locked ? 'Your 7-Day Trial Has Ended' : 'Create Your Free Foundry Account'}
      onClick={!locked ? onClose : undefined}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                locked
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--accent-soft)] text-[var(--accent)]'
              }`}
            >
              {locked ? <Lock className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold leading-tight">
                {locked ? 'Your 7-Day Trial Has Ended' : 'Create Your Free Foundry Account'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {locked
                  ? 'Sign up free or sign in to continue training and unlock cloud backup.'
                  : 'Save your workouts across devices before your 7-day trial wraps up.'}
              </p>
            </div>
          </div>
          {!locked && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/35 px-3 py-2.5 text-xs flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 text-[var(--emerald)] mt-0.5 shrink-0" />
          <div className="text-[var(--text-primary)]">
            <span className="font-bold">All local progress is safe:</span>{' '}
            {workoutsCount} workout{workoutsCount === 1 ? '' : 's'}
            {plannedCount > 0 ? ` and ${plannedCount} planned session${plannedCount === 1 ? '' : 's'}` : ''}{' '}
            on this device will sync automatically as soon as you sign in.
          </div>
        </div>

        <div className="flex rounded-xl bg-[var(--bg-surface)] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setErrorMsg(null);
            }}
            className={`flex-1 py-1.5 rounded-lg ${
              authMode === 'signup'
                ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setErrorMsg(null);
            }}
            className={`flex-1 py-1.5 rounded-lg ${
              authMode === 'signin' || authMode === 'reset'
                ? 'bg-[var(--bg-card)] shadow-xs text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Sign In
          </button>
        </div>

        {authMode !== 'reset' && (
          <>
            <GoogleSignInButton
              label={authMode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}
              disabled={busy || googleBusy}
              busy={googleBusy}
              onClick={handleGoogleSignIn}
            />
            <div className="relative flex items-center justify-center py-0.5">
              <div className="border-t border-[var(--border-subtle)] w-full" />
              <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider bg-[var(--bg-card)] text-[var(--text-muted)]">
                or with email
              </span>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
          />
          {authMode !== 'reset' && (
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (6+ chars)"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-sm"
            />
          )}

          {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
          {noticeMsg && <p className="text-xs text-[var(--emerald)]">{noticeMsg}</p>}

          <button
            type="submit"
            disabled={busy || googleBusy}
            className="w-full h-11 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-bold text-sm flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Cloud className="h-4 w-4" />
            {busy
              ? 'Working...'
              : authMode === 'reset'
              ? 'Send Reset Email'
              : authMode === 'signup'
              ? 'Create Free Account & Unlock'
              : 'Sign In & Unlock'}
          </button>

          {authMode !== 'signup' && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'reset' ? 'signin' : 'reset');
                  setErrorMsg(null);
                  setNoticeMsg(null);
                }}
                className="text-[11px] text-[var(--text-secondary)] underline"
              >
                {authMode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
              </button>
            </div>
          )}
        </form>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onExportBackup}
            className="h-9 px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON Backup
          </button>
          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            {isNativePlatform() ? (
              <>
                <button type="button" onClick={() => setLegalDoc('privacy')} className="hover:underline">
                  Privacy
                </button>
                <span>·</span>
                <button type="button" onClick={() => setLegalDoc('terms')} className="hover:underline">
                  Terms
                </button>
              </>
            ) : (
              <>
                <a href="./privacy.html" target="_blank" rel="noreferrer" className="hover:underline">
                  Privacy
                </a>
                <span>·</span>
                <a href="./terms.html" target="_blank" rel="noreferrer" className="hover:underline">
                  Terms
                </a>
              </>
            )}
          </div>
        </div>
        <p className="text-[10px] text-center text-[var(--text-muted)]">
          {COPYRIGHT_NOTICE}
        </p>
      </div>
      {legalDoc && <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
