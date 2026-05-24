import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

/*
  Step-up authentication. After a magic-link sign-in (AAL1) the session has
  the lowest authenticator assurance level. Any user who has a verified TOTP
  factor is required to step up to AAL2 before they get full access — this
  page is the chokepoint where they enter the 6-digit code from their
  authenticator app.

  AuthGate redirects here when:
    - the user is signed in
    - they have at least one verified TOTP factor
    - currentAAL < aal2

  Once verify() returns ok, the session is upgraded to AAL2 and the user is
  bounced back to the path they came from (or /tracker by default).
*/
export function MfaChallengePage() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const { data: sess } = await supabase.auth.getSession();
      if (cancelled) return;
      if (!sess.session) {
        window.location.href = '/login';
        return;
      }
      setSignedIn(sess.session.user.email ?? '');

      const { data: factors, error: facErr } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (facErr) {
        setError(facErr.message);
        return;
      }
      const verified = (factors?.all ?? []).find(
        (f) => f.factor_type === 'totp' && f.status === 'verified',
      );
      if (!verified) {
        // No TOTP enrolled — nothing to challenge. Send them to /account.
        window.location.href = '/account';
        return;
      }
      setFactorId(verified.id);

      // Already at AAL2? Bounce straight to destination.
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === 'aal2') {
        window.location.href = nextDestination();
        return;
      }

      const { data: chal, error: chalErr } = await supabase.auth.mfa.challenge({
        factorId: verified.id,
      });
      if (cancelled) return;
      if (chalErr || !chal) {
        setError(chalErr?.message ?? 'Could not start challenge.');
        return;
      }
      setChallengeId(chal.id);
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!factorId || !challengeId) return;
    setBusy(true);
    setError(null);
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId,
      challengeId,
      code: code.trim(),
    });
    setBusy(false);
    if (verErr) {
      setError(verErr.message);
      // Get a fresh challenge for the next attempt.
      const { data: chal } = await supabase.auth.mfa.challenge({ factorId });
      if (chal) setChallengeId(chal.id);
      setCode('');
      return;
    }
    window.location.href = nextDestination();
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = '/login';
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sidebar px-6 py-12 text-sidebar-text">
      <div className="card w-full max-w-md p-8">
        <p className="kicker mb-2 text-accent">Two-factor authentication</p>
        <h1 className="text-[26px] font-extrabold tracking-[-0.01em] text-text">
          Enter your code
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-text-2">
          {signedIn ? (
            <>
              Signed in as <span className="font-mono text-text">{signedIn}</span>.
            </>
          ) : (
            'Signed in.'
          )}{' '}
          Open your authenticator app and enter the 6-digit MOCTI Tracker code.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            placeholder="123456"
            className="w-full rounded-md border border-border bg-surface px-4 py-3 text-center font-mono text-[22px] tracking-[0.4em] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />

          {error && (
            <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || code.length !== 6 || !challengeId}
            className="w-full rounded-md bg-text px-5 py-3 text-[14px] font-semibold text-surface shadow-sm transition-opacity disabled:cursor-not-allowed disabled:opacity-40 hover:enabled:opacity-90"
          >
            {busy ? 'Verifying…' : 'Verify'}
          </button>

          <button
            type="button"
            onClick={signOut}
            className="w-full text-center font-mono text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-text"
          >
            Cancel and sign out
          </button>
        </form>
      </div>
    </div>
  );
}

function nextDestination(): string {
  if (typeof window === 'undefined') return '/tracker';
  const next = new URLSearchParams(window.location.search).get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) return next;
  return '/tracker';
}
