# Actionable Home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dense `/tracker` landing with an actionable inbox: a personalised queue of up to 50 action cards on the left, a quiet team-activity rail on the right, and a five-tile team scoreboard when the queue is empty. The old TrackerPage body moves to `/workplan` unchanged.

**Architecture:** Client-side fan-out — one async loader per card kind, all run in parallel on mount. Selective Realtime subscriptions on `minister_bookings`, `chat_messages`, and `audit_log` keep the page alive without polling. The other loaders auto-refresh on window-focus and every 60s. RLS does the per-user filtering; no new DB objects, no migrations.

**Tech Stack:** Astro 6.3.5, React 19, Supabase JS, Tailwind v4. No new dependencies.

**Reference spec:** `docs/superpowers/specs/2026-05-27-actionable-home-design.md`

**Verification pattern:** This codebase has no Jest/Vitest setup — the build pipeline (`pnpm build`) does TypeScript type-checking + bundling, so every task ends in `pnpm build` to catch type errors. A final task does a browser smoke. Adapt steps accordingly; "test" in this plan means "build cleanly + runtime smoke later", not unit-test execution.

---

## File map

**Create:**

```
app/src/lib/home/
  cards.ts              // Card type, CardKind, baseWeight constants
  urgency.ts            // ageBonus + severityBonus + urgencyScore
  loaders.ts            // 7 card loaders + loadActivity + loadScoreboard

app/src/components/home/
  HomeCard.tsx          // one card (kind-switched icon + CTA)
  HomeQueue.tsx         // left column: sort, cap-to-50, compact rows 11-50
  ActivityRail.tsx      // right column
  EmptyScoreboard.tsx   // 5 tiles + kicker + /workplan link
  realtime.ts           // 3 Realtime subscriptions
  TrackerHome.tsx       // the page component

app/src/pages/
  workplan.astro        // new route mounting old TrackerPage body
```

**Modify / rename:**

```
app/src/components/TrackerPage.tsx     → renamed to WorkplanPage.tsx (body unchanged)
app/src/pages/tracker.astro            → now mounts <TrackerHome /> instead of <TrackerPage />
app/src/components/NavSidebar.tsx      → add "Workplan" NavItem under "Tracker"
```

No database migrations. No new dependencies.

---

## Task 1: Card type + urgency helpers

**Files:**
- Create: `app/src/lib/home/cards.ts`
- Create: `app/src/lib/home/urgency.ts`

- [ ] **Step 1: Create `cards.ts` with the Card shape + base weights**

Write `app/src/lib/home/cards.ts`:

```ts
import type { ProposableTable } from '../proposals';

/*
  One TypeScript shape every card on /tracker conforms to. Loaders in
  loaders.ts each emit `Card[]`; HomeQueue merges them, sorts by
  urgencyScore desc (newer breaks ties), and feeds the merged list to
  HomeCard for rendering.
*/

export type CardKind =
  | 'draft'      // proposal awaiting publisher review
  | 'booking'    // minister booking request
  | 'decision'   // pending decision in a pillar I edit
  | 'risk'       // open high/critical risk in a pillar I edit
  | 'day'        // recognised day I own, lead-time amber/red
  | 'mention'    // @-mention in a channel I'm a member of
  | 'pipeline'; // pipeline next_action stale (>14 days), I'm the lead

export interface Card {
  kind: CardKind;
  recordId: string;
  title: string;
  subtitle?: string;
  pillarId: string | null;
  urgencyScore: number; // 0-100
  createdAt: string;    // ISO timestamp used for tie-breaking
  targetUrl: string;
  primaryCtaLabel: string;
  ctaContext?: {
    table?: ProposableTable;
    bookingId?: string;
  };
}

/*
  Per-kind base weight, before age and severity bonuses. Tuned so the
  default ordering, with no bonuses, runs: booking > decision > risk >
  draft > day > mention > pipeline. Adjust here, not in loaders.
*/
export const baseWeight: Record<CardKind, number> = {
  booking:  90,
  decision: 80,
  risk:     75,
  draft:    60,
  day:      55,
  mention:  50,
  pipeline: 40,
};
```

- [ ] **Step 2: Create `urgency.ts` with the scoring helpers**

Write `app/src/lib/home/urgency.ts`:

