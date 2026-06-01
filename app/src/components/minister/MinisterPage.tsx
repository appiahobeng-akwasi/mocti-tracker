import { useCallback, useEffect, useMemo, useState } from 'react';
import { endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import { StateBadge } from '../ui/StateBadge';
import { DiaryCalendar, type DiaryEvent } from './DiaryCalendar';
import { ManagerRail } from './ManagerRail';
import { RequestMeetingModal } from './RequestMeetingModal';
import {
  type Booking,
  type BookingEvent,
  type DiaryBlock,
  engagementLabel,
  engagementColour,
  BOOKING_STATE,
} from '../../lib/minister/diary';

type ProfileLite = { full_name: string | null; email: string };

// Public (redacted) view rows — only start/end/type leak for other people's
// meetings. Confidential ones show as a grey "Reserved" block.
type PublicSlot = {
  id: string;
  start_at: string;
  end_at: string;
  confidential: boolean | null;
  engagement_type: string | null;
};

/*
  /minister — the unified, role-adaptive Minister's diary (MD10, the
  keystone). One page, two faces:

    • Calendar managers (manages_minister_calendar) and admins see the full
      diary — every requested/approved meeting rendered on a FullCalendar
      week grid, click-to-select, with the ManagerRail on the right for
      gatekeeper actions (approve / decline / reschedule / change / cancel)
      and a live activity log.

    • Everyone else sees the same calendar, but fed from the redacted
      minister_calendar_public view: other people's meetings show as a
      coloured block (or grey "Reserved" when confidential), never the
      purpose.

  Both audiences get the "+ Request meeting" modal and their own "My
  requests" queue below the calendar with status + Cancel, plus a
  "Can't make it" escalation on approved bookings.

  This component does the data fetching; DiaryCalendar / ManagerRail /
  RequestMeetingModal are presentation-only and fed from here. Realtime
  subscriptions on minister_bookings + minister_booking_events reload on
  any change.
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
  const { session, can } = useAuth();
  const userId = session.user.id;
  // Only the manages_minister_calendar capability gets the full diary +
  // gatekeeper rail. This matches the minister_bookings RLS exactly (gated on
  // manages_minister_calendar()), so an admin/super-admin WITHOUT the
  // capability never sees a rail whose Approve/Decline would fail RLS — they
  // self-grant the capability at /admin/users if they need it. Everyone else
  // sees the redacted public view.
  const isManager = can.managesMinisterCalendar;

  // Manager: full booking rows in the visible window. Non-manager: redacted
  // public-view slots in the window.
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [publicSlots, setPublicSlots] = useState<PublicSlot[]>([]);
  // Always: the signed-in user's own requests (any status, any time).
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  // Manager only: recent activity + a name lookup for the rail.
  const [events, setEvents] = useState<BookingEvent[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, ProfileLite>>(new Map());
  // Manager only: blocks (id → block) so the calendar can prefix grouped events.
  const [blocksById, setBlocksById] = useState<Map<string, DiaryBlock>>(new Map());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [preselectedDate, setPreselectedDate] = useState<string | null>(null);

  // Visible calendar range, driven by FullCalendar's datesSet. Defaults to
  // the current month until the calendar reports its first range.
  const defaultWindow = useMemo(() => {
    const now = new Date();
    return {
      startIso: startOfMonth(now).toISOString(),
      endIso: endOfMonth(now).toISOString(),
    };
  }, []);
  const [calWindow, setCalWindow] = useState(defaultWindow);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flaggedId, setFlaggedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    // Always load the user's own queue.
    const mineP = supabase
      .from('minister_bookings')
      .select('*')
      .eq('requested_by', userId)
      .order('start_at');

    if (isManager) {
      const [mineR, allR, profilesR, eventsR, blocksR] = await Promise.all([
        mineP,
        supabase
          .from('minister_bookings')
          .select('*')
          .gte('start_at', calWindow.startIso)
          .lte('start_at', calWindow.endIso)
          .order('start_at'),
        supabase.from('profiles').select('id, full_name, email'),
        supabase
          .from('minister_booking_events')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(40),
        // Small table — fetch all blocks; the booking.block_id is what gates rendering.
        supabase.from('minister_blocks').select('*'),
      ]);
      if (mineR.error || allR.error || profilesR.error || eventsR.error || blocksR.error) {
        setError(
          mineR.error?.message ??
            allR.error?.message ??
            profilesR.error?.message ??
            eventsR.error?.message ??
            blocksR.error?.message ??
            'Failed to load.',
        );
        setLoading(false);
        return;
      }
      setMyBookings(mineR.data ?? []);
      setBookings(allR.data ?? []);
      setProfilesById(
        new Map(
          (profilesR.data ?? []).map((p) => [
            p.id,
            { full_name: p.full_name, email: p.email },
          ]),
        ),
      );
      setEvents(eventsR.data ?? []);
      setBlocksById(new Map((blocksR.data ?? []).map((b) => [b.id, b])));
    } else {
      const [mineR, slotsR] = await Promise.all([
        mineP,
        supabase
          .from('minister_calendar_public')
          .select('*')
          .gte('start_at', calWindow.startIso)
          .lte('start_at', calWindow.endIso)
          .order('start_at'),
      ]);
      if (mineR.error || slotsR.error) {
        setError(mineR.error?.message ?? slotsR.error?.message ?? 'Failed to load.');
        setLoading(false);
        return;
      }
      setMyBookings(mineR.data ?? []);
      setPublicSlots(
        (slotsR.data ?? []).filter(
          (r): r is PublicSlot =>
            Boolean(r.id) && Boolean(r.start_at) && Boolean(r.end_at),
        ),
      );
    }
    setLoading(false);
  }, [userId, isManager, calWindow.startIso, calWindow.endIso]);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime — mirror home/realtime.ts. Any change to bookings or their
  // event log reloads the current view. Channel torn down on unmount.
  useEffect(() => {
    const channels: RealtimeChannel[] = [];
    channels.push(
      supabase
        .channel('minister:bookings')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'minister_bookings' },
          () => load(),
        )
        .subscribe(),
    );
    channels.push(
      supabase
        .channel('minister:booking_events')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'minister_booking_events' },
          () => load(),
        )
        .subscribe(),
    );
    return () => {
      for (const ch of channels) void supabase.removeChannel(ch);
    };
  }, [load]);

  // Map the visible rows into calendar events.
  const diaryEvents = useMemo<DiaryEvent[]>(() => {
    if (isManager) {
      return bookings
        .filter((b) => b.status === 'requested' || b.status === 'approved')
        .map((b) => {
          const confLock = b.confidential ? '🔒 ' : '';
          const label = engagementLabel(b.engagement_type);
          const purpose = (b.purpose ?? '').trim();
          let title = purpose ? `${confLock}${label} — ${purpose}` : `${confLock}${label}`;

          // Attendee count — canonical meeting (self) + every absorbed meeting.
          const absorbed = bookings.filter((other) => other.merged_into === b.id).length;
          if (absorbed > 0) title = `${title} · ${absorbed + 1} attendees`;

          // Block prefix + shared tint, so grouped meetings read as one programme.
          const block = b.block_id ? blocksById.get(b.block_id) : undefined;
          if (block) title = `▸ ${block.label} · ${title}`;

          return {
            id: b.id,
            title,
            start: b.start_at,
            end: b.end_at,
            colour: block ? '#475569' : engagementColour(b.engagement_type),
            editable: true,
          };
        });
    }
    return publicSlots.map((s) => ({
      id: s.id,
      title: s.confidential ? 'Reserved' : engagementLabel(s.engagement_type),
      start: s.start_at,
      end: s.end_at,
      colour: s.confidential ? '#94a3b8' : engagementColour(s.engagement_type),
      editable: false,
    }));
  }, [isManager, bookings, publicSlots, blocksById]);

  const selected = useMemo(
    () => bookings.find((b) => b.id === selectedId) ?? null,
    [bookings, selectedId],
  );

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

  // "Can't make it" — flag an approved booking the requester can no longer
  // attend. Mirrors notifyMinisterBooking's token-fetch + Bearer POST; the
  // API logs an event + DMs the deciding manager.
  async function cantMakeIt(b: Booking) {
    setError(null);
    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const token = sessionRes.session?.access_token;
      if (!token) {
        setError('Your session expired — please sign in again.');
        return;
      }
      const res = await fetch('/api/minister-bookings/cant-make-it', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bookingId: b.id }),
      });
      if (!res.ok) {
        setError("Couldn't flag this meeting. Please try again.");
        return;
      }
      setFlaggedId(b.id);
      load();
    } catch {
      setError("Couldn't flag this meeting. Please try again.");
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Ministerial diary</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            The Minister's diary
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            {isManager
              ? 'Every requested and confirmed engagement on one calendar. Click a meeting to approve, reschedule, or decline it. Your own requests are listed below.'
              : "Browse the Minister's calendar and request a meeting. Other people's engagements are shown so you can pick a free time; their details stay private. Your own requests are listed below."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openRequestModal()}
          className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2.5 text-[13px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90"
        >
          <PlusIcon />
          Request meeting
        </button>
      </div>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      {/* Calendar (+ manager rail) */}
      <section className="mt-8">
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="min-w-0 lg:flex-[1.7]">
            <DiaryCalendar
              events={diaryEvents}
              onSelectEvent={(id) => setSelectedId(id)}
              onDatesSet={(startIso, endIso) => setCalWindow({ startIso, endIso })}
            />
          </div>
          {isManager && (
            <div className="lg:flex-1">
              <ManagerRail
                selected={selected}
                events={events}
                bookings={bookings}
                actorId={userId}
                profilesById={profilesById}
                onChanged={load}
              />
            </div>
          )}
        </div>
      </section>

      {/* My queue */}
      <section className="mt-12">
        <h2 className="kicker mb-3">My requests</h2>
        {loading && myBookings.length === 0 ? (
          <div className="h-[120px] animate-pulse rounded-lg border border-border bg-surface" />
        ) : myBookings.length === 0 ? (
          <p className="rounded-md border border-border bg-surface px-4 py-6 text-center text-[13px] text-muted">
            You haven't requested a meeting yet.
          </p>
        ) : (
          <div className="card overflow-hidden">
            <div className="grid grid-cols-[1.6fr_2fr_1fr_160px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>When</div>
              <div>Purpose</div>
              <div>Status</div>
              <div></div>
            </div>
            {myBookings.map((b) => {
              const stateEntry = BOOKING_STATE[b.status] ?? { state: 'dim', label: b.status };
              return (
                <div
                  key={b.id}
                  className="grid grid-cols-[1.6fr_2fr_1fr_160px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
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
                  <StateBadge state={stateEntry.state} label={stateEntry.label} />
                  <div className="flex items-center justify-end gap-2">
                    {b.status === 'approved' &&
                      (flaggedId === b.id ? (
                        <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                          flagged
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => cantMakeIt(b)}
                          className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-at-risk hover:text-status-at-risk"
                        >
                          Can't make it
                        </button>
                      ))}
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
              );
            })}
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
