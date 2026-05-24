import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthGate';
import { MfaSection } from './MfaSection';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;
type EmailPrefs = Tables<'user_email_prefs'>;

/*
  Personal account settings. Three sections:
    - Profile (full_name).
    - Workstream assignments (drives per-user digest filter).
    - Email preferences (master switch + section toggles + tone).
*/
export function AccountPage() {
  return (
    <PageShell active="account">
      <div className="px-4 py-8 sm:px-8">
        <AccountForm />
      </div>
    </PageShell>
  );
}

const DEFAULT_PREFS: Pick<
  EmailPrefs,
  | 'enabled'
  | 'include_recognised_days'
  | 'include_principal_moments'
  | 'include_activities'
  | 'tone'
  | 'chat_dms_enabled'
  | 'chat_mentions_enabled'
> = {
  enabled: true,
  include_recognised_days: true,
  include_principal_moments: true,
  include_activities: true,
  tone: 'formal',
  chat_dms_enabled: true,
  chat_mentions_enabled: true,
};

const TONES: Array<{ value: string; label: string; description: string }> = [
  {
    value: 'formal',
    label: 'Formal',
    description: 'Ministry-style. Clear and respectful.',
  },
  { value: 'casual', label: 'Casual', description: 'Friendly and direct.' },
  { value: 'brief', label: 'Brief', description: 'One short sentence. No fluff.' },
];

