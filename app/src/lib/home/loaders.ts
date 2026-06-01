import { supabase } from '../supabase';
import type { Card } from './cards';
import { urgencyScore } from './urgency';
import type { ProposableTable } from '../proposals';

/*
  Per-card-kind loaders. Each returns a small `Card[]` (cap 25). RLS
  already filters rows to "what the viewer can act on", so the queries
  stay clean. Errors are caught by the caller (TrackerHome) which
  isolates failures per-kind.
*/

const PROPOSABLE_TABLES_WITH_TITLE: Array<{
  table: ProposableTable;
  titleField: string;
  fixedPillar?: string;
}> = [
  { table: 'workstreams',          titleField: 'title' },
  { table: 'pipeline_engagements', titleField: 'track_or_theme', fixedPillar: 'p1' },
  { table: 'partners',             titleField: 'name',           fixedPillar: 'p2' },
  { table: 'recognised_days',      titleField: 'name',           fixedPillar: 'p4' },
  { table: 'principal_moments',    titleField: 'event_name',     fixedPillar: 'p4' },
  { table: 'comms_messages',       titleField: 'title' },
  { table: 'outcomes',             titleField: 'title' },
  { table: 'risks',                titleField: 'title' },
  { table: 'decisions',            titleField: 'title' },
  { table: 'weekly_highlights',    titleField: 'title' },
];

/*
  Drafts to review — fans out over the 10 proposable tables in
  parallel. RLS only returns drafts the viewer can publish.
*/
export async function loadDraftCards(): Promise<Card[]> {
  const results = await Promise.all(
    PROPOSABLE_TABLES_WITH_TITLE.map(async ({ table, titleField, fixedPillar }) => {
      // The proposable tables carry created_at (when the row first
      // landed) but no separate proposed_at column. created_at doubles
      // as "submitted" for cards in draft status.
      const cols = `id, ${titleField}, created_at${fixedPillar ? '' : ', pillar_id'}`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from(table) as any)
        .select(cols)
        .eq('publish_status', 'draft')
        .order('created_at', { ascending: false })
        .limit(25);
      if (error || !data) return [] as Card[];
      return (data as Record<string, unknown>[]).map((row): Card => {
        const createdAt = (row.created_at as string | null) ?? new Date().toISOString();
        const pillarId = fixedPillar ?? (row.pillar_id as string | null) ?? null;
        const title = String(row[titleField] ?? '(untitled)').slice(0, 80);
        return {
          kind: 'draft',
          recordId: String(row.id),
          title,
          subtitle: `${labelForTable(table)}${pillarId ? ` · ${pillarId.toUpperCase()}` : ''}`,
          pillarId,
          urgencyScore: urgencyScore('draft', createdAt, {}),
          createdAt,
          targetUrl: '/admin/proposals',
          primaryCtaLabel: 'Review →',
          ctaContext: { table },
        };
      });
    }),
  );
  return results.flat();
}

function labelForTable(table: ProposableTable): string {
  const map: Record<ProposableTable, string> = {
    workstreams: 'Activity',
    pipeline_engagements: 'Pipeline',
    partners: 'Partner',
    recognised_days: 'Day',
    principal_moments: 'Moment',
    comms_messages: 'Message',
    outcomes: 'Outcome',
    risks: 'Risk',
    decisions: 'Decision',
    weekly_highlights: 'Highlight',
  };
  return map[table];
}

