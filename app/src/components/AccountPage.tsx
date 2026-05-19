import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthGate';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;

/*
  Personal account settings. Two things live here today:
    - Full name (writes through to profiles.full_name).
    - Workstream assignments (writes through to profile_workstreams). These
      drive the per-user filter in the weekly digest, so a user only gets
      alerts for the workstreams they're on.

  Self-write is allowed by RLS: profiles."self read or admin" + the
  profile_workstreams policies added in 20260519150000_user_workstreams.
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

function AccountForm() {
  const { session, role, fullName, workstreams, refreshWorkstreams } = useAuth();
  const userId = session.user.id;
  const email = session.user.email ?? '';

  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(workstreams));
  const [name, setName] = useState<string>(fullName ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep local state in sync if the AuthGate refreshes.
  useEffect(() => {
    setSelected(new Set(workstreams));
  }, [workstreams]);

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

  const dirty = useMemo(() => {
    const sameName = (fullName ?? '') === name;
    const sameWs =
      selected.size === workstreams.length &&
      [...selected].every((id) => workstreams.includes(id));
    return !(sameName && sameWs);
  }, [fullName, name, selected, workstreams]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSaved(false);
  }

  const save = useCallback(async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);

    // Update profile name.
    const { error: profErr } = await supabase
      .from('profiles')
      .update({ full_name: name.trim() || null })
      .eq('id', userId);
    if (profErr) {
      setError(profErr.message);
      setBusy(false);
      return;
    }

    // Diff workstreams against current assignments and apply the delta.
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

    await refreshWorkstreams();
    setSaved(true);
    setBusy(false);
  }, [name, selected, workstreams, userId, refreshWorkstreams]);

  return (
    <form onSubmit={save} className="max-w-2xl">
      <p className="text-[14px] text-text-2">Account</p>
      <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">Your profile</h1>
      <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-text-2">
        Tell us your name and which workstreams you're working on. We use the workstream
        assignments to target the weekly briefing — you only see alerts for the streams
        you're on.
      </p>

      <div className="mt-8 space-y-6">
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
                    onClick={() => toggle(p.id)}
                    aria-pressed={isOn}
                    className={`flex items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors ${
                      isOn
                        ? 'border-accent bg-accent/5'
                        : 'border-border bg-surface hover:border-accent/40 hover:bg-accent/[0.03]'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                        isOn ? 'border-accent bg-accent text-white' : 'border-border bg-surface'
                      }`}
                    >
                      {isOn && <CheckIcon />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-accent">
                        {p.num}
                      </span>
                      <span className="mt-0.5 block text-[13.5px] font-bold text-text">
                        {p.name}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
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
            className="inline-flex items-center gap-2 rounded-md bg-accent px-5 py-2 text-[13px] font-semibold text-white shadow-sm transition-opacity disabled:cursor-not-allowed disabled:opacity-40 hover:enabled:opacity-90"
          >
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </form>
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