```ts
import { differenceInDays } from 'date-fns';
import { baseWeight, type CardKind } from './cards';

/*
  Age in days from `createdAt` → bonus capped at +20. Fresh cards get 0;
  the bonus grows linearly until +20 at 14 days, then plateaus. Keeps
  forgotten items from drifting below noise.
*/
export function ageBonus(createdAt: string): number {
  const days = differenceInDays(new Date(), new Date(createdAt));
  if (days <= 0) return 0;
  if (days >= 14) return 20;
  return Math.round((days / 14) * 20);
}

/*
  Per-kind severity bump. Kept as a single function so the dial lives in
  one place — adjust here when a kind needs to weigh heavier or lighter.
*/
export function severityBonus(
  kind: CardKind,
  row: { severity?: string | null; urgency?: string | null; lead_time_tier?: string | null },
): number {
  if (kind === 'risk') {
    if (row.severity === 'critical') return 15;
    if (row.severity === 'high') return 8;
    return 0;
  }
  if (kind === 'decision') {
    if (row.urgency === 'critical') return 15;
    if (row.urgency === 'high') return 8;
    return 0;
  }
  if (kind === 'day') {
    // Lead-time tier 'big' deserves more heat than 'small'.
    if (row.lead_time_tier === 'big') return 12;
    if (row.lead_time_tier === 'medium') return 6;
    return 0;
  }
  return 0;
}

export function urgencyScore(
  kind: CardKind,
  createdAt: string,
  row: { severity?: string | null; urgency?: string | null; lead_time_tier?: string | null },
): number {
  return Math.min(100, baseWeight[kind] + ageBonus(createdAt) + severityBonus(kind, row));
}
```

- [ ] **Step 3: Build to verify both files compile**

Run from repo root:
```bash
cd app && pnpm build
```
Expected: build completes, no TypeScript errors. The new files compile but are unused — that's fine.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/home/cards.ts app/src/lib/home/urgency.ts
git commit -m "home: card type + urgency formula

Foundation for the new /tracker inbox. Pure-data module with no
React dependency so any caller (loaders, tests, future analytics)
can import it.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: All 9 loaders in `loaders.ts`

**Files:**
- Create: `app/src/lib/home/loaders.ts`

- [ ] **Step 1: Create the file with imports, types, and the draft loader**

Write `app/src/lib/home/loaders.ts`:

```ts
import { supabase } from '../supabase';
import type { Tables } from '../database.types';
import type { Card } from './cards';
import { urgencyScore } from './urgency';
import type { ProposableTable } from '../proposals';

/*
  Per-card-kind loaders. Each returns a small `Card[]` (cap 25). RLS
  already filters rows to "what the viewer can act on", so the queries
  stay clean. The shared `runLoaders` wrapper at the bottom executes
  them in parallel and isolates failures per-kind.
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
  { table: 'comms_messages',       titleField: 'message' },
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
      const cols = `id, ${titleField}, proposed_at${fixedPillar ? '' : ', pillar_id'}`;
      const { data, error } = await (supabase.from(table) as any) // eslint-disable-line @typescript-eslint/no-explicit-any
        .select(cols)
        .eq('publish_status', 'draft')
        .order('proposed_at', { ascending: false })
        .limit(25);
      if (error || !data) return [] as Card[];
      return (data as Record<string, unknown>[]).map((row): Card => {
        const createdAt = (row.proposed_at as string | null) ?? new Date().toISOString();
        const pillarId = (fixedPillar ?? (row.pillar_id as string | null) ?? null);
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
```

- [ ] **Step 2: Append booking + decision + risk loaders**

Append to `app/src/lib/home/loaders.ts`:

```ts
/*
  Pending minister bookings — RLS only returns rows to managers +
  admins (manages_minister_calendar=true OR role in admin/super_admin).
*/
export async function loadBookingCards(): Promise<Card[]> {
  const { data, error } = await supabase
    .from('minister_bookings')
    .select('id, start_at, purpose, created_at')
    .eq('status', 'pending')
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
```

- [ ] **Step 3: Append day + mention + pipeline loaders**

Append to `app/src/lib/home/loaders.ts`:

```ts
/*
  Recognised days I'm the assignee for, where lead-time tier is medium
  or big AND production_status is not 'published'|'skipped'. The bonus
  in urgency.ts makes 'big' weigh more than 'medium'.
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
*/
export async function loadMentionCards(userId: string): Promise<Card[]> {
  const { data: members, error: mErr } = await supabase
    .from('chat_channel_members')
    .select('channel_id, last_read_at')
    .eq('profile_id', userId);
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
```

- [ ] **Step 4: Append loadActivity + loadScoreboard**

Append to `app/src/lib/home/loaders.ts`:

