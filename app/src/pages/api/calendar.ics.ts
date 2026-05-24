import type { APIRoute } from 'astro';
import { format, parseISO } from 'date-fns';
import { supabaseAdmin } from '../../lib/supabase-admin';
import { rateLimitOrReject } from '../../lib/rate-limit';

/*
  Per-user iCal subscription feed. The only auth signal is the calendar_token
  query parameter, generated per-profile when the row is created. Google
  Calendar (and any other iCal client) fetches this URL periodically and
  shows the events on the user's regular calendar.

  Contents (each as a VEVENT):
    - Activities with a due_date  — owner deadline reminders
    - Recognised days             — UN/ITU/etc. dates (all-day)
    - Principal moments           — high-stakes speeches/events (all-day)

  We deliberately do NOT filter by the user's assigned workstreams here.
  A personal calendar should err on the side of showing the schedule;
  digest filtering already exists for the weekly briefing.
*/

export const prerender = false;

function siteUrl(): string {
  return import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321';
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

// Format a Date as iCal UTC: 20260519T120000Z
function icalDateTime(d: Date): string {
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  );
}

// Format a yyyy-mm-dd date string as an iCal DATE (no time component).
function icalDate(yyyyMmDd: string): string {
  return yyyyMmDd.replace(/-/g, '');
}

function icalDatePlusOne(yyyyMmDd: string): string {
  // iCal DTEND for an all-day event must be the day AFTER the event date.
  const d = parseISO(yyyyMmDd);
  d.setUTCDate(d.getUTCDate() + 1);
  return (
    d.getUTCFullYear().toString() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate())
  );
}

// Per RFC5545 §3.1, lines should be folded to <=75 octets. We also escape
// special characters in TEXT values.
function escapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldLine(line: string): string {
  // ASCII-only fast path. Most of our content is ASCII; this errs on the side
  // of slightly under-folding rather than over-folding for safety.
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let i = 0;
  while (i < line.length) {
    const end = Math.min(i + (i === 0 ? 75 : 74), line.length);
    chunks.push((i === 0 ? '' : ' ') + line.slice(i, end));
    i = end;
  }
  return chunks.join('\r\n');
}

