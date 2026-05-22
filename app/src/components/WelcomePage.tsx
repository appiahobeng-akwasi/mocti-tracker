import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthGate, useAuth } from './AuthGate';
import { supabase } from '../lib/supabase';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;

/*
  First-sign-in welcome flow. Fires whenever profile.onboarded_at is null.
  Pre-seeds the user's workstream picks from allowed_emails.default_workstreams
  (already done by the handle_new_user trigger, but we re-display so they can
  tweak before saving), runs a 4-card tour of the app, and on submit writes
  profile.onboarded_at = now() — gating it from re-appearing.

  Intentionally bypasses PageShell so the user can't bail to another tab and
  skip onboarding (the sidebar is hidden until they confirm).
*/
export function WelcomePage() {
  return (
    <AuthGate>
      <Welcome />
    </AuthGate>
  );
}

function Welcome() {
  const { session, role, fullName, workstreams, refreshWorkstreams } = useAuth();
  const userId = session.user.id;
  const email = session.user.email ?? '';

  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(workstreams));
  const [step, setStep] = useState<'workstreams' | 'tour'>('workstreams');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('pillars')
      .select('*')
      .order('id')
      .then(({ data }) => {
        if (!cancelled) setPillars(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setSelected(new Set(workstreams));
  }, [workstreams]);

  const firstName = useMemo(() => {
    if (fullName) return fullName.split(' ')[0];
    const local = email.split('@')[0];
    return local.charAt(0).toUpperCase() + local.slice(1).split(/[._-]/)[0];
  }, [fullName, email]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const finish = useCallback(async () => {
    setBusy(true);
    setError(null);

    // Diff workstream selection against current and apply.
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

    const { error: profErr } = await supabase
      .from('profiles')
      .update({ onboarded_at: new Date().toISOString() })
      .eq('id', userId);
    if (profErr) {
      setError(profErr.message);
      setBusy(false);
      return;
    }

    await refreshWorkstreams();
    window.location.href = '/tracker';
  }, [selected, workstreams, userId, refreshWorkstreams]);

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      {/* Tight top strip — no full sidebar yet, so the user can't bail. */}
      <header className="flex items-center justify-between border-b border-border bg-sidebar px-6 py-4 text-sidebar-text">
        <div className="flex items-center gap-3">
          <NavSidebarLogo />
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-sidebar-muted">
            MOCTI · Delivery Tracker
          </p>
        </div>
        <p className="font-mono text-[11px] text-sidebar-muted">
          Onboarding · {step === 'workstreams' ? '1 of 2' : '2 of 2'}
        </p>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-12">
        {step === 'workstreams' ? (
          <WorkstreamStep
            firstName={firstName}
            email={email}
            role={role}
            pillars={pillars}
            selected={selected}
            toggle={toggle}
            onNext={() => setStep('tour')}
          />
        ) : (
          <TourStep
            firstName={firstName}
            onBack={() => setStep('workstreams')}
            onFinish={finish}
            busy={busy}
            error={error}
          />
        )}
      </main>
    </div>
  );
}

