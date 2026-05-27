import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Modal, Field, Button, inputClass } from './admin/Modal';

interface Factor {
  id: string;
  friendly_name: string | null;
  factor_type: 'totp' | 'webauthn' | string;
  status: 'verified' | 'unverified' | string;
}

/*
  TOTP MFA section on /account. Uses Supabase's built-in MFA support:

    supabase.auth.mfa.listFactors()  → enumerates factors
    supabase.auth.mfa.enroll()       → starts enrolment, returns QR
    supabase.auth.mfa.challenge()    → starts a verification challenge
    supabase.auth.mfa.verify()       → completes enrolment with the 6-digit code

  Verified factors are required for admin actions (enforced in AuthGate).
*/
export function MfaSection({ role }: { role: string }) {
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollment, setEnrollment] = useState<{
    factorId: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase.auth.mfa.listFactors();
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    const all = (data?.all ?? []) as Factor[];
    setFactors(all);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const verifiedTotp = factors.find(
    (f) => f.factor_type === 'totp' && f.status === 'verified',
  );

  async function startEnrol() {
    setError(null);
    setBusy(true);
    const { data, error: err } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `MOCTI Tracker · ${new Date().toISOString().slice(0, 10)}`,
    });
    setBusy(false);
    if (err || !data) {
      setError(err?.message ?? 'Could not start enrolment.');
      return;
    }
    setEnrollment({
      factorId: data.id,
      qr: data.totp.qr_code,
      secret: data.totp.secret,
    });
    setEnrolling(true);
    setCode('');
  }

  async function confirmEnrol() {
    if (!enrollment) return;
    setBusy(true);
    setError(null);
    const { data: chal, error: chalErr } = await supabase.auth.mfa.challenge({
      factorId: enrollment.factorId,
    });
    if (chalErr || !chal) {
      setBusy(false);
      setError(chalErr?.message ?? 'Could not start challenge.');
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: enrollment.factorId,
      challengeId: chal.id,
      code: code.trim(),
    });
    setBusy(false);
    if (verErr) {
      setError(verErr.message);
      return;
    }
    setEnrolling(false);
    setEnrollment(null);
    setCode('');
    await refresh();
  }

  async function cancelEnrol() {
    if (enrollment) {
      await supabase.auth.mfa.unenroll({ factorId: enrollment.factorId });
    }
    setEnrolling(false);
    setEnrollment(null);
    setCode('');
    setError(null);
  }

  async function removeFactor(factorId: string) {
    if (!window.confirm('Remove two-factor authentication? You will be able to sign in with just a magic link again.')) {
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    await refresh();
  }

  const requiredHint =
    role === 'admin' || role === 'super_admin'
      ? 'Required for the admin role. Without it you can sign in, but admin pages stay locked.'
      : 'Recommended. Closes the door on a stolen magic link.';

  // Surface the force-mfa banner when AuthGate bounced an admin here
  // because they're missing a verified TOTP factor.
  const forceMfa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('force-mfa') === '1' &&
    !verifiedTotp;

  return (
    <div className={`card p-5 ${forceMfa ? 'border-text' : ''}`} id="mfa-section">
      {forceMfa && (
        <div className="mb-4 rounded-md border border-border bg-surface-2 px-3 py-2.5 text-[12.5px] leading-relaxed text-text">
          <span className="font-semibold">MFA is required for admins.</span>{' '}
          Set up a TOTP authenticator below; once it's verified you'll get
          back into the admin area on your next sign-in (or right now after
          the next code prompt).
        </div>
      )}

      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="kicker">Two-factor authentication</p>
        {verifiedTotp ? (
          <span className="rounded-full bg-surface-2 border border-border-soft px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-text">
            On
          </span>
        ) : (
          <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
            Off
          </span>
        )}
      </div>

      <p className="text-[12.5px] leading-relaxed text-text-2">
        {requiredHint} Use any TOTP authenticator (Google Authenticator, Authy,
        1Password, Bitwarden, etc.).
      </p>

      {loading ? (
        <p className="mt-3 font-mono text-[11.5px] text-muted">Loading…</p>
      ) : verifiedTotp ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-4 py-3">
          <div>
            <p className="text-[13.5px] font-bold text-text">
              {verifiedTotp.friendly_name ?? 'Authenticator app'}
            </p>
            <p className="font-mono text-[11px] text-text-2">
              TOTP · enrolled and verified
            </p>
          </div>
          <button
            type="button"
            onClick={() => removeFactor(verifiedTotp.id)}
            disabled={busy}
            className="kicker text-status-blocked transition-opacity disabled:opacity-50 hover:opacity-80"
          >
            Remove
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={startEnrol}
          disabled={busy}
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-text px-4 py-2 text-[13px] font-semibold text-surface shadow-sm transition-opacity disabled:opacity-50 hover:enabled:opacity-90"
        >
          Enable two-factor auth
        </button>
      )}

      {error && !enrolling && (
        <p className="mt-3 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <Modal
        open={enrolling}
        onClose={cancelEnrol}
        title="Enable two-factor authentication"
        subtitle="Scan the QR code with your authenticator app, then enter the 6-digit code it shows."
        size="md"
      >
        <div className="space-y-4">
          {enrollment && (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="rounded-md border border-border bg-white p-3">
                <img
                  src={enrollment.qr}
                  alt="TOTP enrolment QR code"
                  width={180}
                  height={180}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                  Secret (if you can't scan)
                </p>
                <code className="mt-1 block break-all rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-[12px] text-text">
                  {enrollment.secret}
                </code>
                <p className="mt-2 text-[11.5px] leading-relaxed text-text-2">
                  Add the entry as "MOCTI Tracker". Open the app, find the entry,
                  and enter the 6-digit code below within 30 seconds.
                </p>
              </div>
            </div>
          )}

          <Field label="6-digit code" required>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className={`${inputClass} font-mono tracking-[0.4em]`}
            />
          </Field>

          {error && (
            <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={cancelEnrol} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={confirmEnrol} disabled={busy || code.length !== 6}>
              {busy ? 'Verifying…' : 'Verify and turn on'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
