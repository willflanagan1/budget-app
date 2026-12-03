import { Lock } from 'lucide-react';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  not_allowed: 'This Google account is not authorized to access this ledger.',
  unverified_email: 'Please sign in with a verified Google email address.',
  invalid_state: 'Your sign-in session expired. Please try again.',
  oauth_not_configured: 'Google OAuth credentials are not configured on the server.',
};

export function LoginScreen({ errorCode }: { errorCode?: string | null }) {
  const errorText = errorCode
    ? AUTH_ERROR_MESSAGES[errorCode] ?? `Sign-in did not complete (${errorCode}).`
    : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-4">
      <div className="w-full max-w-sm rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)] p-7 text-[var(--text-hero-primary)] shadow-sm">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-bar)]" />
          <span className="text-sm font-semibold tracking-tight">Ledger</span>
          <span className="ml-auto rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-hero-secondary)]">
            Private
          </span>
        </div>

        <h1 className="mt-5 text-lg font-semibold tracking-tight">Sign in to your budget</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-hero-secondary)]">
          Protected by single-owner Google authentication. Only your allowlisted account can access
          this workspace.
        </p>

        {errorText && (
          <div className="mt-4 rounded-md border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {errorText}
          </div>
        )}

        <a
          href="/api/auth/google/start"
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Lock className="h-3.5 w-3.5" />
          Continue with Google
        </a>
      </div>
    </div>
  );
}
