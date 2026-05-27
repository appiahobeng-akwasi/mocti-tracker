import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  format,
  isBefore,
  parseISO,
  startOfDay,
  startOfMonth,
} from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { StateBadge } from '../ui/StateBadge';
import { notifyMinisterBooking } from '../../lib/proposals';

type Booking = Tables<'minister_bookings'>;

type PublicSlot = { id: string; startAt: string; endAt: string };

/*
  /minister — booking request page.

  Anyone signed in sees a 30-day strip with a "Free" / "Booked" tile per
  day, plus their own request queue with current status (pending /
  approved / declined / cancelled). Booked tiles for *other* people stay
  redacted — only start/end come through the minister_calendar_public
  view. The user's own approved booking shows the full row.

  Submit modal: pick a slot, write a purpose and optional notes, submit.
  The DB default stamps status='requested', requested_by=auth.uid().
*/
export function MinisterPage() {
  return (
    <PageShell active="minister">
      <div className="px-4 py-8 sm:px-8">
        <Minister />
      </div>
    </PageShell>
  );
}

function Minister() {
  const { session } = useAuth();
  const userId = session.user.id;

  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [preselectedDate, setPreselectedDate] = useState<string | null>(null);

  const horizonStart = useMemo(() => startOfDay(new Date()), []);
  const horizonEnd = useMemo(() => endOfMonth(addMonths(horizonStart, 1)), [horizonStart]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [slotsR, mineR] = await Promise.all([
      supabase
        .from('minister_calendar_public')
        .select('id, start_at, end_at')
        .gte('start_at', horizonStart.toISOString())
        .lte('start_at', horizonEnd.toISOString())
        .order('start_at'),
      supabase
        .from('minister_bookings')
        .select('*')
        .eq('requested_by', userId)
        .gte('start_at', horizonStart.toISOString())
        .order('start_at'),
    ]);
    if (slotsR.error || mineR.error) {
      setError(slotsR.error?.message ?? mineR.error?.message ?? 'Failed to load.');
      setLoading(false);
      return;
    }
    setSlots(
      (slotsR.data ?? [])
        .filter((r): r is { id: string; start_at: string; end_at: string } =>
          Boolean(r.id && r.start_at && r.end_at),
        )
        .map((r) => ({ id: r.id, startAt: r.start_at, endAt: r.end_at })),
    );
    setMyBookings(mineR.data ?? []);
    setLoading(false);
  }, [userId, horizonStart, horizonEnd]);

  useEffect(() => {
    load();
  }, [load]);

  // Per-day occupancy: array of 60 days from today.
  const dayCells = useMemo(() => {
    const cells: Array<{ date: Date; iso: string; slots: PublicSlot[] }> = [];
    for (let i = 0; i < 60; i++) {
      const date = addDays(horizonStart, i);
      const iso = format(date, 'yyyy-MM-dd');
      const onDay = slots.filter(
        (s) => format(parseISO(s.startAt), 'yyyy-MM-dd') === iso,
      );
      cells.push({ date, iso, slots: onDay });
    }
    return cells;
  }, [slots, horizonStart]);

  // Group by month for the header strip.
  const monthBuckets = useMemo(() => {
    const byMonth = new Map<string, Array<(typeof dayCells)[number]>>();
    for (const d of dayCells) {
      const key = format(d.date, 'yyyy-MM');
      const arr = byMonth.get(key) ?? [];
      arr.push(d);
      byMonth.set(key, arr);
    }
    return [...byMonth.entries()].map(([key, days]) => ({
      key,
      label: format(parseISO(`${key}-01`), 'MMMM yyyy'),
      days,
    }));
  }, [dayCells]);

  function openRequestModal(dateIso?: string) {
    setPreselectedDate(dateIso ?? null);
    setModalOpen(true);
  }

  async function cancelMine(b: Booking) {
    if (!window.confirm(`Cancel your meeting request "${b.purpose}"?`)) return;
    setError(null);
    const { error: dbError } = await supabase
      .from('minister_bookings')
      .update({ status: 'cancelled' })
      .eq('id', b.id);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    load();
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Ministerial diary</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Request a meeting with the Minister
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Booked slots are shown so you can pick a free time. The Minister's calendar manager
            approves or declines each request. You'll see your own queue below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openRequestModal()}
          className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2.5 text-[13px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90"
        >
          <PlusIcon />
          New request
        </button>
      </div>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      {/* Calendar strip */}
      <section className="mt-8">
        <h2 className="kicker mb-3">Next 60 days</h2>
        {loading ? (
          <div className="h-[180px] animate-pulse rounded-lg border border-border bg-surface" />
        ) : (
          <div className="space-y-6">
            {monthBuckets.map((m) => (
              <div key={m.key}>
                <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.1em] text-text-2">
                  {m.label}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  {m.days.map((d) => {
                    const isBooked = d.slots.length > 0;
                    const today = format(new Date(), 'yyyy-MM-dd') === d.iso;
                    const past = isBefore(d.date, startOfDay(new Date()));
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        disabled={past}
                        onClick={() => openRequestModal(d.iso)}
                        className={`group flex flex-col items-start gap-1 rounded-md border px-3 py-2.5 text-left transition-colors ${
                          past
                            ? 'cursor-not-allowed border-border-soft bg-surface-2 opacity-50'
                            : isBooked
                            ? 'border-status-at-risk/40 bg-status-at-risk/5 hover:border-status-at-risk'
                            : 'border-border bg-surface hover:border-accent hover:bg-accent/[0.03]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-2">
                            {format(d.date, 'EEE d')}
                          </span>
                          {today && (
                            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-accent">
                              Today
                            </span>
                          )}
                        </div>
                        <div className="flex w-full flex-col gap-1">
                          {isBooked ? (
                            d.slots.map((s) => (
                              <span
                                key={s.id}
                                className="rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-2"
                              >
                                {format(parseISO(s.startAt), 'HH:mm')}–{format(parseISO(s.endAt), 'HH:mm')}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-[10.5px] text-muted">Free</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My queue */}
      <section className="mt-12">
        <h2 className="kicker mb-3">My requests</h2>
        {myBookings.length === 0 ? (
          <p className="rounded-md border border-border bg-surface px-4 py-6 text-center text-[13px] text-muted">
            You haven't requested a meeting yet.
          </p>
        ) : (
          <div className="card overflow-hidden">
            <div className="grid grid-cols-[1.6fr_2fr_1fr_120px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>When</div>
              <div>Purpose</div>
              <div>Status</div>
              <div></div>
            </div>
            {myBookings.map((b) => (
              <div
                key={b.id}
                className="grid grid-cols-[1.6fr_2fr_1fr_120px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
              >
                <div>
                  <p className="text-[13px] font-bold text-text">
                    {format(parseISO(b.start_at), 'EEE d MMM · HH:mm')} →{' '}
                    {format(parseISO(b.end_at), 'HH:mm')}
                  </p>
                  <p className="font-mono text-[10.5px] text-text-2">
                    Requested {format(parseISO(b.created_at), 'd MMM, HH:mm')}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-text">{b.purpose}</p>
                  {b.notes && (
                    <p className="truncate font-mono text-[10.5px] text-text-2">{b.notes}</p>
                  )}
                </div>
                <BookingStatusBadge status={b.status} />
                <div className="flex items-center justify-end gap-2">
                  {(b.status === 'requested' || b.status === 'approved') && (
                    <button
                      type="button"
                      onClick={() => cancelMine(b)}
                      className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <RequestMeetingModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        defaultDate={preselectedDate}
        userId={userId}
        onSaved={() => {
          setModalOpen(false);
          load();
        }}
      />
    </div>
  );
}

function BookingStatusBadge({ status }: { status: string }) {
  const map: Record<string, { state: string; label: string }> = {
    requested: { state: 'at_risk', label: 'pending' },
    approved: { state: 'on_track', label: 'approved' },
    declined: { state: 'blocked', label: 'declined' },
    cancelled: { state: 'dim', label: 'cancelled' },
  };
  const entry = map[status] ?? { state: 'dim', label: status };
  return <StateBadge state={entry.state} label={entry.label} />;
}

function RequestMeetingModal({
  open,
  onClose,
  defaultDate,
  userId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  defaultDate: string | null;
  userId: string;
  onSaved: () => void;
}) {
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('10:30');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate ?? format(new Date(), 'yyyy-MM-dd'));
    setStartTime('10:00');
    setEndTime('10:30');
    setPurpose('');
    setNotes('');
    setError(null);
    setBusy(false);
  }, [open, defaultDate]);

  if (!open) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!date || !purpose.trim()) {
      setError('Date and purpose are required.');
      return;
    }
    const startIso = new Date(`${date}T${startTime}:00`).toISOString();
    const endIso = new Date(`${date}T${endTime}:00`).toISOString();
    if (new Date(endIso) <= new Date(startIso)) {
      setError('End time must be after start time.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: dbError } = await supabase
      .from('minister_bookings')
      .insert({
        start_at: startIso,
        end_at: endIso,
        purpose: purpose.trim(),
        notes: notes.trim() || null,
        requested_by: userId,
      })
      .select('id')
      .maybeSingle();
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    // Fire-and-forget: ping the managers + admins via Resend.
    if (data?.id) {
      void notifyMinisterBooking(data.id, 'submitted');
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative z-10 h-full w-full overflow-y-auto bg-surface shadow-2xl sm:w-[420px]">
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-[20px] font-extrabold tracking-[-0.01em] text-text">
            Request a meeting
          </h2>
          <p className="mt-1 text-[12.5px] text-text-2">
            The Minister's calendar manager will review and confirm.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Date *
            </label>
            <input
              type="date"
              value={date}
              required
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                Start
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                End
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Purpose *
            </label>
            <input
              type="text"
              value={purpose}
              required
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Brief on AI policy launch"
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Optional context, attendees, prep docs, etc."
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-md border border-border bg-surface px-4 py-2 text-[13px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-text px-4 py-2 text-[13px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Submitting…' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlusIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}
