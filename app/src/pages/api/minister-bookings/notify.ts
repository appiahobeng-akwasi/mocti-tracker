import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { format, parseISO } from 'date-fns';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

/*
  POST /api/minister-bookings/notify
    { "bookingId": "<uuid>",
      "kind": "submitted" | "decided" | "rescheduled" | "changed" | "merged" }

  Flows:

    submitted   → the requester just inserted a new minister_bookings row.
                  Email every profile with manages_minister_calendar=true
                  + every admin/super-admin so the queue gets attention.

    decided     → a manager just approved / declined / cancelled.
    rescheduled → a manager moved the meeting to a new time.
    changed     → a manager edited the meeting details.
    merged      → a manager merged the request into another meeting.

    The four requester-facing kinds email the requester and additionally
    post an in-app chat DM authored by the acting manager (the caller).

  Best-effort: silent dry-run without RESEND_API_KEY, failures are
  swallowed so the underlying mutation is never blocked. The chat DM runs
  even when RESEND_API_KEY is unset.
*/

export const prerender = false;

function siteUrl(): string {
  return import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function formatRange(startIso: string, endIso: string): string {
  const start = parseISO(startIso);
  const end = parseISO(endIso);
  return `${format(start, 'EEE d MMM yyyy · HH:mm')}–${format(end, 'HH:mm')}`;
}

export const POST: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'minister-bookings-notify', {
    windowSecs: 60,
    maxHits: 30,
  });
  if (limited) return limited;

  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return json({ ok: false, error: 'unauthorized' }, 401);

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnon = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnon) {
    return json({ ok: false, error: 'server misconfigured' }, 500);
  }

  const supabaseUser = createClient<Database>(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: userData } = await supabaseUser.auth.getUser(jwt);
  if (!userData.user) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { bookingId?: string; kind?: string };
  try {
    body = (await request.json()) as { bookingId?: string; kind?: string };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  const { bookingId, kind } = body;
  const ALLOWED = new Set(['submitted', 'decided', 'rescheduled', 'changed', 'merged']);
  if (!bookingId || !kind || !ALLOWED.has(kind)) {
    return json({ ok: false, error: 'missing bookingId or invalid kind' }, 400);
  }

  // Non-'submitted' kinds are manager actions (decided / rescheduled / changed
  // / merged) that notify the requester. Only a calendar manager may trigger
  // those — otherwise any authenticated user could spam a requester with false
  // "your meeting was approved/rescheduled" emails + DMs. 'submitted' stays
  // open so a requester can notify the managers of their own new request.
  if (kind !== 'submitted') {
    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('manages_minister_calendar')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (callerProfile?.manages_minister_calendar !== true) {
      return json({ ok: false, error: 'forbidden' }, 403);
    }
  }

  // Service-role read so we can also fetch requester + manager profiles.
  const bookingR = await supabaseAdmin
    .from('minister_bookings')
    .select('id, start_at, end_at, purpose, notes, status, decision_note, requested_by')
    .eq('id', bookingId)
    .maybeSingle();
  if (bookingR.error || !bookingR.data) {
    return json({ ok: false, error: bookingR.error?.message ?? 'booking not found' }, 404);
  }
  const booking = bookingR.data;
  const requesterR = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name')
    .eq('id', booking.requested_by)
    .maybeSingle();
  const requester = requesterR.data;
  const requesterName = requester?.full_name ?? requester?.email ?? 'A teammate';

  const resendKey = import.meta.env.RESEND_API_KEY;
  const from = import.meta.env.RESEND_FROM ?? 'tracker@trackerdelivery.delivery';

  let recipients: Array<{ id: string; email: string; full_name: string | null }> = [];

  if (kind === 'submitted') {
    // Notify everyone who can act on the queue: any profile with the
    // capability, plus admins/super-admins. Skip the requester themselves.
    const [capR, adminR] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name')
        .eq('manages_minister_calendar', true),
      supabaseAdmin
        .from('profiles')
        .select('id, email, full_name')
        .in('role', ['admin', 'super_admin']),
    ]);
    const seen = new Set<string>();
    for (const p of [...(capR.data ?? []), ...(adminR.data ?? [])]) {
      if (p.id === booking.requested_by) continue;
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      recipients.push(p);
    }
  } else {
    // decided → notify the requester
    if (requester) recipients = [requester];
  }

  const when = formatRange(booking.start_at, booking.end_at);

  // Chat DM to the requester, authored by the acting manager.
  // Only for requester-facing kinds and only if the caller isn't the requester.
  // Runs BEFORE the email dry-run short-circuit so chat still fires without a
  // RESEND_API_KEY. Best-effort: a chat failure must never block the action.
  if (kind !== 'submitted' && requester && userData.user.id !== requester.id) {
    try {
      const { data: channelId } = await supabaseUser.rpc('start_dm', { target_user_id: requester.id });
      if (channelId) {
        const line =
          kind === 'decided'     ? `Your meeting "${booking.purpose}" was ${booking.status}.`
        : kind === 'rescheduled' ? `Your meeting "${booking.purpose}" was rescheduled to ${when}.`
        : kind === 'changed'     ? `Your meeting "${booking.purpose}" was updated.`
        : /* merged */             `Your request "${booking.purpose}" was merged into another meeting.`;
        const note = booking.decision_note ? ` Note: ${booking.decision_note}` : '';
        await supabaseUser.from('chat_messages').insert({
          channel_id: channelId as string,
          sender_id: userData.user.id,
          body: `${line}${note}`,
          mentions: [],
        });
      }
    } catch { /* best-effort: chat failure must not block the action */ }
  }

  if (!resendKey || recipients.length === 0) {
    return json({
      ok: true,
      dryRun: !resendKey,
      recipients: recipients.length,
    });
  }

  const resend = new Resend(resendKey);

  let subject = '';
  let html = '';

  if (kind === 'submitted') {
    subject = `New meeting request: ${booking.purpose.slice(0, 80)}`;
    const url = `${siteUrl()}/admin/minister-bookings`;
    html = `
      <p style="font-family: sans-serif; line-height: 1.5;">
        <strong>${escapeHtml(requesterName)}</strong> just requested a meeting with the Minister.
      </p>
      <p style="font-family: sans-serif; line-height: 1.5;">
        <strong>When:</strong> ${escapeHtml(when)}<br />
        <strong>Purpose:</strong> ${escapeHtml(booking.purpose)}
        ${booking.notes ? `<br /><strong>Notes:</strong> ${escapeHtml(booking.notes)}` : ''}
      </p>
      <p style="font-family: sans-serif;">
        <a href="${url}" style="display:inline-block; padding: 8px 16px; background: #111; color: #fff; text-decoration: none; border-radius: 4px;">Open the queue →</a>
      </p>
      <p style="font-family: sans-serif; color: #777; font-size: 12px;">
        You're receiving this because you manage the Minister's calendar.
      </p>
    `;
  } else {
    // Requester-facing kinds: decided | rescheduled | changed | merged.
    const url = `${siteUrl()}/minister`;
    const shortPurpose = booking.purpose.slice(0, 60);
    let lead = '';
    switch (kind) {
      case 'rescheduled':
        subject = `Your meeting was rescheduled to ${when}: ${shortPurpose}`;
        lead = `Your meeting has been <strong>rescheduled to ${escapeHtml(when)}</strong>.`;
        break;
      case 'changed':
        subject = `Your meeting was updated: ${shortPurpose}`;
        lead = `Your meeting has been <strong>updated</strong>.`;
        break;
      case 'merged':
        subject = `Your request was merged into another meeting: ${shortPurpose}`;
        lead = `Your request has been <strong>merged into another meeting</strong>.`;
        break;
      default: {
        // decided → approved | declined | cancelled
        const statusLabel = booking.status;
        subject = `Your meeting request was ${statusLabel}: ${shortPurpose}`;
        lead = `Your meeting request has been <strong>${escapeHtml(statusLabel)}</strong>.`;
      }
    }
    html = `
      <p style="font-family: sans-serif; line-height: 1.5;">
        ${lead}
      </p>
      <p style="font-family: sans-serif; line-height: 1.5;">
        <strong>When:</strong> ${escapeHtml(when)}<br />
        <strong>Purpose:</strong> ${escapeHtml(booking.purpose)}
        ${booking.decision_note ? `<br /><strong>Manager's note:</strong> ${escapeHtml(booking.decision_note)}` : ''}
      </p>
      <p style="font-family: sans-serif;">
        <a href="${url}" style="display:inline-block; padding: 8px 16px; background: #111; color: #fff; text-decoration: none; border-radius: 4px;">View your queue →</a>
      </p>
    `;
  }

  await Promise.allSettled(
    recipients.map((r) =>
      resend.emails.send({
        from,
        to: r.email,
        subject,
        html,
      }),
    ),
  );

  return json({ ok: true, recipients: recipients.length });
};
