import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { format, parseISO } from 'date-fns';
import {
  approveBooking,
  declineBooking,
  cancelBooking,
  rescheduleBooking,
  changeBooking,
} from '../../lib/minister/actions';
import {
  type Booking,
  type BookingEvent,
  engagementLabel,
  BOOKING_STATE,
  ACTION_VERB,
} from '../../lib/minister/diary';
import { StateBadge } from '../ui/StateBadge';

type ProfileLite = { full_name: string | null; email: string };

/*
  ManagerRail — the right-hand rail of the unified Minister's diary, shown
  only to users with manages_minister_calendar=true.

  Two stacked panels:
    1. Selected meeting — full detail (the manager sees purpose/notes, vs
       the redacted public view) plus status-gated gatekeeper actions:
       Approve / Decline / Reschedule / Change / Cancel. Merge and Block
       are disabled Phase-2 placeholders.
    2. Activity — the booking's event log, newest first.

  No data fetching and no Supabase calls live here. Every mutation goes
  through lib/minister/actions.ts (which mutates + logs an event + fires a
  notify); on success we call onChanged() so the caller reloads bookings +
  events. The caller supplies `selected`, `events`, and `profilesById`.
*/
export function ManagerRail({
  selected,
  events,
  actorId,
  profilesById,
  onChanged,
}: {
  selected: Booking | null;
  events: BookingEvent[];
  actorId: string;
  profilesById: Map<string, ProfileLite>;
  onChanged: () => void;
}) {
  return (
    <div className="space-y-6">
      <SelectedPanel
        selected={selected}
        actorId={actorId}
        profilesById={profilesById}
        onChanged={onChanged}
      />
      <ActivityPanel events={events} profilesById={profilesById} />
    </div>
  );
}

function nameFor(
  profilesById: Map<string, ProfileLite>,
  id: string | null,
  fallback: string,
): string {
  if (!id) return fallback;
  const p = profilesById.get(id);
  return p?.full_name ?? p?.email ?? fallback;
}

function SelectedPanel({
  selected,
  actorId,
  profilesById,
  onChanged,
}: {
  selected: Booking | null;
  actorId: string;
  profilesById: Map<string, ProfileLite>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rescheduling, setRescheduling] = useState(false);

  // Reset transient UI whenever the selected meeting changes.
  useEffect(() => {
    setBusy(false);
    setError(null);
    setRescheduling(false);
  }, [selected?.id]);

  if (!selected) {
    return (
      <div className="card px-5 py-6">
        <p className="text-[13px] text-muted">Select a meeting to act on it.</p>
      </div>
    );
  }

  const requesterName = nameFor(profilesById, selected.requested_by, '—');
  const stateEntry = BOOKING_STATE[selected.status] ?? { state: 'dim', label: selected.status };

  // Wraps a mutation: guard against double-submits, surface thrown errors
  // into the local error line, and reload via onChanged() on success.
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  function onApprove() {
    void run(() => approveBooking(selected!.id, actorId));
  }

  function onCancel() {
    if (!window.confirm('Cancel this meeting?')) return;
    void run(() => cancelBooking(selected!.id, actorId));
  }

  function onDecline() {
    const note = window.prompt('Decline — optional note for the requester:');
    if (note === null) return; // user dismissed the prompt → abort
    void run(() => declineBooking(selected!.id, actorId, note));
  }

  function onChange() {
    const next = window.prompt('New purpose:', selected!.purpose);
    if (next === null) return; // abort
    if (!next.trim()) return; // ignore empty / whitespace-only purpose
    void run(() => changeBooking(selected!.id, actorId, { purpose: next.trim() }, 'Purpose updated'));
  }

  const isRequested = selected.status === 'requested';
  const isApproved = selected.status === 'approved';

  return (
    <div className="card px-5 py-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            {engagementLabel(selected.engagement_type)}
          </p>
          <p className="mt-1 text-[15px] font-bold leading-snug text-text">
            {selected.purpose}
          </p>
        </div>
        <StateBadge state={stateEntry.state} label={stateEntry.label} />
      </div>

      <dl className="mt-4 space-y-2.5">
        <Field label="When">
          <span className="text-[13px] font-semibold text-text">
            {format(parseISO(selected.start_at), 'EEE d MMM · HH:mm')} →{' '}
            {format(parseISO(selected.end_at), 'HH:mm')}
          </span>
        </Field>
        <Field label="Requester">
          <span className="text-[13px] text-text">{requesterName}</span>
        </Field>
        {selected.notes && (
          <Field label="Notes">
            <span className="text-[12.5px] leading-snug text-text-2">{selected.notes}</span>
          </Field>
        )}
        {selected.decision_note && (
          <Field label="Decision note">
            <span className="font-mono text-[11px] text-muted">{selected.decision_note}</span>
          </Field>
        )}
        {selected.confidential && (
          <div className="pt-0.5">
            <StateBadge state="high" label="confidential" />
          </div>
        )}
      </dl>

      {(isRequested || isApproved) && (
        <div className="mt-5 border-t border-border-soft pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {isRequested && (
              <button
                type="button"
                onClick={onApprove}
                disabled={busy}
                className="rounded-md bg-text px-3 py-1.5 text-[11.5px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busy ? '…' : 'Approve'}
              </button>
            )}
            {isRequested && (
              <button
                type="button"
                onClick={onDecline}
                disabled={busy}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked disabled:opacity-50"
              >
                Decline
              </button>
            )}
            <button
              type="button"
              onClick={() => setRescheduling((v) => !v)}
              disabled={busy}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              Reschedule
            </button>
            <button
              type="button"
              onClick={onChange}
              disabled={busy}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              Change
            </button>
            {isApproved && (
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked disabled:opacity-50"
              >
                Cancel
              </button>
            )}

            {/* Phase 2 placeholders — visual only, not wired. */}
            <button
              type="button"
              disabled
              title="Coming in Phase 2"
              className="rounded-md border border-border-soft bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-muted opacity-50"
            >
              Merge
            </button>
            <button
              type="button"
              disabled
              title="Coming in Phase 2"
              className="rounded-md border border-border-soft bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-muted opacity-50"
            >
              Block
            </button>
          </div>

          {rescheduling && (
            <RescheduleForm
              selected={selected}
              busy={busy}
              onCancel={() => setRescheduling(false)}
              onSubmit={(startIso, endIso) => {
                const oldLabel = format(parseISO(selected.start_at), 'd MMM HH:mm');
                const newLabel = format(parseISO(startIso), 'd MMM HH:mm');
                void run(async () => {
                  await rescheduleBooking(selected.id, actorId, startIso, endIso, oldLabel, newLabel);
                  setRescheduling(false);
                });
              }}
            />
          )}
        </div>
      )}

      {error && (
        <p className="mt-3 text-[12px] leading-snug text-status-blocked">{error}</p>
      )}
    </div>
  );
}

