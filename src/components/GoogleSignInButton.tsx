interface Props {
  label?: string;
  disabled?: boolean;
  busy?: boolean;
  onClick: () => void;
}

export function GoogleSignInButton({
  label = 'Continue with Google',
  disabled = false,
  busy = false,
  onClick,
}: Props) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      className="w-full h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold text-sm flex items-center justify-center gap-2.5 shadow-xs transition disabled:opacity-60"
    >
      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.23 1.16-3.25 0-6.01-2.19-6.99-5.14H1.01v3.14C3.03 21.18 7.21 24 12 24z"
        />
        <path
          fill="#FBBC05"
          d="M5.01 14.01A7.2 7.2 0 0 1 4.63 12c0-.7.13-1.38.38-2.01V6.85H1.01A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.01 5.15l4-3.14z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.82 1.01 6.85l4 3.14C5.99 6.94 8.75 4.75 12 4.75z"
        />
      </svg>
      <span>{busy ? 'Redirecting to Google...' : label}</span>
    </button>
  );
}