/*
  Pending minister bookings — RLS only returns rows to users with the
  manages_minister_calendar=true capability (the calendar-manager gate).
*/
export async function loadBookingCards(): Promise<Card[]> {
  const { data, error } = await supabase
    .from('minister_bookings')
    .select('id, start_at, purpose, created_at')
    // DB check constraint uses 'requested' (not 'pending') for new rows.
    .eq('status', 'requested')
    .order('start_at', { ascending: true })
    .limit(25);
  if (error || !data) return [];
  return data.map((b): Card => {
    const dateLabel = new Date(b.start_at).toLocaleString('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
    return {
      kind: 'booking',
      recordId: b.id,
      title: String(b.purpose ?? '(no purpose)').slice(0, 80),
      subtitle: `Minister · ${dateLabel}`,
      pillarId: null,
      urgencyScore: urgencyScore('booking', b.created_at, {}),
      createdAt: b.created_at,
      targetUrl: '/admin/minister-bookings',
      primaryCtaLabel: 'Approve / Decline →',
      ctaContext: { bookingId: b.id },
    };
  });
}

/*
  Updates to Minister-bookings *I* requested — surfaces when a manager
  approved/declined/rescheduled/changed/merged my request. Reads the
  minister_booking_events log, keeping only the newest event per booking
  and excluding my own actions, within the last 14 days.
*/
export async function loadMyMinisterUpdates(userId: string): Promise<Card[]> {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const { data: mine } = await supabase
    .from('minister_bookings')
    .select('id, purpose, start_at, status')
    .eq('requested_by', userId);
  if (!mine || mine.length === 0) return [];
  const ids = mine.map((b) => b.id);
  const { data: events } = await supabase
    .from('minister_booking_events')
    .select('booking_id, action, detail, created_at, actor_id')
    .in('booking_id', ids)
    .neq('actor_id', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (!events || events.length === 0) return [];
  const seen = new Set<string>();
  const byId = new Map(mine.map((b) => [b.id, b]));
  const cards: Card[] = [];
  for (const e of events) {
    if (seen.has(e.booking_id)) continue;      // newest event per booking only
    seen.add(e.booking_id);
    const b = byId.get(e.booking_id);
    if (!b) continue;
    cards.push({
      kind: 'booking_update',
      recordId: e.booking_id,
      title: `Meeting ${e.action}: ${String(b.purpose ?? '').slice(0, 60)}`,
      subtitle: e.detail ? String(e.detail).slice(0, 80) : 'Minister’s diary',
      pillarId: null,
      urgencyScore: urgencyScore('booking_update', e.created_at as string, {}),
      createdAt: e.created_at as string,
      targetUrl: '/minister',
      primaryCtaLabel: 'View →',
      ctaContext: { bookingId: e.booking_id },
    });
  }
  return cards.slice(0, 25);
}

/*
  Pending high/critical decisions in pillars the viewer can edit. RLS
  filters by pillar publish-rights.
*/
export async function loadDecisionCards(): Promise<Card[]> {
  const { data, error } = await supabase
    .from('decisions')
    .select('id, title, pillar_id, urgency, created_at')
    .eq('status', 'pending')
    .in('urgency', ['high', 'critical'])
    .order('created_at', { ascending: false })
    .limit(25);
  if (error || !data) return [];
  return data.map((d): Card => ({
    kind: 'decision',
    recordId: d.id,
    title: String(d.title ?? '(no title)').slice(0, 80),
    subtitle: `Urgency: ${d.urgency}${d.pillar_id ? ` · ${d.pillar_id.toUpperCase()}` : ''}`,
    pillarId: d.pillar_id,
    urgencyScore: urgencyScore('decision', d.created_at, { urgency: d.urgency }),
    createdAt: d.created_at,
    targetUrl: d.pillar_id ? `/workstream/${d.pillar_id}?tab=outcomes-risks` : '/admin/delivery',
    primaryCtaLabel: 'Decide →',
  }));
}

/*
  Open high/critical risks in pillars the viewer can edit.
*/
export async function loadRiskCards(): Promise<Card[]> {
  const { data, error } = await supabase
    .from('risks')
    .select('id, title, pillar_id, severity, created_at')
    .eq('status', 'open')
    .in('severity', ['high', 'critical'])
    .order('created_at', { ascending: false })
    .limit(25);
  if (error || !data) return [];
  return data.map((r): Card => ({
    kind: 'risk',
    recordId: r.id,
    title: String(r.title ?? '(no title)').slice(0, 80),
    subtitle: `Severity: ${r.severity}${r.pillar_id ? ` · ${r.pillar_id.toUpperCase()}` : ''}`,
    pillarId: r.pillar_id,
    urgencyScore: urgencyScore('risk', r.created_at, { severity: r.severity }),
    createdAt: r.created_at,
    targetUrl: r.pillar_id ? `/workstream/${r.pillar_id}?tab=outcomes-risks` : '/admin/delivery',
    primaryCtaLabel: 'Review →',
  }));
}

/*
  Recognised days I'm the assignee for, where lead-time tier is medium
  or big AND production_status is not 'published'|'skipped'.
*/
export async function loadDayCards(userId: string): Promise<Card[]> {
  const { data, error } = await supabase
    .from('recognised_days')
    .select('id, name, date, lead_time_tier, production_status, created_at')
    .eq('assignee_id', userId)
    .not('production_status', 'in', '(published,skipped)')
    .in('lead_time_tier', ['big', 'medium'])
    .order('date', { ascending: true })
    .limit(25);
  if (error || !data) return [];
  return data.map((d): Card => {
    const dateLabel = new Date(d.date).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short',
    });
    return {
      kind: 'day',
      recordId: d.id,
      title: String(d.name ?? '(unnamed day)').slice(0, 80),
      subtitle: `${dateLabel} · ${d.lead_time_tier} lead-time · ${d.production_status.replace('_', ' ')}`,
      pillarId: 'p4',
      urgencyScore: urgencyScore('day', d.created_at, { lead_time_tier: d.lead_time_tier }),
      createdAt: d.created_at,
      targetUrl: `/advocacy/day?id=${d.id}`,
      primaryCtaLabel: 'Brief →',
    };
  });
}

