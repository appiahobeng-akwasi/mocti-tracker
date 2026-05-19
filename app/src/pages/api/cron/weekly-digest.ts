import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { addDays, format, parseISO } from 'date-fns';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { generateText } from '../../../lib/gemini';
import type { Tables } from '../../../lib/database.types';

/*
  Weekly digest cron. Brief sections 5 and 8.

  - Vercel cron pings GET /api/cron/weekly-digest every Monday at 07:00 UTC
    (see app/vercel.json).
  - Vercel attaches Authorization: Bearer <CRON_SECRET> so we can confirm
    the call really came from the platform.
  - The endpoint queries Supabase for:
      * recognised days in the next 14 days  (cross-cutting, everyone gets them)
      * principal moments in the next 21 days (cross-cutting, everyone gets them)
      * activities at_risk or blocked         (filtered per recipient to their
        assigned workstreams in public.profile_workstreams)
  - For each profile we compose a per-recipient HTML + text payload, send via
    Resend, and log to public.alert_log.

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
type EmailPrefs = Tables<'user_email_prefs'>;

const DEFAULT_PREFS: Pick<
  EmailPrefs,
  'enabled' | 'include_recognised_days' | 'include_principal_moments' | 'include_activities' | 'tone'
> = {
  enabled: true,
  include_recognised_days: true,
  include_principal_moments: true,
  include_activities: true,
  tone: 'formal',
};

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

/*
  Cron auth. The `Host` header is attacker-controllable, so we cannot use it
  to gate the endpoint: in production we require CRON_SECRET to be set and
  the caller to present it as `Authorization: Bearer <secret>`. In non-prod
  builds (Astro/Vite sets import.meta.env.PROD=false for `astro dev`) we
  allow the endpoint without a secret as a developer convenience.
*/
function requireCronAuth(request: Request): boolean {
  const expected = import.meta.env.CRON_SECRET;
  const isProd = import.meta.env.PROD === true;
  if (!expected) {
    return !isProd;
  }
  const header = request.headers.get('authorization') ?? '';
  return header === `Bearer ${expected}`;
}