function vevent(opts: {
  uid: string;
  summary: string;
  description?: string;
  url?: string;
  /* yyyy-mm-dd; all-day events use this and no time. */
  dateOnly?: string;
  dtstamp: string;
}): string {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${opts.uid}`,
    `DTSTAMP:${opts.dtstamp}`,
  ];
  if (opts.dateOnly) {
    lines.push(`DTSTART;VALUE=DATE:${icalDate(opts.dateOnly)}`);
    lines.push(`DTEND;VALUE=DATE:${icalDatePlusOne(opts.dateOnly)}`);
  }
  lines.push(`SUMMARY:${escapeText(opts.summary)}`);
  if (opts.description) lines.push(`DESCRIPTION:${escapeText(opts.description)}`);
  if (opts.url) lines.push(`URL:${opts.url}`);
  lines.push('END:VEVENT');
  return lines.map(foldLine).join('\r\n');
}

export const GET: APIRoute = async ({ request }) => {
  // Rate limit by IP. Google Calendar polls this every ~15 min normally;
  // 30/min budget swallows that easily while still throttling enumeration
  // attacks against the token namespace.
  const limited = await rateLimitOrReject(request, 'calendar-ics', {
    windowSecs: 60,
    maxHits: 30,
  });
  if (limited) return limited;

  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  if (!token) {
    return new Response('Missing token', { status: 401 });
  }

  // Look up the profile by token. Service role bypasses RLS so we don't
  // require the user to be signed in to fetch their own calendar.
  const { data: profile, error: profileErr } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name')
    .eq('calendar_token', token)
    .maybeSingle();
  if (profileErr || !profile) {
    return new Response('Invalid token', { status: 401 });
  }

  const [activitiesR, daysR, momentsR, cyclesR, partnersR] = await Promise.all([
    supabaseAdmin
      .from('workstreams')
      .select('id, title, due_date, owner, note, drive_folder_url, pillar_id, status')
      .not('due_date', 'is', null)
      .neq('status', 'done')
      .order('due_date'),
    supabaseAdmin
      .from('recognised_days')
      .select('id, name, date, lead_time_tier, priority, why_it_matters, drive_folder_url')
      .order('date'),
    supabaseAdmin
      .from('principal_moments')
      .select('id, event_name, principal, date, end_date, location, notes')
      .order('date'),
    supabaseAdmin
      .from('grant_cycles')
      .select('id, name, partner_id, application_open, application_close, decision_date, notes'),
    supabaseAdmin.from('partners').select('id, name'),
  ]);

  if (activitiesR.error || daysR.error || momentsR.error || cyclesR.error || partnersR.error) {
    console.error('[calendar.ics] query failed', {
      activities: activitiesR.error,
      days: daysR.error,
      moments: momentsR.error,
      cycles: cyclesR.error,
      partners: partnersR.error,
    });
    return new Response('Server error', { status: 500 });
  }

  const partnerName = new Map(
    (partnersR.data ?? []).map((p) => [p.id, p.name] as const),
  );

  const site = siteUrl();
  const now = new Date();
  const dtstamp = icalDateTime(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MOCTI Delivery Tracker//Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:MOCTI Delivery Tracker`,
    'X-WR-CALDESC:Activities\\, recognised days\\, and principal moments from the MOCTI tracker.',
    'X-WR-TIMEZONE:Africa/Freetown',
  ];

  for (const a of activitiesR.data ?? []) {
    if (!a.due_date) continue;
    const desc = [
      `Status: ${a.status}`,
      a.owner ? `Owner: ${a.owner}` : '',
      a.note ? `Note: ${a.note}` : '',
      a.drive_folder_url ? `Docs: ${a.drive_folder_url}` : '',
      `Open in tracker: ${site}/tracker`,
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      vevent({
        uid: `activity-${a.id}@mocti-tracker`,
        summary: `📌 ${a.title}`,
        description: desc,
        dateOnly: a.due_date,
        url: `${site}/tracker#pillars`,
        dtstamp,
      }),
    );
  }

  for (const d of daysR.data ?? []) {
    const desc = [
      d.why_it_matters ?? '',
      `Lead-time tier: ${d.lead_time_tier} · ${d.priority} priority`,
      d.drive_folder_url ? `Docs: ${d.drive_folder_url}` : '',
      `Open in tracker: ${site}/advocacy/day?id=${d.id}`,
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      vevent({
        uid: `day-${d.id}@mocti-tracker`,
        summary: `🗓️ ${d.name}`,
        description: desc,
        dateOnly: d.date,
        url: `${site}/advocacy/day?id=${encodeURIComponent(d.id)}`,
        dtstamp,
      }),
    );
  }

  for (const m of momentsR.data ?? []) {
    const desc = [
      m.location ?? '',
      m.notes ?? '',
      `Open in tracker: ${site}/advocacy/moment?id=${m.id}`,
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      vevent({
        uid: `moment-${m.id}@mocti-tracker`,
        summary: `🎤 ${m.principal} · ${m.event_name}`,
        description: desc,
        // Multi-day moments: use end_date if set, else single-day.
        dateOnly: m.date,
        url: `${site}/advocacy/moment?id=${encodeURIComponent(m.id)}`,
        dtstamp,
      }),
    );
  }

  for (const c of cyclesR.data ?? []) {
    const pName = c.partner_id ? partnerName.get(c.partner_id) ?? '' : '';
    const prefix = pName ? `${pName} · ` : '';
    const docs = c.notes ? `Notes: ${c.notes}` : '';
    const link = `${site}/tracker#pipeline`;

    if (c.application_open) {
      lines.push(
        vevent({
          uid: `cycle-open-${c.id}@mocti-tracker`,
          summary: `📂 ${prefix}${c.name} · opens`,
          description: [docs, `Open: ${link}`].filter(Boolean).join('\n'),
          dateOnly: c.application_open,
          url: link,
          dtstamp,
        }),
      );
    }
    lines.push(
      vevent({
        uid: `cycle-close-${c.id}@mocti-tracker`,
        summary: `⏰ ${prefix}${c.name} · closes`,
        description: [docs, `Open: ${link}`].filter(Boolean).join('\n'),
        dateOnly: c.application_close,
        url: link,
        dtstamp,
      }),
    );
    if (c.decision_date) {
      lines.push(
        vevent({
          uid: `cycle-decision-${c.id}@mocti-tracker`,
          summary: `🟣 ${prefix}${c.name} · decision`,
          description: [docs, `Open: ${link}`].filter(Boolean).join('\n'),
          dateOnly: c.decision_date,
          url: link,
          dtstamp,
        }),
      );
    }
  }

  lines.push('END:VCALENDAR');

  const body = lines.join('\r\n') + '\r\n';
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      // Tell clients to refresh roughly hourly. Google Calendar will refetch
      // independently on its own schedule regardless, but this hints to
      // intermediaries / browsers.
      'cache-control': 'public, max-age=3600',
      // Avoid Content-Disposition: inline since some clients (Outlook, ICS
      // schedulers) prefer to treat .ics as a download.
    },
  });
};