/*
  Unread @-mentions in channels the viewer is a member of. Uses the
  `mentions` UUID-array column (populated at insert time by
  lib/chat.ts) and joins channel_members for last_read_at.

  Note: chat_channel_members uses `user_id` (not `profile_id`).
*/
export async function loadMentionCards(userId: string): Promise<Card[]> {
  const { data: members, error: mErr } = await supabase
    .from('chat_channel_members')
    .select('channel_id, last_read_at')
    .eq('user_id', userId);
  if (mErr || !members || members.length === 0) return [];

  const messages = await Promise.all(
    members.map(async (m) => {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('id, channel_id, body, sender_id, created_at, mentions')
        .eq('channel_id', m.channel_id)
        .gt('created_at', m.last_read_at ?? new Date(0).toISOString())
        .contains('mentions', [userId])
        .order('created_at', { ascending: false })
        .limit(10);
      if (error || !data) return [];
      return data;
    }),
  );

  return messages.flat().slice(0, 25).map((msg): Card => ({
    kind: 'mention',
    recordId: msg.id,
    title: String(msg.body ?? '').replace(/@\[([^\]]+)\]\([0-9a-f-]{36}\)/gi, '@$1').slice(0, 80),
    subtitle: 'You were @-mentioned',
    pillarId: null,
    urgencyScore: urgencyScore('mention', msg.created_at, {}),
    createdAt: msg.created_at,
    targetUrl: `/chat?channel=${msg.channel_id}`,
    primaryCtaLabel: 'Open →',
  }));
}

/*
  Pipeline engagements where I'm the lead and the next_action is stale
  (updated_at > 14 days ago). `lead` is free-text today so we match
  against the viewer's email OR full_name.
*/
export async function loadPipelineCards(
  userId: string,
  email: string | undefined,
  fullName: string | null | undefined,
): Promise<Card[]> {
  const matches = [email, fullName].filter((s): s is string => Boolean(s && s.trim()));
  if (matches.length === 0) return [];
  // userId is kept on the signature so callers don't have to refactor
  // when pipeline_engagements.lead gets normalised to a profile FK and
  // the match flips from string-equality to lead_profile_id = userId.
  void userId;

  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('pipeline_engagements')
    .select('id, partner_id, track_or_theme, next_action, lead, updated_at, created_at')
    .in('lead', matches)
    .not('next_action', 'is', null)
    .lt('updated_at', cutoff)
    .order('updated_at', { ascending: true })
    .limit(25);
  if (error || !data) return [];

  return data.map((p): Card => ({
    kind: 'pipeline',
    recordId: p.id,
    title: String(p.next_action ?? '(no action)').slice(0, 80),
    subtitle: `${p.track_or_theme} · stale ${ageInDays(p.updated_at)}d`,
    pillarId: 'p1',
    urgencyScore: urgencyScore('pipeline', p.created_at, {}),
    createdAt: p.created_at,
    targetUrl: '/workstream/p1',
    primaryCtaLabel: 'Follow up →',
  }));
}

function ageInDays(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000)));
}

export interface ActivityItem {
  id: string;
  source: 'audit' | 'chat';
  timestamp: string;
  actorLabel: string;
  body: string;
  targetUrl?: string;
}