// Hard ceiling so a misconfigured whitelist or bug cannot dump email to
// thousands of addresses. The realistic team size is well under 50; this
// is defence in depth.
const RECIPIENT_CAP = 200;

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

  const [daysR, momentsR, atRiskR, pillarsR, profilesR, assignmentsR, prefsR] = await Promise.all([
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
    supabaseAdmin.from('profiles').select('id,email,full_name,role'),
    supabaseAdmin.from('profile_workstreams').select('profile_id, pillar_id'),
    supabaseAdmin.from('user_email_prefs').select('*'),
  ]);

  const firstError =
    daysR.error ??
    momentsR.error ??
    atRiskR.error ??
    pillarsR.error ??
    profilesR.error ??
    assignmentsR.error ??
    prefsR.error;
  if (firstError) {
    // Log full detail server-side; return only a generic message to the
    // caller so we don't leak schema/policy names.
    console.error('[weekly-digest] supabase query failed', firstError);
    return new Response(JSON.stringify({ ok: false, error: 'database error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }

  // Build per-profile workstream lookup.
  const wsByProfile = new Map<string, Set<string>>();
  for (const row of assignmentsR.data ?? []) {
    const set = wsByProfile.get(row.profile_id) ?? new Set<string>();
    set.add(row.pillar_id);
    wsByProfile.set(row.profile_id, set);
  }

  // Per-profile email prefs lookup. Absent row → DEFAULT_PREFS (opt-in).
  const prefsByProfile = new Map<string, typeof DEFAULT_PREFS>();
  for (const row of prefsR.data ?? []) {
    prefsByProfile.set(row.profile_id, {
      enabled: row.enabled,
      include_recognised_days: row.include_recognised_days,
      include_principal_moments: row.include_principal_moments,
      include_activities: row.include_activities,
      tone: row.tone,
    });
  }

  const shared = {
    today: todayIso,
    weekOf: format(today, 'd MMMM yyyy'),
    days: daysR.data ?? [],
    moments: momentsR.data ?? [],
    allAttention: atRiskR.data ?? [],
    pillars: pillarsR.data ?? [],
  };

  const profiles = (profilesR.data ?? []) as Profile[];
  const subject = `MOCTI Advocacy Week of ${shared.weekOf}`;
  const resendKey = import.meta.env.RESEND_API_KEY;
  const fromAddress = import.meta.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev';

  // Compose per-recipient payloads. Skip anyone who has opted out.
  const payloads: Array<{ profile: Profile; data: DigestData }> = [];
  for (const p of profiles) {
    if (!p.email) continue;
    const userPrefs = prefsByProfile.get(p.id) ?? DEFAULT_PREFS;
    if (!userPrefs.enabled) continue;

    const assigned = wsByProfile.get(p.id) ?? new Set<string>();
    const needAttention =
      assigned.size === 0
        ? []
        : shared.allAttention.filter((w) => assigned.has(w.pillar_id));

    // Gemini intro, tone-matched. Null if no key or call fails — render falls
    // back to the static greeting.
    const intro = await generateIntro(p, userPrefs.tone, shared, needAttention);

    payloads.push({
      profile: p,
      data: {
        recipient: p,
        assignedPillarIds: [...assigned],
        prefs: userPrefs,
        intro,
        ...shared,
        needAttention,
      },
    });
  }

  // Dry-run mode when Resend isn't configured: return counts only. We do NOT
  // echo the recipient list (avoids enumerating users if the endpoint is
  // ever reached without authentication).
  if (!resendKey) {
    return new Response(
      JSON.stringify({
        ok: true,
        dryRun: true,
        reason: 'RESEND_API_KEY is not set; emails were composed but not sent.',
        subject,
        recipientCount: payloads.length,
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  }

  if (payloads.length === 0) {
    return new Response(
      JSON.stringify({
        ok: true,
        sent: 0,
        reason: 'No profiles to email.',
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  }

  if (payloads.length > RECIPIENT_CAP) {
    console.error(
      `[weekly-digest] refusing to send: recipient count ${payloads.length} exceeds cap ${RECIPIENT_CAP}`,
    );
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'recipient cap exceeded',
      }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }

  const resend = new Resend(resendKey);
  let sentCount = 0;
  let errorCount = 0;

  for (const { profile, data } of payloads) {
    const html = renderHtml(data);
    const text = renderText(data);

    const { error } = await resend.emails.send({
      from: fromAddress,
      to: profile.email,
      subject,
      html,
      text,
    });
    if (error) {
      console.error('[weekly-digest] resend send failed', { email: profile.email, error });
      errorCount += 1;
      continue;
    }
    sentCount += 1;
    await supabaseAdmin.from('alert_log').insert({
      user_id: profile.id,
      alert_type: 'weekly_digest',
      payload: {
        subject,
        weekOf: data.weekOf,
        assigned: data.assignedPillarIds,
        counts: {
          days: data.days.length,
          moments: data.moments.length,
          needAttention: data.needAttention.length,
        },
      },
    });
  }

  // Do not echo recipient lists or per-recipient errors in the response.
  // Full details live in server logs / alert_log.
  return new Response(
    JSON.stringify({ ok: true, sent: sentCount, failed: errorCount }),
    { headers: { 'content-type': 'application/json' } },
  );
};

// -----------------------------------------------------------------------------
// Email rendering
// -----------------------------------------------------------------------------

interface DigestData {
  recipient: Profile;
  assignedPillarIds: string[];
  prefs: typeof DEFAULT_PREFS;
  intro: string | null;
  today: string;
  weekOf: string;
  days: RecognisedDay[];
  moments: PrincipalMoment[];
  allAttention: Workstream[]; // unfiltered, for diagnostic
  needAttention: Workstream[]; // filtered to the recipient's workstreams
  pillars: Pillar[];
}

interface SharedDigestData {
  today: string;
  weekOf: string;
  days: RecognisedDay[];
  moments: PrincipalMoment[];
  allAttention: Workstream[];
  pillars: Pillar[];
}

/*
  Ask Gemini for a 1-2 sentence opening paragraph in the recipient's chosen
  tone. The model gets a tight summary of what's actually in the digest so
  the intro is grounded, not just decorative. Returns null on missing key
  or API error — caller renders the static greeting in that case.
*/
async function generateIntro(
  recipient: Profile,
  tone: string,
  shared: SharedDigestData,
  needAttention: Workstream[],
): Promise<string | null> {
  const firstName = recipient.full_name?.split(' ')[0] ?? null;
  const toneInstruction =
    tone === 'casual'
      ? 'Write in a warm, friendly tone — like a colleague catching up over coffee.'
      : tone === 'brief'
        ? 'Write a single short sentence. No more.'
        : 'Write in a formal, ministerial tone. Concise and professional.';

  const counts = {
    days: shared.days.length,
    moments: shared.moments.length,
    attention: needAttention.length,
  };
  const sample = [
    shared.days[0]?.name,
    shared.moments[0]?.event_name,
    needAttention[0]?.title,
  ].filter(Boolean);

  const prompt = [
    `Open the weekly MOCTI advocacy digest${firstName ? ` for ${firstName}` : ''}.`,
    'Plain prose, no markdown, no greeting line, no sign-off. Two sentences maximum (one if "brief" tone).',
    'Set the week up at a glance. Be grounded — do not invent facts. If everything is quiet, say so.',
    '',
    `Week of: ${shared.weekOf}`,
    `Recognised days landing in the next 14 days: ${counts.days}`,
    `Principal moments in the next 21 days: ${counts.moments}`,
    `Activities flagged in this user's workstreams: ${counts.attention}`,
    sample.length > 0 ? `Sample items they will see: ${sample.join(' · ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return generateText({
    system: toneInstruction,
    prompt,
    temperature: 0.6,
    maxOutputTokens: 200,
  });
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

function workstreamsTagline(d: DigestData): string {
  const pillarById = new Map(d.pillars.map((p) => [p.id, p]));
  if (d.assignedPillarIds.length === 0) {
    return 'No workstreams assigned yet — visit /account to set them.';
  }
  const names = d.assignedPillarIds
    .map((id) => pillarById.get(id)?.name)
    .filter(Boolean) as string[];
  return `Your workstreams: ${names.join(' · ')}`;
}

function renderHtml(d: DigestData): string {
  const site = siteUrl();
  const greeting = d.recipient.full_name
    ? `Hi ${escapeHtml(d.recipient.full_name.split(' ')[0])},`
    : 'Hi,';
  const introBlock = d.intro
    ? `<p style="margin:8px 0 0;font-size:12.5px;line-height:1.55;color:#a3acc4;">${escapeHtml(d.intro)}</p>`
    : `<p style="margin:8px 0 0;font-size:12.5px;color:#a3acc4;">${escapeHtml(workstreamsTagline(d))}</p>`;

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

  const attentionEmpty =
    d.assignedPillarIds.length === 0
      ? `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">You don't have any workstreams assigned yet. <a href="${site}/account" style="color:#2563eb;">Visit /account</a> to pick the streams you're on.</p>`
      : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">No activities flagged in your workstreams. Nice.</p>`;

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
              <p style="margin:8px 0 0;font-size:13px;color:#e8ecf4;">${escapeHtml(greeting)}</p>
              ${introBlock}
            </td>
          </tr>

          ${
            d.prefs.include_recognised_days
              ? `<tr><td style="padding:24px 28px 0;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Recognised days · next 14 days</h2>
            ${dayRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${dayRows}</table>` : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">Nothing on the calendar in the next 14 days.</p>`}
          </td></tr>`
              : ''
          }

          ${
            d.prefs.include_principal_moments
              ? `<tr><td style="padding:24px 28px 0;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Principal moments · next 21 days</h2>
            ${momentRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${momentRows}</table>` : `<p style="margin:0 0 8px;color:#5b6478;font-size:13px;">No principal speech moments in the next 21 days.</p>`}
          </td></tr>`
              : ''
          }

          ${
            d.prefs.include_activities
              ? `<tr><td style="padding:24px 28px;">
            <h2 style="margin:0 0 12px;font-size:14px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#1c2434;">Activities needing attention</h2>
            ${attentionRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eef0f5;">${attentionRows}</table>` : attentionEmpty}
          </td></tr>`
              : ''
          }

          <tr><td style="padding:8px 28px 24px;">
            <a href="${site}/tracker" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:13.5px;margin-right:8px;">Open tracker</a>
            <a href="${site}/advocacy/calendar" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#ffffff;border:1px solid #e4e7ef;color:#1c2434;text-decoration:none;font-weight:600;font-size:13.5px;">Open calendar</a>
          </td></tr>

          <tr><td style="padding:14px 28px;border-top:1px solid #e4e7ef;background:#f0f3f9;font-family:monospace;font-size:11px;color:#8d97ac;">
            Weekly digest · sent every Monday 07:00 Africa/Freetown. Update your workstreams at <a href="${site}/account" style="color:#5b6478;">/account</a>.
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
  if (d.intro) {
    lines.push('');
    lines.push(d.intro);
  } else {
    const tagline = workstreamsTagline(d);
    if (tagline) lines.push(tagline);
  }
  lines.push('');

  if (d.prefs.include_recognised_days) {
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
  }

  if (d.prefs.include_principal_moments) {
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
  }

  if (d.prefs.include_activities) {
    lines.push('ACTIVITIES NEEDING ATTENTION (your workstreams)');
    if (d.assignedPillarIds.length === 0) {
      lines.push('  (no workstreams assigned — set them at /account)');
    } else if (d.needAttention.length === 0) {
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
  }

  lines.push(`Tracker:  ${site}/tracker`);
  lines.push(`Calendar: ${site}/advocacy/calendar`);
  lines.push(`Account:  ${site}/account`);
  return lines.join('\n');
}
