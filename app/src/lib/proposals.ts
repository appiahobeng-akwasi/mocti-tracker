import { supabase } from './supabase';

/*
  Shared helper for the CRUD modals that toggle into proposal mode.
  After a successful draft insert they call this with the table name +
  fresh record id; it pings /api/proposals/notify which emails the
  pillar's publishers via Resend.

  Fire-and-forget — the draft is already saved by the time we call this.
  Failures are silent (the queue is the canonical source of truth, the
  email is a courtesy).
*/

export type ProposableTable =
  | 'workstreams'
  | 'pipeline_engagements'
  | 'partners'
  | 'recognised_days'
  | 'principal_moments'
  | 'comms_messages'
  | 'outcomes'
  | 'risks'
  | 'decisions'
  | 'weekly_highlights';

export async function notifyProposers(table: ProposableTable, recordId: string): Promise<void> {
  try {
    const { data: sessionRes } = await supabase.auth.getSession();
    const token = sessionRes.session?.access_token;
    if (!token) return;
    await fetch('/api/proposals/notify', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ table, recordId }),
    });
  } catch {
    // best-effort: the draft is already saved
  }
}

/*
  Companion helper for minister_bookings. Two kinds:
    - 'submitted' — emails the calendar managers + admins
    - 'decided'   — emails the requester with the new status
*/
export async function notifyMinisterBooking(
  bookingId: string,
  kind: 'submitted' | 'decided' | 'rescheduled' | 'changed' | 'merged',
): Promise<void> {
  try {
    const { data: sessionRes } = await supabase.auth.getSession();
    const token = sessionRes.session?.access_token;
    if (!token) return;
    await fetch('/api/minister-bookings/notify', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ bookingId, kind }),
    });
  } catch {
    // best-effort: the booking is already saved
  }
}
