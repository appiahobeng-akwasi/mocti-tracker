import { useEffect, useState, type FormEvent } from 'react';
import { signInWithMagicLink } from '../lib/auth';
import { MoctiMark } from './MoctiMark';

type Status = 'idle' | 'sending' | 'sent' | 'error';

export function LoginForm() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
    const { error } = await signInWithMagicLink(email);
    if (error) {
      setStatus('error');
      setErrorMessage(error.message);
    } else {
      setStatus('sent');
    }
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

                <button
                  type="submit"
                  disabled={status === 'sending' || !email}
                  className="mt-6 w-full rounded-md bg-accent px-4 py-3 font-semibold text-white shadow-sm shadow-accent/30 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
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
        It signs you in for the next session and expires in an hour.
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
