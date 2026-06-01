import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

export const prerender = false;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'minister-cant-make-it', { windowSecs: 60, maxHits: 20 });
  if (limited) return limited;
  const jwt = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!jwt) return json({ ok: false, error: 'unauthorized' }, 401);
  const url = import.meta.env.PUBLIC_SUPABASE_URL, anon = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return json({ ok: false, error: 'server misconfigured' }, 500);
  const userClient = createClient<Database>(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: u } = await userClient.auth.getUser(jwt);
  if (!u.user) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { bookingId?: string };
  try { body = await request.json(); } catch { return json({ ok: false, error: 'bad body' }, 400); }
  if (!body.bookingId) return json({ ok: false, error: 'missing bookingId' }, 400);

  const { data: b } = await supabaseAdmin.from('minister_bookings')
    .select('id, purpose, requested_by, decided_by, status').eq('id', body.bookingId).maybeSingle();
  if (!b || b.requested_by !== u.user.id) return json({ ok: false, error: 'not found' }, 404);
  // "Can't make it" only applies to a confirmed meeting — not a pending,
  // declined, cancelled, or merged one.
  if (b.status !== 'approved') return json({ ok: false, error: 'only approved meetings can be flagged' }, 400);

  await supabaseAdmin.from('minister_booking_events').insert({
    booking_id: b.id, actor_id: u.user.id, action: 'noted',
    detail: 'Requester flagged they cannot make the new time.',
  });
  // DM the manager who last acted, authored by the requester.
  if (b.decided_by) {
    try {
      const { data: ch } = await userClient.rpc('start_dm', { target_user_id: b.decided_by });
      if (ch) await userClient.from('chat_messages').insert({
        channel_id: ch as string, sender_id: u.user.id, mentions: [],
        body: `I can't make the rescheduled time for "${b.purpose}".`,
      });
    } catch { /* best-effort */ }
  }
  return json({ ok: true });
};