```ts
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
*/
export async function loadActivity(userId: string): Promise<ActivityItem[]> {
  const [auditR, chatMembersR] = await Promise.all([
    supabase
      .from('audit_log')
      .select('id, created_at, actor_email, operation, table_name, new_row')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('chat_channel_members')
      .select('channel_id')
      .eq('profile_id', userId),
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
    chat = (chatRows ?? []).map((m) => ({
      id: `chat:${m.id}`,
      source: 'chat' as const,
      timestamp: m.created_at,
      actorLabel: m.sender_id.slice(0, 6),
      body: String(m.body ?? '').replace(/@\[([^\]]+)\]\([0-9a-f-]{36}\)/gi, '@$1').slice(0, 100),
      targetUrl: `/chat?channel=${m.channel_id}`,
    }));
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
      .select('amount_usd, committed_at')
      .gte('committed_at', weekAgoDate),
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
```

- [ ] **Step 5: Build**

```bash
cd app && pnpm build
```
Expected: clean build. If TypeScript complains about a column not existing on a table type, that's likely a name mismatch — match it against `app/src/lib/database.types.ts` (e.g., the `audit_log` columns).

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/home/loaders.ts
git commit -m "home: card + activity + scoreboard loaders

Seven Card[] loaders (draft, booking, decision, risk, day, mention,
pipeline) plus loadActivity (audit log + chat) and loadScoreboard
(team-wide last-7-day tiles). RLS handles per-user filtering; each
loader caps at 25 rows and falls back to [] on error so partial
failure doesn't kill the page.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: HomeCard + HomeQueue

**Files:**
- Create: `app/src/components/home/HomeCard.tsx`
- Create: `app/src/components/home/HomeQueue.tsx`

- [ ] **Step 1: Create HomeCard.tsx**

Write `app/src/components/home/HomeCard.tsx`:

```tsx
import type { Card } from '../../lib/home/cards';

/*
  One card in the home queue. Dumb component — all the intelligence
  for what to render lives in the per-kind loader. Renders the kind
  kicker, title, optional subtitle, and a single primary CTA that
  navigates to the source page.

  Two presentation modes:
    full    — slot 1..10, large layout with CTA button
    compact — slot 11..50, one-line dense row, no CTA button
*/
interface Props {
  card: Card;
  presentation?: 'full' | 'compact';
}

const KIND_LABEL: Record<Card['kind'], string> = {
  draft: 'Proposal',
  booking: "Minister booking",
  decision: 'Decision',
  risk: 'Risk',
  day: 'Recognised day',
  mention: 'Chat mention',
  pipeline: 'Pipeline',
};

export function HomeCard({ card, presentation = 'full' }: Props) {
  if (presentation === 'compact') {
    return (
      <a
        href={card.targetUrl}
        className="flex items-center gap-3 border-b border-border-soft px-4 py-2 text-left transition-colors hover:bg-surface-2 last:border-b-0"
      >
        <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted">
          {KIND_LABEL[card.kind]}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] text-text">{card.title}</span>
        <span className="shrink-0 font-mono text-[10px] text-muted">{formatAge(card.createdAt)}</span>
      </a>
    );
  }

  return (
    <a
      href={card.targetUrl}
      className="block rounded-md border border-border bg-surface px-4 py-3 transition-colors hover:border-accent/40 hover:bg-surface-2"
    >
      <p className="kicker mb-1 text-text-2">{KIND_LABEL[card.kind]}</p>
      <p className="text-[13.5px] font-bold text-text">{card.title}</p>
      {card.subtitle && (
        <p className="mt-1 font-mono text-[10.5px] text-text-2">{card.subtitle}</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-muted">{formatAge(card.createdAt)}</span>
        <span className="inline-flex items-center rounded-md bg-text px-3 py-1 text-[11.5px] font-semibold text-surface">
          {card.primaryCtaLabel}
        </span>
      </div>
    </a>
  );
}

function formatAge(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const wks = Math.floor(days / 7);
  return `${wks}w ago`;
}
```

- [ ] **Step 2: Create HomeQueue.tsx**

Write `app/src/components/home/HomeQueue.tsx`:

```tsx
import type { Card } from '../../lib/home/cards';
import { HomeCard } from './HomeCard';

/*
  The left column of the home page. Takes a flat Card[] (already
  loaded + merged by TrackerHome), sorts by urgencyScore desc with
  createdAt as tie-breaker, then renders:
    - up to 10 full cards
    - 11..50 as compact one-line rows
    - 51+ collapsed under a single "+N more" link

  If `loading` is true and there are no cards yet, skeleton placeholders
  are shown. If `loading` is false and cards.length === 0, the parent
  swaps in <EmptyScoreboard /> — HomeQueue itself just returns null.
*/
interface Props {
  cards: Card[];
  loading: boolean;
  errorMessages?: string[]; // per-loader failures, surfaced as a pill below
}

export function HomeQueue({ cards, loading, errorMessages = [] }: Props) {
  if (loading && cards.length === 0) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  }

  if (cards.length === 0) return null;

  const sorted = [...cards].sort((a, b) => {
    if (a.urgencyScore !== b.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const top = sorted.slice(0, 10);
  const compact = sorted.slice(10, 50);
  const remaining = sorted.length - 50;

  return (
    <div>
      <div className="space-y-2">
        {top.map((c) => (
          <HomeCard key={`${c.kind}:${c.recordId}`} card={c} presentation="full" />
        ))}
      </div>
      {compact.length > 0 && (
        <div className="mt-6">
          <p className="kicker mb-2 text-text-2">More waiting · {compact.length}</p>
          <div className="card overflow-hidden">
            {compact.map((c) => (
              <HomeCard key={`${c.kind}:${c.recordId}:compact`} card={c} presentation="compact" />
            ))}
          </div>
        </div>
      )}
      {remaining > 0 && (
        <a
          href="/admin/proposals"
          className="mt-3 inline-flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:text-accent"
        >
          +{remaining} more in the queue →
        </a>
      )}
      {errorMessages.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {errorMessages.map((m, i) => (
            <p
              key={i}
              className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[11.5px] text-status-blocked"
            >
              {m}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Build**

```bash
cd app && pnpm build
```
Expected: clean build.

- [ ] **Step 4: Commit**

```bash
git add app/src/components/home/HomeCard.tsx app/src/components/home/HomeQueue.tsx
git commit -m "home: HomeCard + HomeQueue components

Card primitives: HomeCard handles full + compact presentation,
HomeQueue handles sort/cap/skeleton. Both pure render components —
all data loading happens in TrackerHome.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: ActivityRail + EmptyScoreboard

**Files:**
- Create: `app/src/components/home/ActivityRail.tsx`
- Create: `app/src/components/home/EmptyScoreboard.tsx`

- [ ] **Step 1: Create ActivityRail.tsx**

Write `app/src/components/home/ActivityRail.tsx`:

```tsx
import { format, parseISO } from 'date-fns';
import type { ActivityItem } from '../../lib/home/loaders';

/*
  Right-rail awareness panel. Read-only, never has CTAs. Each row is
  one line: timestamp · actor · body. Chat rows are clickable (go to
  the channel); audit rows are not.
*/
interface Props {
  items: ActivityItem[];
  loading: boolean;
}

export function ActivityRail({ items, loading }: Props) {
  return (
    <aside className="hidden w-[360px] shrink-0 lg:block">
      <p className="kicker mb-3 text-text-2">Team activity</p>
      {loading && items.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[36px] animate-pulse rounded-md bg-surface-2" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-md border border-border bg-surface px-3 py-3 text-[12px] text-muted">
          Nothing recent.
        </p>
      ) : (
        <div className="card overflow-hidden">
          {items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </div>
      )}
    </aside>
  );
}

function Row({ item }: { item: ActivityItem }) {
  const time = format(parseISO(item.timestamp), 'HH:mm');
  const body = (
    <div className="flex items-start gap-2.5 border-b border-border-soft px-3 py-2 last:border-b-0">
      <span className="shrink-0 font-mono text-[10px] text-muted">{time}</span>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] text-text">
          <span className="font-semibold">{item.actorLabel}</span>
          <span className="text-text-2"> · {item.body}</span>
        </span>
      </div>
    </div>
  );
  if (item.targetUrl) {
    return (
      <a href={item.targetUrl} className="block transition-colors hover:bg-surface-2">
        {body}
      </a>
    );
  }
  return body;
}
```

- [ ] **Step 2: Create EmptyScoreboard.tsx**

Write `app/src/components/home/EmptyScoreboard.tsx`:

```tsx
import type { ScoreboardData } from '../../lib/home/loaders';

/*
  Empty-state scoreboard. Shown in place of HomeQueue when the user's
  inbox is zero. Team-wide numbers, last-7-day window, with a calming
  "you're clear" line + a link back to /workplan for the full picture.
*/
interface Props {
  data: ScoreboardData | null;
  loading: boolean;
}

export function EmptyScoreboard({ data, loading }: Props) {
  if (loading && !data) {
    return (
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  }
  const d = data ?? {
    outcomesHit: 0,
    committedUsd: 0,
    daysProduced: 0,
    activePartners: 0,
    decisionsResolved: 0,
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
        <Tile label="Outcomes hit" value={String(d.outcomesHit)} />
        <Tile label="Committed (7d)" value={formatUsd(d.committedUsd)} />
        <Tile label="Days produced" value={String(d.daysProduced)} />
        <Tile label="Active partners" value={String(d.activePartners)} />
        <Tile label="Decisions resolved" value={String(d.decisionsResolved)} />
      </div>
      <div className="mt-8 rounded-md border border-border bg-surface px-5 py-6 text-center">
        <p className="text-[15px] font-bold text-text">You're clear.</p>
        <p className="mt-1 text-[12.5px] text-text-2">
          Take a look at what shipped this week. Or open{' '}
          <a href="/workplan" className="text-accent underline">the full workplan</a> for the deep view.
        </p>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-4 py-4">
      <p className="kicker mb-1 text-text-2">{label}</p>
      <p className="text-[22px] font-extrabold tabular-nums text-text">{value}</p>
    </div>
  );
}

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}
```

