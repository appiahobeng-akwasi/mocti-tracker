import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { format, parseISO } from 'date-fns';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../lib/supabase-admin';
import { generateText } from '../../lib/gemini';
import { rateLimitOrReject } from '../../lib/rate-limit';
import type { Database } from '../../lib/database.types';

/*
  POST /api/notify-assignee  { "dayId": "<uuid>" }

  Called by RecognisedDayEditModal after an admin sets/changes the assignee
  on a recognised day. Loads the day + assignee profile, drafts a short
  brief with Gemini (falls back to a static template if no key), and emails
  it via Resend (falls back to dry-run if no key).

  The caller is authenticated with the Supabase user JWT in the
  Authorization header; we verify the caller is an admin before doing
  anything. The actual emailing uses the service role client.
*/

export const prerender = false;

const FORMAT_LABEL: Record<string, string> = {
  short_video: 'Short video',
  info_pack: 'Info pack',
  info_bubble: 'Info bubble',
  news_card: 'News card',
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function siteUrl(): string {
  return import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321';
}

export const POST: APIRoute = async ({ request }) => {
  // 0. Rate limit by IP — admin-only endpoint but a leaked admin token
  //    shouldn't fan out unlimited Resend + Gemini calls.
  const limited = await rateLimitOrReject(request, 'notify-assignee', {
    windowSecs: 60,
    maxHits: 20,
  });
  if (limited) return limited;

  // 1. Caller auth: require a valid Supabase session JWT for an admin user.
  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const publishableKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return json({ ok: false, error: 'server misconfigured' }, 500);
  }

  // Client scoped to the caller's session so RLS applies to is_admin checks.
  const userClient = createClient<Database>(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userResp } = await userClient.auth.getUser();
  if (!userResp.user) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }
  const { data: profile, error: profileErr } = await userClient
    .from('profiles')
    .select('role')
    .eq('id', userResp.user.id)
    .maybeSingle();
  if (profileErr || !profile || profile.role !== 'admin') {
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  // 2. Parse body.
  let body: { dayId?: string };
  try {
    body = (await request.json()) as { dayId?: string };
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400);
  }
  if (!body.dayId) {
    return json({ ok: false, error: 'dayId required' }, 400);
  }

  // 3. Load day + assignee profile (via service role so we don't fight RLS).
  const { data: day, error: dayErr } = await supabaseAdmin
    .from('recognised_days')
    .select('*')
    .eq('id', body.dayId)
    .maybeSingle();
  if (dayErr || !day) {
    console.error('[notify-assignee] day lookup failed', dayErr);
    return json({ ok: false, error: 'day not found' }, 404);
  }
  if (!day.assignee_id) {
    return json({ ok: false, error: 'no assignee on this day' }, 400);
  }

  const { data: assignee, error: assigneeErr } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name')
    .eq('id', day.assignee_id)
    .maybeSingle();
  if (assigneeErr || !assignee?.email) {
    console.error('[notify-assignee] assignee lookup failed', assigneeErr);
    return json({ ok: false, error: 'assignee not found' }, 404);
  }

  // 4. Compose the brief: Gemini-drafted paragraph if possible, then
  //    structured fields underneath.
  const dateLabel = format(parseISO(day.date), 'EEEE d MMMM yyyy');
  const formats = (day.product_formats ?? [])
    .map((f) => FORMAT_LABEL[f] ?? f)
    .join(', ');

  const aiBrief = await generateText({
    system:
      'You are a senior communications advisor at the Ministry of Communications, Technology and Innovation in Sierra Leone. Write short, action-oriented briefs for colleagues.',
    prompt: [
      `Write a 2-3 sentence assignment brief for ${assignee.full_name ?? assignee.email} ` +
        'in plain prose (no markdown, no lists). Tell them what to produce, the angle to take, and why this matters. ' +
        'Be concrete and warm. Do not include a greeting or sign-off; that is added by the email template.',
      '',
      `Recognised day: ${day.name}`,
      `Date: ${dateLabel}`,
      `Lead-time tier: ${day.lead_time_tier} · priority ${day.priority}`,
      `Production status: ${day.production_status}`,
      formats ? `Product formats requested: ${formats}` : '',
      day.messaging_angle ? `Suggested angle: ${day.messaging_angle}` : '',
      day.why_it_matters ? `Why it matters: ${day.why_it_matters}` : '',
      day.notes ? `Notes: ${day.notes}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    temperature: 0.6,
    maxOutputTokens: 320,
  });

  const briefParagraph =
    aiBrief ??
    [
      `You've been assigned ${day.name} on ${dateLabel}.`,
      day.messaging_angle
        ? `Suggested angle: ${day.messaging_angle}.`
        : '',
      day.why_it_matters
        ? `Why it matters: ${day.why_it_matters}.`
        : '',
      `Production target: ${day.production_status}, lead-time tier ${day.lead_time_tier}, priority ${day.priority}.`,
    ]
      .filter(Boolean)
      .join(' ');

  const deepLink = `${siteUrl()}/advocacy/day?id=${encodeURIComponent(day.id)}`;
  const subject = `MOCTI · You've been assigned: ${day.name}`;
  const html = renderHtml({
    assigneeName: assignee.full_name ?? assignee.email,
    dayName: day.name,
    dateLabel,
    briefParagraph,
    leadTimeTier: day.lead_time_tier,
    priority: day.priority,
    productionStatus: day.production_status,
    formats,
    deepLink,
  });
  const text = renderText({
    assigneeName: assignee.full_name ?? assignee.email,
    dayName: day.name,
    dateLabel,
    briefParagraph,
    leadTimeTier: day.lead_time_tier,
    priority: day.priority,
    productionStatus: day.production_status,
    formats,
    deepLink,
  });

  // 5. Send via Resend (or dry-run if not configured).
  const resendKey = import.meta.env.RESEND_API_KEY;
  const fromAddress = import.meta.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev';

  if (!resendKey) {
    await supabaseAdmin.from('alert_log').insert({
      user_id: assignee.id,
      alert_type: 'lead_time_warning',
      payload: {
        kind: 'assignment_brief',
        dayId: day.id,
        dayName: day.name,
        dryRun: true,
        subject,
        usedGemini: aiBrief !== null,
      },
    });
    return json({
      ok: true,
      dryRun: true,
      reason: 'RESEND_API_KEY not set; brief composed but not sent.',
      usedGemini: aiBrief !== null,
    });
  }

  const resend = new Resend(resendKey);
  const { error: sendErr } = await resend.emails.send({
    from: fromAddress,
    to: assignee.email,
    subject,
    html,
    text,
  });
  if (sendErr) {
    console.error('[notify-assignee] resend failed', sendErr);
    return json({ ok: false, error: 'email send failed' }, 500);
  }

  await supabaseAdmin.from('alert_log').insert({
    user_id: assignee.id,
    alert_type: 'lead_time_warning',
    payload: {
      kind: 'assignment_brief',
      dayId: day.id,
      dayName: day.name,
      subject,
      usedGemini: aiBrief !== null,
    },
  });

  return json({ ok: true, sent: 1, usedGemini: aiBrief !== null });
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// -----------------------------------------------------------------------------
// Email template
// -----------------------------------------------------------------------------

interface TemplateData {
  assigneeName: string;
  dayName: string;
  dateLabel: string;
  briefParagraph: string;
  leadTimeTier: string;
  priority: string;
  productionStatus: string;
  formats: string;
  deepLink: string;
}

function renderHtml(d: TemplateData): string {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Manrope',sans-serif;color:#1c2434;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4e7ef;border-radius:8px;overflow:hidden;">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #e4e7ef;background:#1b2a4e;color:#e8ecf4;">
          <p style="margin:0 0 4px;font-family:monospace;font-size:10.5px;letter-spacing:0.18em;text-transform:uppercase;color:#a3acc4;">MOCTI · Advocacy</p>
          <h1 style="margin:0;font-size:22px;font-weight:700;letter-spacing:-0.01em;">${escapeHtml(d.dayName)}</h1>
          <p style="margin:8px 0 0;font-size:13px;color:#a3acc4;">${escapeHtml(d.dateLabel)}</p>
        </td></tr>

        <tr><td style="padding:24px 28px 8px;">
          <p style="margin:0 0 12px;font-size:14px;color:#1c2434;">Hi ${escapeHtml(d.assigneeName.split(' ')[0])},</p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#1c2434;">${escapeHtml(d.briefParagraph)}</p>
        </td></tr>

        <tr><td style="padding:8px 28px 8px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">
            <tr>
              <td style="padding:10px 0;font-family:monospace;font-size:11px;letter-spacing:0.08em;color:#5b6478;text-transform:uppercase;width:40%;">Lead time</td>
              <td style="padding:10px 0;font-size:13px;color:#1c2434;">${escapeHtml(d.leadTimeTier)} · ${escapeHtml(d.priority)} priority</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-top:1px solid #eef0f5;font-family:monospace;font-size:11px;letter-spacing:0.08em;color:#5b6478;text-transform:uppercase;">Production status</td>
              <td style="padding:10px 0;border-top:1px solid #eef0f5;font-size:13px;color:#1c2434;">${escapeHtml(d.productionStatus)}</td>
            </tr>
            ${d.formats ? `<tr>
              <td style="padding:10px 0;border-top:1px solid #eef0f5;font-family:monospace;font-size:11px;letter-spacing:0.08em;color:#5b6478;text-transform:uppercase;">Formats</td>
              <td style="padding:10px 0;border-top:1px solid #eef0f5;font-size:13px;color:#1c2434;">${escapeHtml(d.formats)}</td>
            </tr>` : ''}
          </table>
        </td></tr>

        <tr><td style="padding:20px 28px 28px;">
          <a href="${escapeHtml(d.deepLink)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:13.5px;">Open in tracker</a>
        </td></tr>

        <tr><td style="padding:14px 28px;border-top:1px solid #e4e7ef;background:#f0f3f9;font-family:monospace;font-size:11px;color:#8d97ac;">
          You're receiving this because you were assigned to the recognised day above. Reply directly with questions.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function renderText(d: TemplateData): string {
  const lines = [
    `MOCTI · Advocacy assignment`,
    `${d.dayName} — ${d.dateLabel}`,
    '',
    `Hi ${d.assigneeName.split(' ')[0]},`,
    '',
    d.briefParagraph,
    '',
    `Lead time:        ${d.leadTimeTier} · ${d.priority} priority`,
    `Production status: ${d.productionStatus}`,
  ];
  if (d.formats) lines.push(`Formats:          ${d.formats}`);
  lines.push('', `Open in tracker: ${d.deepLink}`);
  return lines.join('\n');
}
