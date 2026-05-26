import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import type { Role } from '../../lib/auth';
import { Modal, Field, Button, inputClass } from './Modal';

type Pillar = Tables<'pillars'>;
type AllowedEmail = Tables<'allowed_emails'>;
type Profile = Tables<'profiles'>;

/*
  Admin · user assignments.

  Two surfaces in one page:
    - The whitelist (public.allowed_emails) — who's allowed to sign in, what
      role they'll land with, and which workstreams they'll be auto-assigned.
    - Active users (public.profiles) — anyone who has actually signed in.
      Admin can change their role and their per-user workstream assignments
      (public.profile_workstreams).

  The two tables are joined client-side on the email column so an admin can
  see the full picture: "this email is on the whitelist, that email has
  signed in, this third email is on both".
*/
export function UserAssignmentsPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <UserAssignments />
      </div>
    </PageShell>
  );
}

interface UserRow {
  email: string;
  source: 'whitelist' | 'profile' | 'both';
  fullName: string | null;
  role: Role;
  pillarIds: string[];
  profileId: string | null;
  whitelisted: boolean;
  managesMinisterCalendar: boolean;
}

function UserAssignments() {
  const { can } = useAuth();
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [rows, setRows] = useState<UserRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<
    { open: false } | { open: true; mode: 'create' } | { open: true; mode: 'edit'; row: UserRow }
  >({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const [pillarsR, allowedR, profilesR, assignmentsR] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase.from('allowed_emails').select('*').order('email'),
      supabase.from('profiles').select('*').order('email'),
      supabase.from('profile_workstreams').select('profile_id, pillar_id'),
    ]);
    const err =
      pillarsR.error ??
      allowedR.error ??
      profilesR.error ??
      assignmentsR.error;
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setPillars(pillarsR.data ?? []);

    const byProfile = new Map<string, string[]>();
    for (const a of assignmentsR.data ?? []) {
      const list = byProfile.get(a.profile_id) ?? [];
      list.push(a.pillar_id);
      byProfile.set(a.profile_id, list);
    }

    const allowed = allowedR.data ?? [];
    const profiles = profilesR.data ?? [];
    const allowedByEmail = new Map<string, AllowedEmail>(allowed.map((a) => [a.email, a]));
    const profileByEmail = new Map<string, Profile>(profiles.map((p) => [p.email, p]));
    const emails = new Set<string>([
      ...allowed.map((a) => a.email),
      ...profiles.map((p) => p.email),
    ]);

    const merged: UserRow[] = [];
    for (const email of [...emails].sort()) {
      const a = allowedByEmail.get(email);
      const p = profileByEmail.get(email);
      const source: UserRow['source'] = a && p ? 'both' : a ? 'whitelist' : 'profile';
      const rawRole = p?.role ?? a?.role ?? 'user';
      const role: Role =
        rawRole === 'super_admin' ? 'super_admin' :
        rawRole === 'admin'       ? 'admin' :
        rawRole === 'sub_admin'   ? 'sub_admin' : 'user';
      const pillarIds = p
        ? byProfile.get(p.id) ?? []
        : a?.default_workstreams ?? [];
      merged.push({
        email,
        source,
        fullName: p?.full_name ?? a?.full_name ?? null,
        role,
        pillarIds,
        profileId: p?.id ?? null,
        whitelisted: Boolean(a),
        managesMinisterCalendar: p?.manages_minister_calendar === true,
      });
    }

    setRows(merged);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pillarById = useMemo(() => new Map(pillars.map((p) => [p.id, p])), [pillars]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · User assignments</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Who can sign in, and what they see
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            The whitelist controls who can sign in. Each user is assigned to one or more
            workstreams; the weekly briefing only alerts them about activities in those streams.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ open: true, mode: 'create' })}
          className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2 text-[12.5px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90"
        >
          <PlusIcon />
          Add user
        </button>
      </div>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <div className="card mt-8 overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[2fr_120px_90px_1.4fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Email</div>
              <div>Status</div>
              <div>Role</div>
              <div>Workstreams</div>
              <div></div>
            </div>

            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">
                No users yet. Hit "Add user" to start the whitelist.
              </div>
            ) : (
              rows.map((r) => (
                <button
                  key={r.email}
                  type="button"
                  onClick={() => setModal({ open: true, mode: 'edit', row: r })}
                  className="grid w-full grid-cols-[2fr_120px_90px_1.4fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-text">
                      {r.fullName ?? r.email.split('@')[0]}
                    </p>
                    <p className="truncate font-mono text-[11px] text-text-2">{r.email}</p>
                  </div>
                  <SourceBadge source={r.source} />
                  <RoleBadge role={r.role} managesMinisterCalendar={r.managesMinisterCalendar} />
                  <div className="flex flex-wrap gap-1.5">
                    {r.pillarIds.length === 0 ? (
                      <span className="font-mono text-[11px] text-muted">(none)</span>
                    ) : (
                      r.pillarIds.map((id) => {
                        const p = pillarById.get(id);
                        if (!p) return null;
                        return (
                          <span
                            key={id}
                            className="rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-text-2"
                            title={p.name}
                          >
                            {p.num}
                          </span>
                        );
                      })
                    )}
                  </div>
                  <span className="text-right kicker text-accent">Edit</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <UserEditModal
        open={modal.open}
        mode={modal.open ? modal.mode : 'create'}
        row={modal.open && modal.mode === 'edit' ? modal.row : undefined}
        pillars={pillars}
        canEditSuperAdmin={can.isSuperAdmin}
        canEditCapability={can.isSuperAdmin}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function SourceBadge({ source }: { source: UserRow['source'] }) {
  const map: Record<UserRow['source'], { label: string; cls: string }> = {
    whitelist: { label: 'Invited', cls: 'bg-surface-3 text-text-2' },
    profile: { label: 'Unlisted', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    both: { label: 'Active', cls: 'bg-status-on-track/15 text-status-on-track' },
  };
  const { label, cls } = map[source];
  return (
    <span className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${cls}`}>
      {label}
    </span>
  );
}

function RoleBadge({
  role,
  managesMinisterCalendar,
}: {
  role: Role;
  managesMinisterCalendar: boolean;
}) {
  const map: Record<Role, { label: string; cls: string }> = {
    super_admin: { label: 'super',   cls: 'bg-text text-surface' },
    admin:       { label: 'admin',   cls: 'bg-surface-2 text-accent' },
    sub_admin:   { label: 'sub',     cls: 'bg-surface-2 text-text' },
    user:        { label: 'user',    cls: 'bg-surface-3 text-text-2' },
  };
  const { label, cls } = map[role];
  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${cls}`}>
        {label}
      </span>
      {managesMinisterCalendar && (
        <span
          className="inline-flex w-fit rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-text-2"
          title="Manages minister calendar"
        >
          MIN
        </span>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Edit modal
// -----------------------------------------------------------------------------

function UserEditModal({
  open,
  mode,
  row,
  pillars,
  canEditSuperAdmin,
  canEditCapability,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  row?: UserRow;
  pillars: Pillar[];
  canEditSuperAdmin: boolean;
  canEditCapability: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('user');
  const [managesMinisterCalendar, setManagesMinisterCalendar] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && row) {
      setEmail(row.email);
      setFullName(row.fullName ?? '');
      setRole(row.role);
      setManagesMinisterCalendar(row.managesMinisterCalendar);
      setSelected(new Set(row.pillarIds));
    } else {
      setEmail('');
      setFullName('');
      setRole('user');
      setManagesMinisterCalendar(false);
      setSelected(new Set());
    }
    setError(null);
    setBusy(false);
  }, [open, mode, row]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setError('Email is required.');
      return;
    }
    setBusy(true);
    setError(null);

    const normalisedEmail = email.trim().toLowerCase();
    const pillarIds = [...selected];

    // 1. Upsert the whitelist row (allowed_emails). The trigger normalises the
    //    email but we lowercase it on the way in too for symmetry.
    const { error: aeErr } = await supabase
      .from('allowed_emails')
      .upsert(
        {
          email: normalisedEmail,
          full_name: fullName.trim() || null,
          role,
          default_workstreams: pillarIds,
        },
        { onConflict: 'email' },
      );
    if (aeErr) {
      setError(aeErr.message);
      setBusy(false);
      return;
    }

    // 2. If this email already has a profile, mirror the role + assignments +
    //    capability flag. The DB trigger profiles_guard_role_change will block
    //    non-super-admins from elevating to / from super_admin, so we only
    //    surface that surface area to super-admins via the dropdown above.
    if (row?.profileId) {
      const profileUpdate: {
        full_name: string | null;
        role: Role;
        manages_minister_calendar?: boolean;
      } = {
        full_name: fullName.trim() || null,
        role,
      };
      if (canEditCapability) {
        profileUpdate.manages_minister_calendar = managesMinisterCalendar;
      }
      const { error: profErr } = await supabase
        .from('profiles')
        .update(profileUpdate)
        .eq('id', row.profileId);
      if (profErr) {
        setError(profErr.message);
        setBusy(false);
        return;
      }

      // Diff the assignments and apply.
      const current = new Set(row.pillarIds);
      const next = new Set(pillarIds);
      const toAdd = [...next].filter((id) => !current.has(id));
      const toRemove = [...current].filter((id) => !next.has(id));

      if (toAdd.length > 0) {
        const insertRows = toAdd.map((pid) => ({ profile_id: row.profileId!, pillar_id: pid }));
        const { error: insErr } = await supabase.from('profile_workstreams').insert(insertRows);
        if (insErr) {
          setError(insErr.message);
          setBusy(false);
          return;
        }
      }
      if (toRemove.length > 0) {
        const { error: delErr } = await supabase
          .from('profile_workstreams')
          .delete()
          .eq('profile_id', row.profileId)
          .in('pillar_id', toRemove);
        if (delErr) {
          setError(delErr.message);
          setBusy(false);
          return;
        }
      }
    }

    setBusy(false);
    onSaved();
  }

  async function removeFromWhitelist() {
    if (!row) return;
    if (
      !window.confirm(
        `Remove ${row.email} from the whitelist? They won't be able to sign in again unless re-added. The existing profile + assignments are kept.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const { error: delErr } = await supabase
      .from('allowed_emails')
      .delete()
      .eq('email', row.email);
    setBusy(false);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'Add a user' : `Edit ${row?.email ?? ''}`}
      subtitle={
        mode === 'create'
          ? 'Add an email to the whitelist. They can sign in once added.'
          : 'Update the user’s role, workstreams and name.'
      }
      size="md"
    >
      <form onSubmit={save} className="space-y-4">
        <Field label="Email" required>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={mode === 'edit'}
            required
            placeholder="name@example.com"
            className={inputClass}
          />
        </Field>

        <Field label="Full name">
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Hafsatu Kanu"
            className={inputClass}
          />
        </Field>

        <Field label="Role" required>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className={inputClass}
          >
            <option value="user">User — read-only by default, can propose in assigned workstreams</option>
            <option value="sub_admin">Sub-admin — full edit in assigned workstreams only</option>
            <option value="admin">Admin — full edit across all workstreams</option>
            {canEditSuperAdmin && (
              <option value="super_admin">Super-admin — adds whitelist + role management</option>
            )}
          </select>
          {!canEditSuperAdmin && role === 'super_admin' && (
            <p className="mt-1.5 text-[11.5px] text-text-2">
              Only super-admins can change a super-admin's role.
            </p>
          )}
        </Field>

        {canEditCapability && (
          <Field label="Capabilities">
            <label className="flex items-start gap-2 rounded-md border border-border bg-surface p-3">
              <input
                type="checkbox"
                checked={managesMinisterCalendar}
                onChange={(e) => setManagesMinisterCalendar(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-text"
              />
              <span>
                <span className="block text-[12.5px] font-bold text-text">
                  Manages Minister's calendar
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-text-2">
                  Approves/declines meeting requests + sees the unredacted booking
                  details. Works alongside (not instead of) the user's regular role.
                </span>
              </span>
            </label>
          </Field>
        )}

        <div>
          <p className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            Workstreams
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {pillars.map((p) => {
              const isOn = selected.has(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggle(p.id)}
                  className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
                    isOn
                      ? 'border-accent bg-surface-2'
                      : 'border-border bg-surface hover:border-accent/40 hover:bg-accent/[0.03]'
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      isOn ? 'border-accent bg-text text-surface' : 'border-border bg-surface'
                    }`}
                  >
                    {isOn && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="m5 12 5 5L20 7" />
                      </svg>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-mono text-[9.5px] uppercase tracking-[0.1em] text-accent">
                      {p.num}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] font-bold text-text">
                      {p.name}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && row?.whitelisted && (
              <Button type="button" variant="danger" onClick={removeFromWhitelist} disabled={busy}>
                Remove from whitelist
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : mode === 'create' ? 'Add user' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}