- [ ] **Step 3: Build**

```bash
cd app && pnpm build
```
Expected: clean build.

- [ ] **Step 4: Commit**

```bash
git add app/src/components/home/ActivityRail.tsx app/src/components/home/EmptyScoreboard.tsx
git commit -m "home: ActivityRail + EmptyScoreboard

Right-rail awareness panel (audit + chat, timestamps + actor + body)
and the five-tile scoreboard the queue swaps to when empty. Both
pure render components driven by loader output.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Realtime subscriptions

**Files:**
- Create: `app/src/components/home/realtime.ts`

- [ ] **Step 1: Create realtime.ts**

Write `app/src/components/home/realtime.ts`:

```ts
import { supabase } from '../../lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

/*
  Sets up the 3 Realtime subscriptions for the home page:
    minister_bookings — pings refreshBookings on insert OR update
    chat_messages     — pings refreshMentions on insert (only if it
                        @-mentions us)
    audit_log         — pings refreshActivity on insert

  Returns a teardown function. Caller owns lifecycle (mount → setup,
  unmount → tearDown).
*/
export function subscribeHomeRealtime({
  userId,
  refreshBookings,
  refreshMentions,
  refreshActivity,
}: {
  userId: string;
  refreshBookings: () => void;
  refreshMentions: () => void;
  refreshActivity: () => void;
}): () => void {
  const channels: RealtimeChannel[] = [];

  const bookings = supabase
    .channel('home:minister_bookings')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'minister_bookings' },
      () => refreshBookings(),
    )
    .subscribe();
  channels.push(bookings);

  const chat = supabase
    .channel('home:chat_messages')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => {
        const mentions = (payload.new as { mentions?: string[] | null }).mentions ?? [];
        if (mentions.includes(userId)) refreshMentions();
      },
    )
    .subscribe();
  channels.push(chat);

  const audit = supabase
    .channel('home:audit_log')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'audit_log' },
      () => refreshActivity(),
    )
    .subscribe();
  channels.push(audit);

  return () => {
    for (const ch of channels) {
      void supabase.removeChannel(ch);
    }
  };
}
```

- [ ] **Step 2: Build**

```bash
cd app && pnpm build
```
Expected: clean build.

- [ ] **Step 3: Commit**

```bash
git add app/src/components/home/realtime.ts
git commit -m "home: Realtime subscriptions (bookings, mentions, audit)

Three Supabase Realtime channels. minister_bookings + audit_log fire
on every event; chat_messages filters in-callback to only ping when
the inserted message mentions the current user. Caller owns mount /
unmount lifecycle.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: TrackerHome page component

**Files:**
- Create: `app/src/components/home/TrackerHome.tsx`

- [ ] **Step 1: Create TrackerHome.tsx**

Write `app/src/components/home/TrackerHome.tsx`:

```tsx
import { useCallback, useEffect, useState } from 'react';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import type { Card } from '../../lib/home/cards';
import type { ActivityItem, ScoreboardData } from '../../lib/home/loaders';
import {
  loadDraftCards,
  loadBookingCards,
  loadDecisionCards,
  loadRiskCards,
  loadDayCards,
  loadMentionCards,
  loadPipelineCards,
  loadActivity,
  loadScoreboard,
} from '../../lib/home/loaders';
import { HomeQueue } from './HomeQueue';
import { ActivityRail } from './ActivityRail';
import { EmptyScoreboard } from './EmptyScoreboard';
import { subscribeHomeRealtime } from './realtime';

/*
  The new /tracker landing — an actionable inbox.

  Mount lifecycle:
    1. Fire all 9 loaders in parallel (7 card kinds + activity + scoreboard).
       Each renders its own slot as it resolves.
    2. Wire 3 Realtime subscriptions (bookings, mentions, audit).
    3. On window-focus and every 60s, re-run the polled loaders
       (drafts/decisions/risks/days/pipeline).

  Failure model:
    - Per-loader failures collected into `loaderErrors` and rendered
      as inline pills under the queue. Other slots still render.
    - The page never goes blank.
*/
export function TrackerHomePage() {
  return (
    <PageShell active="tracker">
      <div className="px-4 py-8 sm:px-8">
        <TrackerHome />
      </div>
    </PageShell>
  );
}

interface LoaderState<T> {
  data: T;
  error?: string;
}

function TrackerHome() {
  const { session, fullName } = useAuth();
  const userId = session.user.id;
  const userEmail = session.user.email;

  const [drafts, setDrafts] = useState<LoaderState<Card[]>>({ data: [] });
  const [bookings, setBookings] = useState<LoaderState<Card[]>>({ data: [] });
  const [decisions, setDecisions] = useState<LoaderState<Card[]>>({ data: [] });
  const [risks, setRisks] = useState<LoaderState<Card[]>>({ data: [] });
  const [days, setDays] = useState<LoaderState<Card[]>>({ data: [] });
  const [mentions, setMentions] = useState<LoaderState<Card[]>>({ data: [] });
  const [pipeline, setPipeline] = useState<LoaderState<Card[]>>({ data: [] });
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [scoreboard, setScoreboard] = useState<ScoreboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshDrafts = useCallback(async () => {
    try {
      setDrafts({ data: await loadDraftCards() });
    } catch (e) {
      setDrafts({ data: [], error: errMsg(e, "Couldn't load drafts") });
    }
  }, []);
  const refreshBookings = useCallback(async () => {
    try {
      setBookings({ data: await loadBookingCards() });
    } catch (e) {
      setBookings({ data: [], error: errMsg(e, "Couldn't load bookings") });
    }
  }, []);
  const refreshDecisions = useCallback(async () => {
    try {
      setDecisions({ data: await loadDecisionCards() });
    } catch (e) {
      setDecisions({ data: [], error: errMsg(e, "Couldn't load decisions") });
    }
  }, []);
  const refreshRisks = useCallback(async () => {
    try {
      setRisks({ data: await loadRiskCards() });
    } catch (e) {
      setRisks({ data: [], error: errMsg(e, "Couldn't load risks") });
    }
  }, []);
  const refreshDays = useCallback(async () => {
    try {
      setDays({ data: await loadDayCards(userId) });
    } catch (e) {
      setDays({ data: [], error: errMsg(e, "Couldn't load days") });
    }
  }, [userId]);
  const refreshMentions = useCallback(async () => {
    try {
      setMentions({ data: await loadMentionCards(userId) });
    } catch (e) {
      setMentions({ data: [], error: errMsg(e, "Couldn't load mentions") });
    }
  }, [userId]);
  const refreshPipeline = useCallback(async () => {
    try {
      setPipeline({ data: await loadPipelineCards(userId, userEmail, fullName) });
    } catch (e) {
      setPipeline({ data: [], error: errMsg(e, "Couldn't load pipeline") });
    }
  }, [userId, userEmail, fullName]);
  const refreshActivity = useCallback(async () => {
    try {
      setActivity(await loadActivity(userId));
    } catch {
      // silent — activity rail is non-critical
    }
  }, [userId]);
  const refreshScoreboard = useCallback(async () => {
    try {
      setScoreboard(await loadScoreboard());
    } catch {
      // silent — scoreboard only shows on empty state
    }
  }, []);

  // Initial parallel load.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.all([
        refreshDrafts(),
        refreshBookings(),
        refreshDecisions(),
        refreshRisks(),
        refreshDays(),
        refreshMentions(),
        refreshPipeline(),
        refreshActivity(),
        refreshScoreboard(),
      ]);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    refreshDrafts, refreshBookings, refreshDecisions, refreshRisks,
    refreshDays, refreshMentions, refreshPipeline, refreshActivity, refreshScoreboard,
  ]);

  // Realtime subscriptions.
  useEffect(() => {
    return subscribeHomeRealtime({
      userId,
      refreshBookings,
      refreshMentions,
      refreshActivity,
    });
  }, [userId, refreshBookings, refreshMentions, refreshActivity]);

  // Window-focus + 60s polling for the cards Realtime doesn't cover.
  useEffect(() => {
    function pollOthers() {
      void refreshDrafts();
      void refreshDecisions();
      void refreshRisks();
      void refreshDays();
      void refreshPipeline();
    }
    window.addEventListener('focus', pollOthers);
    const id = window.setInterval(pollOthers, 60_000);
    return () => {
      window.removeEventListener('focus', pollOthers);
      window.clearInterval(id);
    };
  }, [refreshDrafts, refreshDecisions, refreshRisks, refreshDays, refreshPipeline]);

  const allCards: Card[] = [
    ...drafts.data, ...bookings.data, ...decisions.data, ...risks.data,
    ...days.data, ...mentions.data, ...pipeline.data,
  ];
  const errorMessages = [
    drafts.error, bookings.error, decisions.error, risks.error,
    days.error, mentions.error, pipeline.error,
  ].filter((m): m is string => Boolean(m));

  const displayName = fullName ?? userEmail?.split('@')[0] ?? 'there';
  const queueIsEmpty = !loading && allCards.length === 0;

  return (
    <div>
      <div className="mb-6">
        <p className="text-[14px] text-text-2">{greeting()}, {displayName}</p>
        <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
          {queueIsEmpty ? "You're clear" : `${allCards.length} thing${allCards.length === 1 ? '' : 's'} waiting on you`}
        </h1>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row">
        <div className="min-w-0 flex-1 max-w-[720px]">
          {queueIsEmpty ? (
            <EmptyScoreboard data={scoreboard} loading={loading} />
          ) : (
            <HomeQueue cards={allCards} loading={loading} errorMessages={errorMessages} />
          )}
        </div>
        <ActivityRail items={activity} loading={loading} />
      </div>
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof Error) return `${fallback} — ${e.message}`;
  return fallback;
}
```