function WorkstreamStep({
  firstName,
  email,
  role,
  pillars,
  selected,
  toggle,
  onNext,
}: {
  firstName: string;
  email: string;
  role: string;
  pillars: Pillar[];
  selected: Set<string>;
  toggle: (id: string) => void;
  onNext: () => void;
}) {
  const canProceed = selected.size > 0;
  return (
    <div>
      <p className="kicker mb-2 text-accent">Welcome</p>
      <h1 className="text-[40px] font-extrabold tracking-[-0.02em] text-text">
        Hi {firstName} — welcome to the MOCTI Delivery Tracker.
      </h1>
      <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-text-2">
        You're signed in as{' '}
        <span className="font-mono text-text">{email}</span> with the{' '}
        <span className="font-mono uppercase">{role}</span> role. The tracker is
        used by the Ministry's delivery team for the four workstreams below —
        confirm the ones you're working on. You'll only get alerts and briefings
        for the workstreams you tick.
      </p>

      {pillars.length === 0 ? (
        <p className="mt-8 font-mono text-[11.5px] text-muted">Loading workstreams…</p>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {pillars.map((p) => {
            const isOn = selected.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggle(p.id)}
                aria-pressed={isOn}
                className={`flex items-start gap-3 rounded-lg border px-5 py-4 text-left transition-colors ${
                  isOn
                    ? 'border-accent bg-accent/5'
                    : 'border-border bg-surface hover:border-accent/40 hover:bg-accent/[0.03]'
                }`}
              >
                <span
                  className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                    isOn ? 'border-accent bg-accent text-white' : 'border-border bg-surface'
                  }`}
                >
                  {isOn && <CheckIcon />}
                </span>
                <div className="min-w-0">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-accent">
                    {p.num}
                  </p>
                  <p className="mt-1 text-[18px] font-bold leading-tight text-text">
                    {p.name}
                  </p>
                  {p.description && (
                    <p className="mt-1 text-[12.5px] leading-snug text-text-2">
                      {p.description}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-10 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onNext}
          disabled={!canProceed}
          className="inline-flex items-center gap-2 rounded-md bg-accent px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition-opacity disabled:cursor-not-allowed disabled:opacity-40 hover:enabled:opacity-90"
        >
          Continue
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}

function TourStep({
  firstName,
  onBack,
  onFinish,
  busy,
  error,
}: {
  firstName: string;
  onBack: () => void;
  onFinish: () => void;
  busy: boolean;
  error: string | null;
}) {
  const items: Array<{ kicker: string; title: string; body: string; icon: ReactNode }> = [
    {
      kicker: 'Tracker',
      title: 'The single source of truth',
      body: 'Four workstreams with activities, the fundraising pipeline, and the 65-partner ecosystem. Drag-and-drop kanban for admins; read-only for viewers.',
      icon: <TrackerIcon />,
    },
    {
      kicker: 'Calendar',
      title: 'Activities, days, and speeches on one timeline',
      body: 'Switch between month grid, list, and Gantt swim-lane views. Activity deadlines, recognised days, and principal moments all in one place. Subscribe to your iCal feed in Google Calendar from /account.',
      icon: <CalendarIcon />,
    },
    {
      kicker: 'Advocacy',
      title: 'Recognised days + principal moments',
      body: '12-month rolling editorial calendar. Editors can assign campaigns to colleagues — Gemini drafts the brief, Resend emails it.',
      icon: <AdvocacyIcon />,
    },
    {
      kicker: 'Drive',
      title: 'Document home, side-by-side with the tracker',
      body: 'Every record has an "Open documents" button pointing to its Google Drive folder. The sidebar shortcut opens the root Delivery folder.',
      icon: <DriveIcon />,
    },
    {
      kicker: 'Display',
      title: 'The TV in the office',
      body: 'Fullscreen, no-chrome dashboard rotating through KPIs / workstreams / pipeline / partners every 25s. Read-only. Press F to fullscreen.',
      icon: <DisplayIcon />,
    },
  ];
  return (
    <div>
      <p className="kicker mb-2 text-accent">Last step</p>
      <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
        Here's what's around the app
      </h1>
      <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-text-2">
        Everything you need is in the left sidebar. A short tour:
      </p>

      <ul className="mt-7 space-y-3">
        {items.map((item) => (
          <li key={item.kicker} className="card flex gap-4 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
              {item.icon}
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
                {item.kicker}
              </p>
              <p className="mt-0.5 text-[15px] font-bold text-text">{item.title}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">{item.body}</p>
            </div>
          </li>
        ))}
      </ul>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <div className="mt-8 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted transition-colors hover:text-text"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={onFinish}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-md bg-accent px-6 py-3 text-[14px] font-semibold text-white shadow-sm transition-opacity disabled:cursor-not-allowed disabled:opacity-40 hover:enabled:opacity-90"
        >
          {busy ? 'Setting up…' : 'Get started'}
          <ArrowRight />
        </button>
      </div>

      <p className="mt-6 text-[11.5px] text-muted">
        Welcome to the team, {firstName}. You can revisit your settings any time from /account.
      </p>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Inline icons (kept tight so /welcome ships without pulling in the full
// NavSidebar tree)
// -----------------------------------------------------------------------------

function NavSidebarLogo() {
  return (
    <div className="h-7 w-7 rounded-md bg-accent/30" aria-hidden />
  );
}

function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

function ArrowRight() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function TrackerIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
    </svg>
  );
}

function AdvocacyIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 11v2a1 1 0 0 0 1 1h2l8 5V5L6 10H4a1 1 0 0 0-1 1z" />
      <path d="M18 8a4 4 0 0 1 0 8" />
    </svg>
  );
}

function DriveIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 3h6l6 10-3 5H6l-3-5z" />
      <path d="M9 3 3 13" />
      <path d="m15 3 6 10" />
      <path d="M6 18h12" />
    </svg>
  );
}

function DisplayIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  );
}

