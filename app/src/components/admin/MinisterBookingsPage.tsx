import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { StateBadge } from '../ui/StateBadge';
import { notifyMinisterBooking } from '../../lib/proposals';

type Booking = Tables<'minister_bookings'>;

interface ProfileLite {
  id: string;
  email: string;
  full_name: string | null;
}

/*
  Admin · minister-bookings manager queue.

  Only visible to users with manages_minister_calendar=true. Lists every
  pending booking with full detail (purpose + notes are visible here, vs
  the redacted minister_calendar_public view that everyone else sees) and
  exposes Approve / Decline / Cancel actions. RLS already does the
  capability check at the row level.
*/
export function MinisterBookingsPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <MinisterBookings />
      </div>
    </PageShell>
  );
}

function MinisterBookings() {
  const { can, session } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, ProfileLite>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Status values match the DB check constraint:
  //   ('requested', 'approved', 'declined', 'cancelled')
  // 'requested' is the row's default on insert — the queue defaults to
  // that filter so admins land on what they need to act on.
  const [filter, setFilter] = useState<'requested' | 'approved' | 'declined' | 'cancelled' | 'all'>(
    'requested',
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [bR, pR] = await Promise.all([
      supabase
        .from('minister_bookings')
        .select('*')
        .order('start_at', { ascending: false }),
      supabase.from('profiles').select('id, email, full_name'),
    ]);
    if (bR.error || pR.error) {
      setError(bR.error?.message ?? pR.error?.message ?? 'Failed to load.');
      setLoading(false);
      return;
    }
    setBookings(bR.data ?? []);
    setProfilesById(new Map((pR.data ?? []).map((p) => [p.id, p])));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(b: Booking, decision: 'approved' | 'declined') {
    if (busyId) return;
    const note = decision === 'declined'
      ? window.prompt(`Decline "${b.purpose}". Optional note for the requester:`) ?? ''
      : '';
    if (decision === 'declined' && note === null) return;
    setBusyId(b.id);
    setError(null);
    const { error: dbError } = await supabase
      .from('minister_bookings')
      .update({
        status: decision,
        decided_by: session.user.id,
        decided_at: new Date().toISOString(),
        decision_note: note.trim() || null,
      })
      .eq('id', b.id);
    setBusyId(null);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    void notifyMinisterBooking(b.id, 'decided');
    load();
  }

  async function cancel(b: Booking) {
    if (busyId) return;
    if (!window.confirm(`Cancel "${b.purpose}"?`)) return;
    setBusyId(b.id);
    setError(null);
    const { error: dbError } = await supabase
      .from('minister_bookings')
      .update({
        status: 'cancelled',
        decided_by: session.user.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', b.id);
    setBusyId(null);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    void notifyMinisterBooking(b.id, 'decided');
    load();
  }

  const visible = useMemo(
    () => (filter === 'all' ? bookings : bookings.filter((b) => b.status === filter)),
    [bookings, filter],
  );

  const counts = useMemo(() => {
    const map = { requested: 0, approved: 0, declined: 0, cancelled: 0, all: bookings.length };
    for (const b of bookings) {
      if (b.status === 'requested') map.requested++;
      else if (b.status === 'approved') map.approved++;
      else if (b.status === 'declined') map.declined++;
      else if (b.status === 'cancelled') map.cancelled++;
    }
    return map;
  }, [bookings]);

  if (!can.managesMinisterCalendar && !can.isSuperAdmin) {
    return (
      <div>
        <p className="text-[14px] text-text-2">Admin · Minister's bookings</p>
        <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
          Restricted
        </h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
          This queue is only for users with the <code className="font-mono">manages_minister_calendar</code> capability. A super-admin can toggle that on
          your profile from <a href="/admin/users" className="text-accent underline">User assignments</a>.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · Minister's bookings</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Meeting request queue
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Approve a request to publish it to the redacted calendar view. Decline to send the
            requester an optional reason. Cancellation pulls an approved booking back off the
            calendar.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="kicker text-muted transition-colors hover:text-accent"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <FilterChip active={filter === 'requested'} onClick={() => setFilter('requested')} label={`Pending · ${counts.requested}`} />
        <FilterChip active={filter === 'approved'}  onClick={() => setFilter('approved')}  label={`Approved · ${counts.approved}`} />
        <FilterChip active={filter === 'declined'}  onClick={() => setFilter('declined')}  label={`Declined · ${counts.declined}`} />
        <FilterChip active={filter === 'cancelled'} onClick={() => setFilter('cancelled')} label={`Cancelled · ${counts.cancelled}`} />
        <FilterChip active={filter === 'all'}       onClick={() => setFilter('all')}       label={`All · ${counts.all}`} />
      </div>

      <div className="card mt-8 overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[940px]">
            <div className="grid grid-cols-[1.4fr_2fr_1.4fr_1fr_180px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>When</div>
              <div>Purpose · Notes</div>
              <div>Requester</div>
              <div>Status</div>
              <div></div>
            </div>

            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : visible.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-muted">
                Nothing here.
              </div>
            ) : (
              visible.map((b) => {
                const requester = profilesById.get(b.requested_by);
                return (
                  <div
                    key={b.id}
                    className="grid grid-cols-[1.4fr_2fr_1.4fr_1fr_180px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
                  >
                    <div>
                      <p className="text-[13px] font-bold text-text">
                        {format(parseISO(b.start_at), 'EEE d MMM · HH:mm')} →{' '}
                        {format(parseISO(b.end_at), 'HH:mm')}
                      </p>
                      <p className="font-mono text-[10.5px] text-text-2">
                        Submitted {format(parseISO(b.created_at), 'd MMM, HH:mm')}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] text-text">{b.purpose}</p>
                      {b.notes && (
                        <p className="mt-0.5 text-[12px] leading-snug text-text-2">{b.notes}</p>
                      )}
                      {b.decision_note && (
                        <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                          Note: {b.decision_note}
                        </p>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-text">
                        {requester?.full_name ?? requester?.email ?? '—'}
                      </p>
                      {requester?.full_name && requester?.email && (
                        <p className="truncate font-mono text-[10.5px] text-text-2">
                          {requester.email}
                        </p>
                      )}
                    </div>
                    <BookingStatusBadge status={b.status} />
                    <div className="flex items-center justify-end gap-2">
                      {b.status === 'requested' && (
                        <>
                          <button
                            type="button"
                            onClick={() => decide(b, 'declined')}
                            disabled={busyId === b.id}
                            className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked disabled:opacity-50"
                          >
                            Decline
                          </button>
                          <button
                            type="button"
                            onClick={() => decide(b, 'approved')}
                            disabled={busyId === b.id}
                            className="rounded-md bg-text px-3 py-1.5 text-[11.5px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:opacity-50"
                          >
                            {busyId === b.id ? '…' : 'Approve'}
                          </button>
                        </>
                      )}
                      {b.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => cancel(b)}
                          disabled={busyId === b.id}
                          className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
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

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors ${
        active
          ? 'bg-text text-surface'
          : 'border border-border bg-surface text-text-2 hover:border-accent hover:text-accent'
      }`}
    >
      {label}
    </button>
  );
}