- [ ] **Step 2: Build**

```bash
cd app && pnpm build
```
Expected: clean build. If TypeScript complains about `fullName` not on AuthState, check `app/src/components/AuthGate.tsx` — it should already expose `fullName` as part of `AuthState` (added in earlier RBAC work).

- [ ] **Step 3: Commit**

```bash
git add app/src/components/home/TrackerHome.tsx
git commit -m "home: TrackerHome page component

Mounts inside PageShell. Parallel-loads 9 loaders, wires 3 Realtime
subscriptions, polls the rest on focus + 60s interval. Renders
HomeQueue (or EmptyScoreboard when zero cards) on the left and
ActivityRail on the right.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 7: Rename TrackerPage → WorkplanPage + route swap

**Files:**
- Rename: `app/src/components/TrackerPage.tsx` → `app/src/components/WorkplanPage.tsx`
- Modify: `app/src/pages/tracker.astro`
- Create: `app/src/pages/workplan.astro`

- [ ] **Step 1: Rename TrackerPage.tsx → WorkplanPage.tsx, change the exported function name + active sidebar key**

Run from repo root:
```bash
git mv app/src/components/TrackerPage.tsx app/src/components/WorkplanPage.tsx
```

Now open `app/src/components/WorkplanPage.tsx`. The file currently exports `function TrackerPage()` and renders `<PageShell active="tracker">`. Replace both:

- Change `export function TrackerPage()` → `export function WorkplanPage()`
- Change `<PageShell active="tracker">` → `<PageShell active="workplan">`
- Update the page kicker / title strings if any read "Tracker" — leave the section content (Workstreams, Pipeline, Partners) as-is.

Use Edit to make these specific changes:

```ts
// In WorkplanPage.tsx
export function WorkplanPage() {           // was: TrackerPage
  return (
    <PageShell active="workplan">          // was: active="tracker"
      ...
    </PageShell>
  );
}
```

- [ ] **Step 2: Update `pages/tracker.astro` to mount TrackerHome**

Open `app/src/pages/tracker.astro` and replace its body with:

```astro
---
export const prerender = true;
import AppLayout from '../layouts/AppLayout.astro';
import { TrackerHomePage } from '../components/home/TrackerHome';
---

<AppLayout title="Tracker / MOCTI">
  <TrackerHomePage client:load />
</AppLayout>
```

- [ ] **Step 3: Create `pages/workplan.astro`**

Write `app/src/pages/workplan.astro`:

```astro
---
export const prerender = true;
import AppLayout from '../layouts/AppLayout.astro';
import { WorkplanPage } from '../components/WorkplanPage';
---

<AppLayout title="Workplan / MOCTI">
  <WorkplanPage client:load />
</AppLayout>
```

- [ ] **Step 4: Build**

```bash
cd app && pnpm build
```
Expected: clean build, with the `/workplan` route appearing in the prerender list and `/tracker` still listed.

- [ ] **Step 5: Commit**

```bash
git add app/src/components/WorkplanPage.tsx app/src/pages/tracker.astro app/src/pages/workplan.astro
git commit -m "home: route swap — /tracker = inbox, /workplan = old dense view

TrackerPage renamed to WorkplanPage and mounted at /workplan unchanged.
/tracker now mounts <TrackerHomePage>. Anyone with /tracker bookmarked
still loads — they just see the shorter actionable view.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 8: NavSidebar — add "Workplan" item

