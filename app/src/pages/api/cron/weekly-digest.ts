import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { addDays, format, parseISO } from 'date-fns';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import type { Tables } from '../../../lib/database.types';

/*
  Weekly digest cron. Brief sections 5 and 8.

  - Vercel cron pings GET /api/cron/weekly-digest every Monday at 07:00 UTC
    (see app/vercel.json).
  - Vercel attaches Authorization: Bearer <CRON_SECRET> so we can confirm
    the call really came from the platform.
  - The endpoint queries Supabase for:
      * recognised days in the next 14 days
      * principal moments in the next 21 days
      * workstreams at_risk or blocked across the four pillars
  - It composes a single HTML+text payload and sends one email per admin
    profile via Resend, writing a row into alert_log for each.

  Local testing: hit the endpoint with the right Authorization header. The
  endpoint is also reachable in dev via `pnpm dev` because Astro server
  mode runs all API routes through Vite.
*/

export const prerender = false;

type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;
type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;
type Profile = Tables<'profiles'>;

const STATUS_LABEL: Record<string, string> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  blocked: 'Blocked',
  done: 'Done',
};

const FORMAT_LABEL: Record<string, string> = {
  short_video: 'Short video',
  info_pack: 'Info pack',
  info_bubble: 'Info bubble',
  news_card: 'News card',
};

function requireCronAuth(request: Request): boolean {
  const expected = import.meta.env.CRON_SECRET;
  if (!expected) {
    // No secret configured: only allow on localhost (dev convenience).
    const host = request.headers.get('host') ?? '';
    return host.startsWith('localhost') || host.startsWith('127.0.0.1');
  }
  const header = request.headers.get('authorization') ?? '';
  return header === `Bearer ${expected}`;
}

