import { useEffect, useState, type FormEvent } from 'react';
import { signInWithMagicLink, signInWithGoogle } from '../lib/auth';
import { setRememberPreference, getRememberPreference } from '../lib/supabase';
import { MoctiMark } from './MoctiMark';

type Status = 'idle' | 'sending' | 'sent' | 'error';

export function LoginForm() {
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  // Hydrate the toggle from the persisted preference so a returning user
  // sees their previous choice.
  useEffect(() => {
    setRemember(getRememberPreference());
  }, []);

  // Surface ?error=... from the callback when sign-in fails.
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const err = params.get('error');
    if (err) {
      setStatus('error');
      setErrorMessage(decodeURIComponent(err));
    }
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus('sending');
    setErrorMessage(null);
    // Persist the device preference BEFORE the magic-link request — by the
    // time the user clicks the link, the storage adapter on the callback
    // page reads this to decide where to put the session.
    setRememberPreference(remember);
    const { error } = await signInWithMagicLink(email);
    if (error) {
      setStatus('error');
      setErrorMessage(error.message);
    } else {
      setStatus('sent');
    }
  }

  async function handleGoogle() {
    setGoogleBusy(true);
    setErrorMessage(null);
    // Same remember-me persistence — the storage adapter reads it on
    // the callback page regardless of which provider got us there.
    setRememberPreference(remember);
    const { error } = await signInWithGoogle();
    if (error) {
      setGoogleBusy(false);
      setStatus('error');
      setErrorMessage(error.message);
    }
    // On success Supabase redirects to Google — no need to clear busy
    // state; the page is about to unload.
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-6 py-16">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <MoctiMark variant="stacked" tone="light" />
        </div>

        <div className="card px-8 py-10">
          {status === 'sent' ? (
            <SentState email={email} onReset={() => { setStatus('idle'); setEmail(''); }} />
          ) : (
            <>
              <p className="kicker mb-2 text-center">Sign in</p>
              <h2 className="mb-8 text-center text-[20px] font-bold text-text">
                Welcome back
              </h2>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={googleBusy || status === 'sending'}
                className="mb-6 flex w-full items-center justify-center gap-2.5 rounded-md border border-border bg-surface px-4 py-3 text-[14px] font-semibold text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <GoogleLogo />
                {googleBusy ? 'Redirecting to Google…' : 'Continue with Google'}
              </button>

              <div className="mb-6 flex items-center gap-3 text-text-2">
                <span className="h-px flex-1 bg-border" />
                <span className="kicker">or magic link</span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handleSubmit}>
                <label htmlFor="email" className="kicker mb-2 block">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  placeholder="you@example.org"
                  className="w-full rounded-md border border-border bg-surface px-4 py-3 font-mono text-sm text-text placeholder:text-dim transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />

                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface px-3 py-3 transition-colors hover:border-accent/40">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-accent"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-text">
                      Keep me signed in on this device
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-text-2">
                      Leave unchecked on a shared or public computer. We'll sign
                      you out when you close the tab.
                    </span>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={status === 'sending' || !email}
                  className="mt-5 w-full rounded-md bg-accent px-4 py-3 font-semibold text-white shadow-sm shadow-accent/30 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {status === 'sending' ? 'Sending' : 'Send magic link'}
                </button>

                {errorMessage && (
                  <p className="mt-5 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
                    {errorMessage}
                  </p>
                )}
              </form>
            </>
          )}
        </div>

        <p className="mt-6 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-sidebar-text-2">
          MOCTI · Sierra Leone
        </p>
      </div>
    </div>
  );
}

function SentState({ email, onReset }: { email: string; onReset: () => void }) {
  return (
    <div className="text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 7 9-7" />
        </svg>
      </div>
      <p className="kicker mb-2">Check your inbox</p>
      <h2 className="mb-3 text-[20px] font-bold text-text">Magic link sent</h2>
      <p className="mb-6 text-[13.5px] leading-relaxed text-text-2">
        Tap the link we sent to <strong className="font-mono text-text">{email}</strong>.
        It signs you in once and expires in 10 minutes — request a new one
        if it lapses.
      </p>
      <button
        type="button"
        onClick={onReset}
        className="kicker text-accent transition-opacity hover:opacity-80"
      >
        Use a different email
      </button>
    </div>
  );
}

/*
  Google "G" mark — Google's brand guidelines require the 4-colour logo
  exactly when used as a sign-in affordance. SVG inlined to avoid an
  external asset round-trip on the login page.
*/
function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.616z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.96H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.04l3.007-2.333z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
      />
    </svg>
  );
}
