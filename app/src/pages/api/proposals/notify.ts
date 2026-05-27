import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

/*
  POST /api/proposals/notify
    { "table": "<one_of_proposable_tables>", "recordId": "<uuid>" }

  Fired and forgotten by the CRUD modals after they successfully insert
  a draft row. Loads the proposer + title from the record, finds the set
  of publishers for the relevant pillar (admins + super_admins + the
  sub_admins assigned to that pillar), and emails them via Resend.

  Best-effort:
    - if the record can't be loaded → ok=false
    - if RESEND_API_KEY is missing → dry-run (return ok=true with dryRun=true)
*/

export const prerender = false;

type ProposableTable =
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

const TABLE_TITLE_FIELD: Record<ProposableTable, string> = {
  workstreams: 'title',
  pipeline_engagements: 'track_or_theme',
  partners: 'name',
  recognised_days: 'name',
  principal_moments: 'event_name',
  comms_messages: 'message',
  outcomes: 'label',
  risks: 'label',
  decisions: 'title',
  weekly_highlights: 'body',
};

// Each table maps to a pillar. For tables without a pillar_id column we
// hardcode the domain (matches the rbac.ts mapping).
const TABLE_PILLAR: Record<ProposableTable, { fromColumn?: string; fixed?: string }> = {
  workstreams: { fromColumn: 'pillar_id' },
  pipeline_engagements: { fixed: 'p1' },
  partners: { fixed: 'p2' },
  recognised_days: { fixed: 'p4' },
  principal_moments: { fixed: 'p4' },
  comms_messages: { fromColumn: 'pillar_id' },
  outcomes: { fromColumn: 'pillar_id' },
  risks: { fromColumn: 'pillar_id' },
  decisions: { fromColumn: 'pillar_id' },
  weekly_highlights: { fromColumn: 'pillar_id' },
};

const TABLE_LABELS: Record<ProposableTable, string> = {
  workstreams: 'activity',
  pipeline_engagements: 'pipeline engagement',
  partners: 'partner',
  recognised_days: 'recognised day',
  principal_moments: 'principal moment',
  comms_messages: 'comms message',
  outcomes: 'outcome',
  risks: 'risk',
  decisions: 'decision',
  weekly_highlights: 'weekly highlight',
};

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

export const POST: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'proposals-notify', {
    windowSecs: 60,
    maxHits: 30,
  });
  if (limited) return limited;

  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return json({ ok: false, error: 'unauthorized' }, 401);

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnon) {
    return json({ ok: false, error: 'server misconfigured' }, 500);
  }

  // Use the caller's JWT to verify identity.
  const supabaseUser = createClient<Database>(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: userData } = await supabaseUser.auth.getUser(jwt);
  if (!userData.user) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { table?: string; recordId?: string };
  try {
    body = (await request.json()) as { table?: string; recordId?: string };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  const table = body.table as ProposableTable | undefined;
  const recordId = body.recordId;
  if (!table || !recordId || !(table in TABLE_TITLE_FIELD)) {
    return json({ ok: false, error: 'missing table or recordId' }, 400);
  }

  const titleField = TABLE_TITLE_FIELD[table];
  const pillarSource = TABLE_PILLAR[table];

  // Service-role read so we can also fetch profiles.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recordR = await (supabaseAdmin.from(table) as any)
    .select(`id, proposed_by, ${titleField}${pillarSource.fromColumn ? `, ${pillarSource.fromColumn}` : ''}`)
    .eq('id', recordId)
    .maybeSingle();
  if (recordR.error || !recordR.data) {
    return json({ ok: false, error: recordR.error?.message ?? 'record not found' }, 404);
  }

  const record = recordR.data as Record<string, unknown>;
  const title = String(record[titleField] ?? '(untitled)').slice(0, 120);
  const proposerId = record.proposed_by as string | null;
  const pillarId = pillarSource.fixed ?? (record[pillarSource.fromColumn!] as string | null);

  if (!pillarId) {
    return json({ ok: true, recipients: 0, note: 'record has no pillar' });
  }

  // Find publishers: admins, super_admins, AND sub_admins assigned to the pillar.
  const [adminProfilesR, subAssignR] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, email, full_name, role').in('role', ['admin', 'super_admin']),
    supabaseAdmin.from('profile_workstreams').select('profile_id').eq('pillar_id', pillarId),
  ]);
  const adminProfiles = adminProfilesR.data ?? [];
  const subIds = (subAssignR.data ?? []).map((r) => r.profile_id);
  const subProfilesR = subIds.length > 0
    ? await supabaseAdmin.from('profiles').select('id, email, full_name, role').in('id', subIds).eq('role', 'sub_admin')
    : { data: [] };

  const recipients = [
    ...adminProfiles,
    ...((subProfilesR.data ?? []) as typeof adminProfiles),
  ].filter((p) => p.id !== proposerId); // don't email the proposer

  // Proposer name for the email body.
  let proposerName = 'A teammate';
  if (proposerId) {
    const pR = await supabaseAdmin
      .from('profiles')
      .select('full_name, email')
      .eq('id', proposerId)
      .maybeSingle();
    if (pR.data) proposerName = pR.data.full_name ?? pR.data.email ?? proposerName;
  }

  const resendKey = import.meta.env.RESEND_API_KEY;
  if (!resendKey || recipients.length === 0) {
    return json({
      ok: true,
      dryRun: !resendKey,
      recipients: recipients.length,
    });
  }

  const resend = new Resend(resendKey);
  const from = import.meta.env.RESEND_FROM ?? 'tracker@trackerdelivery.delivery';
  const url = `${siteUrl()}/admin/proposals`;
  const subject = `New ${TABLE_LABELS[table]} proposal: ${title}`;
  const html = `
    <p style="font-family: sans-serif; line-height: 1.5;">
      <strong>${escapeHtml(proposerName)}</strong> proposed a new
      ${escapeHtml(TABLE_LABELS[table])}:
    </p>
    <blockquote style="font-family: sans-serif; border-left: 3px solid #ddd; margin: 12px 0; padding: 4px 12px;">
      ${escapeHtml(title)}
    </blockquote>
    <p style="font-family: sans-serif;">
      <a href="${url}" style="display:inline-block; padding: 8px 16px; background: #111; color: #fff; text-decoration: none; border-radius: 4px;">Review queue →</a>
    </p>
    <p style="font-family: sans-serif; color: #777; font-size: 12px;">
      You're receiving this because you're a publisher of the workstream.
    </p>
  `;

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