export const GET: APIRoute = async ({ request }) => {
  if (!requireCronAuth(request)) {
    return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }

  const today = new Date();
  const todayIso = format(today, 'yyyy-MM-dd');
  const plus14 = format(addDays(today, 14), 'yyyy-MM-dd');
  const plus21 = format(addDays(today, 21), 'yyyy-MM-dd');

  const [daysR, momentsR, atRiskR, pillarsR, adminsR] = await Promise.all([
    supabaseAdmin
      .from('recognised_days')
      .select('*')
      .gte('date', todayIso)
      .lte('date', plus14)
      .order('date'),
    supabaseAdmin
      .from('principal_moments')
      .select('*')
      .gte('date', todayIso)
      .lte('date', plus21)
      .order('date'),
    supabaseAdmin
      .from('workstreams')
      .select('*')
      .in('status', ['at_risk', 'blocked'])
      .order('pillar_id')
      .order('sort_order'),
    supabaseAdmin.from('pillars').select('*').order('id'),
    supabaseAdmin
      .from('profiles')
      .select('id,email,full_name,role')
      .eq('role', 'admin'),
  ]);

  const firstError =
    daysR.error ?? momentsR.error ?? atRiskR.error ?? pillarsR.error ?? adminsR.error;
  if (firstError) {
    return new Response(JSON.stringify({ ok: false, error: firstError.message }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  const data = {
    today: todayIso,
    weekOf: format(today, 'd MMMM yyyy'),
    days: daysR.data ?? [],
    moments: momentsR.data ?? [],
    needAttention: atRiskR.data ?? [],
    pillars: pillarsR.data ?? [],
    admins: (adminsR.data ?? []) as Profile[],
  };

  const subject = `MOCTI Advocacy Week of ${data.weekOf}`;
  const html = renderHtml(data);
  const text = renderText(data);

  const resendKey = import.meta.env.RESEND_API_KEY;
  const fromAddress = import.meta.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev';

  // If the Resend key is not configured (e.g. during local development),
  // return the payload so the operator can eyeball it without sending mail.
  if (!resendKey) {
    return new Response(
      JSON.stringify({
        ok: true,
        dryRun: true,
        reason: 'RESEND_API_KEY is not set; email was composed but not sent.',
        subject,
        recipients: data.admins.map((a) => a.email),
        textPreview: text,
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  }

  if (data.admins.length === 0) {
    return new Response(
      JSON.stringify({
        ok: true,
        sent: 0,
        reason: 'No admin recipients in public.profiles.',
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  }

  const resend = new Resend(resendKey);
  const sentTo: string[] = [];
  const errors: { email: string; error: string }[] = [];

  for (const admin of data.admins) {
    if (!admin.email) continue;
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: admin.email,
      subject,
      html,
      text,
    });
    if (error) {
      errors.push({ email: admin.email, error: error.message ?? String(error) });
      continue;
    }
    sentTo.push(admin.email);
    await supabaseAdmin.from('alert_log').insert({
      user_id: admin.id,
      alert_type: 'weekly_digest',
      payload: {
        subject,
        weekOf: data.weekOf,
        counts: {
          days: data.days.length,
          moments: data.moments.length,
          needAttention: data.needAttention.length,
        },
      },
    });
  }

  return new Response(
    JSON.stringify({ ok: true, sent: sentTo.length, sentTo, errors }),
    { headers: { 'content-type': 'application/json' } },
  );
};

// -----------------------------------------------------------------------------
// Email rendering
// -----------------------------------------------------------------------------

interface DigestData {
  today: string;
  weekOf: string;
  days: RecognisedDay[];
  moments: PrincipalMoment[];
  needAttention: Workstream[];
  pillars: Pillar[];
  admins: Profile[];
}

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

function renderHtml(d: DigestData): string {
  const site = siteUrl();
  const dayRows = d.days
    .map((day) => {
      const formats = (day.product_formats ?? [])
        .map((f) => escapeHtml(FORMAT_LABEL[f] ?? f))
        .join(' · ');
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #eef0f5;vertical-align:top;width:96px;font-family:monospace;font-size:12px;color:#5b6478;">
            ${escapeHtml(format(parseISO(day.date), 'EEE d MMM').toUpperCase())}
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #eef0f5;">
            <a href="${site}/advocacy/day?id=${encodeURIComponent(day.id)}" style="color:#1c2434;font-weight:600;text-decoration:none;">
              ${escapeHtml(day.name)}
            </a>
            <div style="margin-top:4px;font-size:12px;color:#5b6478;">
              <span style="text-transform:uppercase;font-family:monospace;font-size:10.5px;letter-spacing:0.08em;color:#8d97ac;">
                ${escapeHtml(day.lead_time_tier)} tier · ${escapeHtml(day.priority)} priority
              </span>
              ${formats ? `<br/><span style="color:#5b6478;">${formats}</span>` : ''}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  const momentRows = d.moments
    .map(
      (m) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #eef0f5;vertical-align:top;width:96px;font-family:monospace;font-size:12px;color:#5b6478;">
            ${escapeHtml(format(parseISO(m.date), 'EEE d MMM').toUpperCase())}
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #eef0f5;">
            <a href="${site}/advocacy/moment?id=${encodeURIComponent(m.id)}" style="color:#1c2434;font-weight:600;text-decoration:none;">
              ${escapeHtml(m.principal)} · ${escapeHtml(m.event_name)}
            </a>
            ${m.location ? `<div style="margin-top:4px;font-size:12px;color:#5b6478;">${escapeHtml(m.location)}</div>` : ''}
          </td>
        </tr>`,
    )
    .join('');

  const pillarById = new Map(d.pillars.map((p) => [p.id, p]));
  const attentionRows = d.needAttention
    .map((w) => {
      const pillar = pillarById.get(w.pillar_id);
      const color = w.status === 'blocked' ? '#ef4444' : '#f59e0b';
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #eef0f5;vertical-align:top;">
            <span style="display:inline-block;padding:2px 6px;border-radius:3px;background:${color}1a;color:${color};font-family:monospace;font-size:9.5px;letter-spacing:0.08em;text-transform:uppercase;">
              ${escapeHtml(STATUS_LABEL[w.status] ?? w.status)}
            </span>
            <div style="margin-top:6px;color:#1c2434;font-weight:600;">${escapeHtml(w.title)}</div>
            <div style="margin-top:4px;font-size:12px;color:#5b6478;">
              ${escapeHtml(pillar?.num ?? '')} ${escapeHtml(pillar?.name ?? '')} · owner ${escapeHtml(w.owner ?? 'TBC')}
            </div>
          </td>
        </tr>`;
    })
    .join('');

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Manrope',sans-serif;color:#1c2434;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4e7ef;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px;border-bottom:1px solid #e4e7ef;background:#1b2a4e;color:#e8ecf4;">
              <p style="margin:0 0 4px;font-family:monospace;font-size:10.5px;letter-spacing:0.18em;text-transform:uppercase;color:#a3acc4;">MOCTI · Sierra Leone</p>
              <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.01em;">Advocacy Week of ${escapeHtml(d.weekOf)}</h1>
            </td>
          </tr>

          <tr><td style="padding:24px 28px 0;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Recognised days · next 14 days</h2>
            ${dayRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${dayRows}</table>` : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">Nothing on the calendar in the next 14 days.</p>`}
          </td></tr>

          <tr><td style="padding:24px 28px 0;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Principal moments · next 21 days</h2>
            ${momentRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${momentRows}</table>` : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">No principal speech moments in the next 21 days.</p>`}
          </td></tr>

          <tr><td style="padding:24px 28px;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Workstreams needing attention</h2>
            ${attentionRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${attentionRows}</table>` : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">No workstreams flagged as at risk or blocked. Nice.</p>`}
          </td></tr>

          <tr><td style="padding:8px 28px 24px;">
            <a href="${site}/tracker" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:13.5px;margin-right:8px;">Open tracker</a>
            <a href="${site}/advocacy/calendar" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#ffffff;border:1px solid #e4e7ef;color:#1c2434;text-decoration:none;font-weight:600;font-size:13.5px;">Open calendar</a>
          </td></tr>

          <tr><td style="padding:14px 28px;border-top:1px solid #e4e7ef;background:#f0f3f9;font-family:monospace;font-size:11px;color:#8d97ac;">
            Weekly digest · sent every Monday 07:00 Africa/Freetown.
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body></html>`;
}

function renderText(d: DigestData): string {
  const site = siteUrl();
  const lines: string[] = [];
  lines.push(`MOCTI Advocacy · Week of ${d.weekOf}`);
  lines.push('');

  lines.push('RECOGNISED DAYS · next 14 days');
  if (d.days.length === 0) {
    lines.push('  (none)');
  } else {
    for (const day of d.days) {
      const dateLabel = format(parseISO(day.date), 'EEE d MMM').toUpperCase();
      const formats = (day.product_formats ?? [])
        .map((f) => FORMAT_LABEL[f] ?? f)
        .join(', ');
      lines.push(`  ${dateLabel}  ${day.name}`);
      lines.push(
        `    ${day.lead_time_tier} tier · ${day.priority} priority${formats ? ` · ${formats}` : ''}`,
      );
      lines.push(`    ${site}/advocacy/day?id=${day.id}`);
    }
  }
  lines.push('');

  lines.push('PRINCIPAL MOMENTS · next 21 days');
  if (d.moments.length === 0) {
    lines.push('  (none)');
  } else {
    for (const m of d.moments) {
      const dateLabel = format(parseISO(m.date), 'EEE d MMM').toUpperCase();
      lines.push(`  ${dateLabel}  ${m.principal} · ${m.event_name}`);
      if (m.location) lines.push(`    ${m.location}`);
      lines.push(`    ${site}/advocacy/moment?id=${m.id}`);
    }
  }
  lines.push('');

  lines.push('WORKSTREAMS NEEDING ATTENTION');
  if (d.needAttention.length === 0) {
    lines.push('  (none, nice)');
  } else {
    const pillarById = new Map(d.pillars.map((p) => [p.id, p]));
    for (const w of d.needAttention) {
      const pillar = pillarById.get(w.pillar_id);
      lines.push(
        `  [${STATUS_LABEL[w.status] ?? w.status}] ${w.title}  (${pillar?.num ?? ''} ${pillar?.name ?? ''}, owner ${w.owner ?? 'TBC'})`,
      );
    }
  }
  lines.push('');

  lines.push(`Tracker:  ${site}/tracker`);
  lines.push(`Calendar: ${site}/advocacy/calendar`);
  return lines.join('\n');
}
