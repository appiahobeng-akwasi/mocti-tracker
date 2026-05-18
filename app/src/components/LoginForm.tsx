import { useEffect, useState, type FormEvent } from 'react';
import { signInWithMagicLink } from '../lib/auth';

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

  if (status === 'sent') {
    return (
      <div className="mx-auto max-w-md px-8 py-24 text-center">
        <p className="kicker mb-3">CHECK YOUR INBOX</p>
        <h1 className="text-3xl font-semibold mb-3 text-text">Magic link sent</h1>
        <p className="text-text-2 text-sm mb-8 leading-relaxed">
          Tap the link in the email we just sent to{' '}
          <strong className="font-mono text-text">{email}</strong>. It signs you in
          for the next session and expires in an hour.
        </p>
        <button
          type="button"
          onClick={() => {
            setStatus('idle');
            setEmail('');
          }}
          className="kicker text-accent hover:underline"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-8 py-24">
      <p className="kicker mb-3">MOCTI / SIGN IN</p>
      <h1 className="text-3xl font-semibold mb-3 text-text">Digital Delivery Tracker</h1>
      <p className="text-text-2 text-sm mb-10 leading-relaxed">
        Sign in with a magic link. We will email you a one-time link that signs
        you in. No password to remember.
      </p>

      <form onSubmit={handleSubmit}>
        <label htmlFor="email" className="kicker block mb-2">Email</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoFocus
          placeholder="you@example.org"
          className="w-full rounded border border-border bg-surface px-4 py-3 text-text placeholder:text-dim focus:outline-none focus:border-accent transition-colors font-mono text-sm"
        />

        <button
          type="submit"
          disabled={status === 'sending' || !email}
          className="mt-6 w-full rounded bg-accent px-4 py-3 font-semibold text-bg hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
        >
          {status === 'sending' ? 'Sending' : 'Send magic link'}
        </button>

        {errorMessage && (
          <p className="mt-6 text-sm text-status-blocked border border-status-blocked/30 rounded px-3 py-2 bg-status-blocked/5">
            {errorMessage}
          </p>
        )}
      </form>
    </div>
  );
}