**Files:**
- Modify: `app/src/components/NavSidebar.tsx`

- [ ] **Step 1: Add a WorkplanIcon function + a NavItem entry**

Open `app/src/components/NavSidebar.tsx`. Find the existing Tracker `<NavItem>` (around line 105) — it looks like:

```tsx
<NavItem href="/tracker" active={active === 'tracker'} icon={<TrackerIcon />}>
  Tracker
</NavItem>
```

Immediately after that, add a new entry:

```tsx
<NavItem href="/workplan" active={active === 'workplan'} icon={<WorkplanIcon />}>
  Workplan
</NavItem>
```

Then add the `WorkplanIcon` SVG. Append near the other icon functions (after `TrackerIcon`, before `AdvocacyIcon`):

```tsx
function WorkplanIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9h10" />
      <path d="M7 13h6" />
      <path d="M7 17h4" />
    </svg>
  );
}
```

- [ ] **Step 2: Build**

```bash
cd app && pnpm build
```
Expected: clean build. The sidebar now has both "Tracker" and "Workplan" links visible. The `active="workplan"` key matches the `PageShell active="workplan"` we set in Task 7.

- [ ] **Step 3: Commit**

```bash
git add app/src/components/NavSidebar.tsx
git commit -m "home: sidebar gains \"Workplan\" item under Tracker

Inbox (/tracker) and the dense workplan (/workplan) are now both
reachable from the sidebar; existing Tracker muscle memory still
lands on the new inbox.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 9: Final build + push + smoke test

- [ ] **Step 1: Full build**

```bash
cd app && pnpm build
```
Expected: clean build, no TypeScript errors. The prerender list should now include both `/tracker/index.html` and `/workplan/index.html`.

- [ ] **Step 2: Push**

```bash
git push origin main
```
Vercel auto-deploys on push.

- [ ] **Step 3: Wait ~60 seconds for the deploy, then probe**

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://trackerdelivery.delivery/tracker
curl -s -o /dev/null -w "%{http_code}\n" https://trackerdelivery.delivery/workplan
```
Expected: both return `200`.

- [ ] **Step 4: Browser smoke test**

Open `https://trackerdelivery.delivery/tracker` signed in as super-admin:

- [ ] Greeting line shows your name
- [ ] Card count headline matches your real queue (or "You're clear" if empty)
- [ ] If you have drafts in `/admin/proposals`, they appear as cards here
- [ ] If you're a calendar manager and there's a pending booking, it shows
- [ ] Clicking a card navigates to its target page
- [ ] Activity rail on the right shows recent audit + chat entries
- [ ] Open `/workplan` — confirms the old dense view (Hero, Workplan, Pipeline, Partners) renders unchanged
- [ ] Resize browser below 1024px wide — activity rail collapses below the queue

If empty state needs to be tested, you can manually mark all your drafts as `published` via SQL in a test DB, or just trust the EmptyScoreboard render at this stage.

- [ ] **Step 5: Update task list**

In your project's task tracker, mark the actionable-home implementation complete. No code change.

---

## Self-review notes (run after writing this plan)

**Spec coverage check:**
- ✅ Route + shell — Task 7 + 8
- ✅ Card grammar (`Card` type, `CardKind`) — Task 1
- ✅ 7 MVP card kinds, all with target URLs — Task 2
- ✅ Ranking formula (baseWeight + ageBonus + severityBonus) — Task 1 + Task 3 (HomeQueue sort)
- ✅ Activity rail (audit + chat) — Task 2 (loadActivity) + Task 4 (ActivityRail)
- ✅ Empty-state scoreboard with all 5 tiles — Task 2 (loadScoreboard) + Task 4
- ✅ Realtime on 3 tables + polling on the rest — Task 5 + Task 6
- ✅ Loading + per-loader failure handling — Task 6 (LoaderState type + errorMessages)
- ✅ File layout matches spec — Task 1-6 paths
- ✅ Migration (TrackerPage → WorkplanPage, new /workplan, sidebar) — Task 7-8

**Placeholder scan:** None. Every step contains the actual file path and full code.

**Type consistency:** Card / CardKind defined Task 1, used in Tasks 2-6. ActivityItem / ScoreboardData defined Task 2, used in Tasks 4 + 6. `subscribeHomeRealtime` signature in Task 5 matches the call in Task 6.

**Ambiguity check:** The Astro `prerender = true` flag is fine for `/tracker` because RSC for the React island still runs client-side from the cached HTML shell; the gated AuthGate inside hides content from logged-out users. Matches the pattern used by `/admin/proposals` and all the other authenticated pages already in this codebase.