function RescheduleForm({
  selected,
  busy,
  onCancel,
  onSubmit,
}: {
  selected: Booking;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (startIso: string, endIso: string) => void;
}) {
  const [date, setDate] = useState(() => format(parseISO(selected.start_at), 'yyyy-MM-dd'));
  const [start, setStart] = useState(() => format(parseISO(selected.start_at), 'HH:mm'));
  const [end, setEnd] = useState(() => format(parseISO(selected.end_at), 'HH:mm'));
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!date || !start || !end) {
      setLocalError('Date, start, and end are required.');
      return;
    }
    const startIso = new Date(`${date}T${start}:00`).toISOString();
    const endIso = new Date(`${date}T${end}:00`).toISOString();
    if (new Date(endIso) <= new Date(startIso)) {
      setLocalError('End time must be after start time.');
      return;
    }
    setLocalError(null);
    onSubmit(startIso, endIso);
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-md border border-border bg-surface-2 px-3 py-3">
      <div>
        <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
          Date
        </label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-[12.5px] text-text focus:border-accent focus:outline-none"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
            Start
          </label>
          <input
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-[12.5px] text-text focus:border-accent focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
            End
          </label>
          <input
            type="time"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-2.5 py-2 text-[12.5px] text-text focus:border-accent focus:outline-none"
          />
        </div>
      </div>
      {localError && (
        <p className="text-[11.5px] leading-snug text-status-blocked">{localError}</p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-text px-3 py-1.5 text-[11.5px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busy ? '…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

function ActivityPanel({
  events,
  profilesById,
}: {
  events: BookingEvent[];
  profilesById: Map<string, ProfileLite>;
}) {
  // Sort defensively — caller order isn't guaranteed. Newest first.
  const ordered = [...events].sort(
    (a, b) => parseISO(b.created_at).getTime() - parseISO(a.created_at).getTime(),
  );

  return (
    <div className="card px-5 py-5">
      <h3 className="kicker mb-3">Activity</h3>
      {ordered.length === 0 ? (
        <p className="text-[12.5px] text-muted">No activity yet.</p>
      ) : (
        <ul className="space-y-2.5">
          {ordered.map((e) => {
            const actorName = nameFor(profilesById, e.actor_id, 'Someone');
            const verb = ACTION_VERB[e.action] ?? e.action;
            return (
              <li key={e.id} className="text-[12.5px] leading-snug text-text-2">
                <span className="text-text">{actorName}</span> {verb}
                {e.detail ? ` ${e.detail}` : ''}
                <span className="text-muted">
                  {' · '}
                  {format(parseISO(e.created_at), 'd MMM HH:mm')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