/*
  Right rail content — last 20 audit rows + last 10 chat messages from
  channels the viewer is a member of, merged by timestamp desc.

  Note: chat_channel_members uses `user_id` (not `profile_id`).
*/
export async function loadActivity(userId: string): Promise<ActivityItem[]> {
  const [auditR, chatMembersR] = await Promise.all([
    supabase
      .from('audit_log')
      .select('id, created_at, actor_email, operation, table_name')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('chat_channel_members')
      .select('channel_id')
      .eq('user_id', userId),
  ]);

  const audit: ActivityItem[] =
    (auditR.data ?? []).map((r) => ({
      id: `audit:${r.id}`,
      source: 'audit' as const,
      timestamp: r.created_at,
      actorLabel: r.actor_email ?? 'System',
      body: `${operationLabel(r.operation)} ${r.table_name}`,
    }));

  let chat: ActivityItem[] = [];
  const channelIds = (chatMembersR.data ?? []).map((m) => m.channel_id);
  if (channelIds.length > 0) {
    const { data: chatRows } = await supabase
      .from('chat_messages')
      .select('id, channel_id, body, sender_id, created_at')
      .in('channel_id', channelIds)
      .order('created_at', { ascending: false })
      .limit(10);
    // Resolve sender_id → display name in one round-trip so the rail
    // shows human names alongside the audit rows' actor_email, instead
    // of a raw UUID slice.
    const senderIds = [...new Set((chatRows ?? []).map((m) => m.sender_id))];
    const profilesById = new Map<string, { full_name: string | null; email: string }>();
    if (senderIds.length > 0) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', senderIds);
      for (const p of profiles ?? []) profilesById.set(p.id, p);
    }
    chat = (chatRows ?? []).map((m) => {
      const sender = profilesById.get(m.sender_id);
      const actorLabel = sender?.full_name ?? sender?.email ?? 'Unknown';
      return {
        id: `chat:${m.id}`,
        source: 'chat' as const,
        timestamp: m.created_at,
        actorLabel,
        body: String(m.body ?? '').replace(/@\[([^\]]+)\]\([0-9a-f-]{36}\)/gi, '@$1').slice(0, 100),
        targetUrl: `/chat?channel=${m.channel_id}`,
      };
    });
  }

  return [...audit, ...chat]
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 25);
}

function operationLabel(op: string): string {
  if (op === 'INSERT') return 'created';
  if (op === 'UPDATE') return 'updated';
  if (op === 'DELETE') return 'deleted';
  return op.toLowerCase();
}

export interface ScoreboardData {
  outcomesHit: number;
  committedUsd: number;
  daysProduced: number;
  activePartners: number;
  decisionsResolved: number;
}

/*
  Empty-state team scoreboard. All five queries are team-wide
  (no pillar filter); the user sees the team's last-7-day shape.

  Note: funding_commitments uses `committed_date` (not `committed_at`).
*/
export async function loadScoreboard(): Promise<ScoreboardData> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const weekAgoDate = weekAgo.slice(0, 10);

  const [outcomesR, commitsR, daysR, partnersR, decisionsR] = await Promise.all([
    supabase
      .from('outcomes')
      .select('id, target_value, current_value, updated_at')
      .gte('updated_at', weekAgo),
    supabase
      .from('funding_commitments')
      .select('amount_usd, committed_date')
      .gte('committed_date', weekAgoDate),
    supabase
      .from('recognised_days')
      .select('id', { count: 'exact', head: true })
      .eq('production_status', 'published')
      .gte('date', weekAgoDate),
    supabase
      .from('partners')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'Active'),
    supabase
      .from('decisions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'made')
      .gte('decision_date', weekAgoDate),
  ]);

  const outcomesHit = (outcomesR.data ?? []).filter(
    (o) => o.target_value != null && o.current_value != null && o.current_value >= o.target_value,
  ).length;
  const committedUsd = (commitsR.data ?? []).reduce(
    (acc, c) => acc + (c.amount_usd ?? 0),
    0,
  );

  return {
    outcomesHit,
    committedUsd,
    daysProduced: daysR.count ?? 0,
    activePartners: partnersR.count ?? 0,
    decisionsResolved: decisionsR.count ?? 0,
  };
}