function AccountForm() {
  const { session, role, fullName, workstreams, refreshWorkstreams } = useAuth();
  const userId = session.user.id;
  const email = session.user.email ?? '';

  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(workstreams));
  const [name, setName] = useState<string>(fullName ?? '');
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [initialPrefs, setInitialPrefs] = useState(DEFAULT_PREFS);
  const [calendarToken, setCalendarToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copiedCal, setCopiedCal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(new Set(workstreams));
  }, [workstreams]);

  // Load reference data + the user's current prefs row + calendar token.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('user_email_prefs')
        .select('*')
        .eq('profile_id', userId)
        .maybeSingle(),
      supabase
        .from('profiles')
        .select('calendar_token')
        .eq('id', userId)
        .maybeSingle(),
    ]).then(([pillarsR, prefsR, profR]) => {
      if (cancelled) return;
      setPillars(pillarsR.data ?? []);
      if (prefsR.data) {
        const loaded = {
          enabled: prefsR.data.enabled,
          include_recognised_days: prefsR.data.include_recognised_days,
          include_principal_moments: prefsR.data.include_principal_moments,
          include_activities: prefsR.data.include_activities,
          tone: prefsR.data.tone,
          chat_dms_enabled: prefsR.data.chat_dms_enabled ?? true,
          chat_mentions_enabled: prefsR.data.chat_mentions_enabled ?? true,
        };
        setPrefs(loaded);
        setInitialPrefs(loaded);
      }
      if (profR.data?.calendar_token) {
        setCalendarToken(profR.data.calendar_token);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const dirty = useMemo(() => {
    const sameName = (fullName ?? '') === name;
    const sameWs =
      selected.size === workstreams.length &&
      [...selected].every((id) => workstreams.includes(id));
    const samePrefs =
      prefs.enabled === initialPrefs.enabled &&
      prefs.include_recognised_days === initialPrefs.include_recognised_days &&
      prefs.include_principal_moments === initialPrefs.include_principal_moments &&
      prefs.include_activities === initialPrefs.include_activities &&
      prefs.tone === initialPrefs.tone &&
      prefs.chat_dms_enabled === initialPrefs.chat_dms_enabled &&
      prefs.chat_mentions_enabled === initialPrefs.chat_mentions_enabled;
    return !(sameName && sameWs && samePrefs);
  }, [fullName, name, selected, workstreams, prefs, initialPrefs]);

  function togglePillar(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSaved(false);
  }

  function updatePref<K extends keyof typeof prefs>(key: K, value: (typeof prefs)[K]) {
    setPrefs((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  const save = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      setBusy(true);
      setError(null);
      setSaved(false);

      // 1. profile.full_name
      const { error: profErr } = await supabase
        .from('profiles')
        .update({ full_name: name.trim() || null })
        .eq('id', userId);
      if (profErr) {
        setError(profErr.message);
        setBusy(false);
        return;
      }

      // 2. workstreams diff
      const currentSet = new Set(workstreams);
      const toAdd = [...selected].filter((id) => !currentSet.has(id));
      const toRemove = [...currentSet].filter((id) => !selected.has(id));

      if (toAdd.length > 0) {
        const rows = toAdd.map((pid) => ({ profile_id: userId, pillar_id: pid }));
        const { error: addErr } = await supabase.from('profile_workstreams').insert(rows);
        if (addErr) {
          setError(addErr.message);
          setBusy(false);
          return;
        }
      }
      if (toRemove.length > 0) {
        const { error: delErr } = await supabase
          .from('profile_workstreams')
          .delete()
          .eq('profile_id', userId)
          .in('pillar_id', toRemove);
        if (delErr) {
          setError(delErr.message);
          setBusy(false);
          return;
        }
      }

      // 3. email prefs upsert
      const { error: prefsErr } = await supabase
        .from('user_email_prefs')
        .upsert(
          { profile_id: userId, ...prefs },
          { onConflict: 'profile_id' },
        );
      if (prefsErr) {
        setError(prefsErr.message);
        setBusy(false);
        return;
      }

      await refreshWorkstreams();
      setInitialPrefs(prefs);
      setSaved(true);
      setBusy(false);
    },
    [name, selected, workstreams, userId, prefs, refreshWorkstreams],
  );

  // Top-of-page banner: AuthGate sets ?force-mfa=1&next=/admin/... when
  // an admin without TOTP tries to reach an /admin/* route. Surface the
  // bounce loudly so the user doesn't think the sidebar is broken, and
  // scroll them straight to the MFA card.
  const params =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const forceMfa = params?.get('force-mfa') === '1';
  const nextPath = params?.get('next');

  useEffect(() => {
    if (!forceMfa) return;
    const t = setTimeout(() => {
      document.getElementById('mfa-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 250);
    return () => clearTimeout(t);
  }, [forceMfa]);

  return (
    <form onSubmit={save} className="max-w-2xl">
      <p className="text-[14px] text-text-2">Account</p>
      <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">Your profile</h1>
      <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-text-2">
        Tell us your name, the workstreams you're on, and how you'd like the weekly briefing
        to look in your inbox.
      </p>

      {forceMfa && (
        <div className="mt-6 rounded-md border-2 border-text bg-surface-2 px-4 py-3">
          <p className="text-[13.5px] font-semibold text-text">
            Admin pages require two-factor auth
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">
            You were redirected here because you tried to open{' '}
            <span className="font-mono text-text">{nextPath ?? '/admin'}</span>{' '}
            without a TOTP authenticator set up. Scroll to{' '}
            <a
              href="#mfa-section"
              className="underline underline-offset-2 hover:text-text"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('mfa-section')?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                });
              }}
            >
              Two-factor authentication
            </a>{' '}
            below and follow the prompts. Takes about 60 seconds with any
            authenticator app (Google Authenticator, Authy, 1Password,
            Bitwarden).
          </p>
        </div>
      )}

      <div className="mt-8 space-y-6">
        {/* --- Profile --- */}
        <div className="card p-5">
          <p className="kicker mb-3">Profile</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                Email
              </label>
              <input
                type="text"
                value={email}
                readOnly
                className="w-full rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-[12.5px] text-text-2"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                Role
              </label>
              <input
                type="text"
                value={role}
                readOnly
                className="w-full rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-[12.5px] uppercase tracking-[0.1em] text-text-2"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                Full name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
                placeholder="e.g. Akwasi Appiah Obeng"
                className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
          </div>
        </div>

        {/* --- Workstreams --- */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="kicker">Workstream assignments</p>
            <span className="font-mono text-[10.5px] text-muted">
              {selected.size} selected
            </span>
          </div>
          {pillars.length === 0 ? (
            <p className="font-mono text-[11.5px] text-muted">Loading workstreams…</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {pillars.map((p) => {
                const isOn = selected.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePillar(p.id)}
                    aria-pressed={isOn}
                    className={`flex items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors ${
                      isOn
                        ? 'border-text bg-surface-2'
                        : 'border-border bg-surface hover:border-text/40 hover:bg-surface-2'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        isOn ? 'border-text bg-text text-surface' : 'border-border bg-surface'
                      }`}
                    >
                      {isOn && <CheckIcon />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
                        {p.num}
                      </span>
                      <span className="mt-0.5 block text-[13.5px] font-semibold text-text">
                        {p.name}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* --- Email preferences --- */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="kicker">Email preferences</p>
            <span className="font-mono text-[10.5px] text-muted">
              {prefs.enabled ? 'Digest on' : 'Digest off'}
            </span>
          </div>

          <ToggleRow
            label="Receive the Monday digest"
            sublabel="Weekly briefing every Monday at 07:00 Africa/Freetown."
            checked={prefs.enabled}
            onChange={(v) => updatePref('enabled', v)}
          />

          <div
            className={`mt-4 space-y-2 transition-opacity ${prefs.enabled ? '' : 'pointer-events-none opacity-40'}`}
          >
            <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Sections to include
            </p>
            <ToggleRow
              label="Recognised days"
              sublabel="UN-recognised days landing in the next 14 days."
              checked={prefs.include_recognised_days}
              onChange={(v) => updatePref('include_recognised_days', v)}
              dense
            />
            <ToggleRow
              label="Principal moments"
              sublabel="Speech moments and high-stakes events in the next 21 days."
              checked={prefs.include_principal_moments}
              onChange={(v) => updatePref('include_principal_moments', v)}
              dense
            />
            <ToggleRow
              label="Activities needing attention"
              sublabel="At-risk or blocked activities in your workstreams."
              checked={prefs.include_activities}
              onChange={(v) => updatePref('include_activities', v)}
              dense
            />
          </div>

          <div
            className={`mt-5 transition-opacity ${prefs.enabled ? '' : 'pointer-events-none opacity-40'}`}
          >
            <p className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Tone of the briefing intro
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TONES.map((t) => {
                const isOn = prefs.tone === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => updatePref('tone', t.value)}
                    aria-pressed={isOn}
                    className={`flex flex-col items-start gap-1 rounded-md border px-4 py-3 text-left transition-colors ${
                      isOn
                        ? 'border-accent bg-surface-2'
                        : 'border-border bg-surface hover:border-accent/40 hover:bg-accent/[0.03]'
                    }`}
                  >
                    <span className="text-[13.5px] font-bold text-text">{t.label}</span>
                    <span className="text-[11.5px] leading-snug text-text-2">
                      {t.description}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11.5px] text-text-2">
              Gemini drafts a short opening paragraph in the picked tone, summarising what's
              in the email that week.
            </p>
          </div>
        </div>

        {/* --- Chat email alerts --- */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="kicker">Chat email alerts</p>
            <a
              href="/chat"
              className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2 transition-colors hover:text-text"
            >
              Open chat →
            </a>
          </div>
          <p className="mb-3 text-[12.5px] leading-relaxed text-text-2">
            When someone messages you and you're not in the app, do you want an email?
            High-signal only — broadcasts to All hands or workstream channels never email.
          </p>

          <div className="space-y-2">
            <ToggleRow
              label="Email me for direct messages"
              sublabel="Someone starts a 1:1 thread with you."
              checked={prefs.chat_dms_enabled}
              onChange={(v) => updatePref('chat_dms_enabled', v)}
              dense
            />
            <ToggleRow
              label="Email me when I'm @-mentioned"
              sublabel="A colleague tags you in a channel."
              checked={prefs.chat_mentions_enabled}
              onChange={(v) => updatePref('chat_mentions_enabled', v)}
              dense
            />
          </div>
        </div>

        {/* --- Two-factor auth --- */}
        <MfaSection role={role} />

        {/* --- Calendar subscription --- */}
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="kicker">Calendar subscription</p>
            <span className="font-mono text-[10.5px] text-muted">read-only</span>
          </div>
          <p className="mb-3 text-[12.5px] leading-relaxed text-text-2">
            Subscribe to a live feed of activity deadlines, recognised days, and
            principal moments. Add the URL below to Google Calendar
            (<a
              href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:underline"
            >
              Other calendars → From URL
            </a>) or any iCal client.
          </p>
          {calendarToken ? (
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-[11.5px] text-text-2">
                {`${typeof window !== 'undefined' ? window.location.origin : ''}/api/calendar.ics?token=${calendarToken}`}
              </code>
              <button
                type="button"
                onClick={() => {
                  const fullUrl = `${window.location.origin}/api/calendar.ics?token=${calendarToken}`;
                  navigator.clipboard.writeText(fullUrl).then(
                    () => {
                      setCopiedCal(true);
                      setTimeout(() => setCopiedCal(false), 1500);
                    },
                    () => null,
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-2 text-[12.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
              >
                {copiedCal ? 'Copied' : 'Copy URL'}
              </button>
            </div>
          ) : (
            <p className="font-mono text-[11.5px] text-muted">Loading subscription URL…</p>
          )}
          <p className="mt-3 text-[11.5px] text-text-2">
            Keep this URL private — anyone with it can subscribe to your feed.
            Rotate it via an admin if needed.
          </p>
        </div>

        {error && (
          <p className="rounded-md border border-border bg-surface-2 px-3 py-2.5 text-[12.5px] text-text">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-[11px] text-muted">
            {saved ? 'Saved.' : dirty ? 'Unsaved changes.' : 'Nothing to save.'}
          </p>
          <button
            type="submit"
            disabled={busy || !dirty}
            className="inline-flex items-center gap-2 rounded-md bg-text px-5 py-2 text-[13px] font-medium text-surface transition-colors disabled:cursor-not-allowed disabled:opacity-40 hover:enabled:bg-text/85"
          >
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </form>
  );
}

function ToggleRow({
  label,
  sublabel,
  checked,
  onChange,
  dense,
}: {
  label: string;
  sublabel?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  dense?: boolean;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start justify-between gap-3 rounded-md border border-border bg-surface ${dense ? 'px-3 py-2.5' : 'px-4 py-3'} transition-colors hover:border-accent/40`}
    >
      <div className="min-w-0">
        <p className={`${dense ? 'text-[13px]' : 'text-[13.5px]'} font-bold text-text`}>
          {label}
        </p>
        {sublabel && (
          <p className="mt-0.5 text-[11.5px] leading-snug text-text-2">{sublabel}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-text' : 'bg-surface-3'
        }`}
      >
        {/*
          Knob uses bg-surface so it contrasts the track in both themes:
          light mode → white knob on near-black track (on) or light-gray
          track (off); dark mode → near-black knob on near-white track
          (on) or dark-gray track (off). bg-white was a always-light
          knob that collapsed to camouflage in dark mode on the now-light
          accent track.
        */}
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-surface shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

function CheckIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}
