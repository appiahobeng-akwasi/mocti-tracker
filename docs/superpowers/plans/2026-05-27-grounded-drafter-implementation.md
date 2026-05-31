# Grounded Drafter Framework — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build one generic `/api/drafts/[kind]` route + a typed Drafter registry so every workflow can gain an AI "Draft with AI" assist as a small config entry, then wire two lead touchpoints: `weekly-highlights` (write-draft) and `proposals-review` "Brief me" (assist-only).

**Architecture:** A Drafter is a per-`kind` config: `authorize → ground (read record + grounding rows by id, service-role) → Gemini restates (never invents) → deterministic fallback when no key → parse to a structured draft`. The route never writes content rows — write-draft kinds hand the human a pre-fill that the existing `proposalMode` submit writes as a `publish_status='draft'` row; assist-only kinds return text. AI involvement is logged in a new `agent_runs` table and surfaced as a ✨ chip; `proposed_by` stays the human.

**Tech Stack:** Astro 6.3.5 (server routes, `prerender = false`), React 19, Supabase JS (service-role `supabaseAdmin` + anon user client), existing `lib/gemini.ts` (returns `null` without a key), `lib/rate-limit.ts` (`rateLimitOrReject`). No new dependencies.

**Reference spec:** `docs/superpowers/specs/2026-05-27-grounded-drafter-design.md`

**Verification:** This repo has no unit-test runner. The gate after every task is `cd app && pnpm build` (TypeScript type-check + bundle). Runtime behaviour is smoke-tested in the browser in the final task. "Test" below means "build clean + the stated manual check", not unit-test execution.

**Key environment fact:** `GEMINI_API_KEY` is **unset** in the deployed env, so `generateText()` returns `null` and the **deterministic fallback is the live path**. Every Drafter must produce a usable draft with no key. The fallback is therefore the default thing to verify.

---

## File map

**Create:**

```
app/src/lib/drafters/
  types.ts              # Drafter<TGround,TDraft>, DraftCtx, DraftResult
  route-helpers.ts      # verifyCaller, publishersForPillar, json (lifted from notify.ts)
  registry.ts           # REGISTRY: Record<string, Drafter<any, any>>
  weekly-highlights.ts  # Drafter config #1 (write-draft → weekly_highlights)
  proposals-review.ts   # Drafter config #2 (assist-only)
app/src/pages/api/drafts/
  [kind].ts             # generic POST route
  attribute.ts          # PATCH: stamp record_id onto an agent_runs row by runId
app/src/components/ui/
  AiDraftButton.tsx      # shared button + AiDraftNotice + fallback hint
```

**Modify:**

```
app/src/pages/api/proposals/notify.ts        # import lifted helpers (no behaviour change)
app/src/components/admin/DeliveryAdminPage.tsx # "Suggest highlights" on HighlightsTab
app/src/components/admin/ProposalsPage.tsx     # "Brief me" panel + ✨ chip + reject-with-reason
app/src/lib/database.types.ts                  # regenerate after the agent_runs migration
```

**Migration (via Supabase MCP `apply_migration`, name `agent_runs_provenance`) + snapshot under `supabase/snapshots/`.**

---

## Task 1: `agent_runs` provenance table

**Files:**
- Migration applied via Supabase MCP (name: `agent_runs_provenance`)
- Create snapshot: `supabase/snapshots/2026-05-27-agent-runs-provenance.sql`
- Modify (regenerate): `app/src/lib/database.types.ts`

- [ ] **Step 1: Apply the migration via the Supabase MCP**

Use the `apply_migration` tool (project_id `oijfuzxtewsszbuehojo`), name `agent_runs_provenance`, with this exact SQL:

```sql
create table public.agent_runs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  record_id   uuid,
  actor_id    uuid references public.profiles(id) on delete set null,
  used_gemini boolean not null,
  source      text not null check (source in ('gemini','fallback')),
  created_at  timestamptz not null default now()
);

alter table public.agent_runs enable row level security;

-- Insert happens only via the service-role client in the API route, which
-- bypasses RLS — so we add NO insert policy (clients cannot insert).
-- Admins/super_admins may read the provenance trail, mirroring audit_log.
create policy agent_runs_admin_read on public.agent_runs
  for select to authenticated
  using (public.is_admin());

create index agent_runs_record_idx on public.agent_runs (record_id);
create index agent_runs_created_idx on public.agent_runs (created_at desc);
```

- [ ] **Step 2: Verify the table + policy landed**

Use the Supabase MCP `execute_sql` (project_id `oijfuzxtewsszbuehojo`):

```sql
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='agent_runs' order by ordinal_position;
```
Expected 7 rows: id, kind, record_id, actor_id, used_gemini, source, created_at.

Then confirm RLS + policy:
```sql
select relrowsecurity from pg_class where relname='agent_runs';
select polname from pg_policy where polrelid='public.agent_runs'::regclass;
```
Expected: `relrowsecurity = true`; one policy `agent_runs_admin_read`.

- [ ] **Step 3: Save the snapshot file**

Write `supabase/snapshots/2026-05-27-agent-runs-provenance.sql` containing the exact SQL from Step 1, prefixed with a one-line comment:

```sql
-- Snapshot: agent_runs_provenance migration, applied 2026-05-27 via Supabase MCP.
-- Provenance log for the grounded Drafter framework. See
-- docs/superpowers/specs/2026-05-27-grounded-drafter-design.md.
create table public.agent_runs (
  -- … exact SQL from Step 1 …
);
```
(Paste the full Step 1 SQL after the comment block.)

- [ ] **Step 4: Regenerate database types**

Use the Supabase MCP `generate_typescript_types` (project_id `oijfuzxtewsszbuehojo`). The result is large; save it by parsing the returned JSON in Python and writing the `types` field to `app/src/lib/database.types.ts` (the same method used for every prior regeneration in this project). Verify `agent_runs` now appears:

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app/src/lib" && grep -c "agent_runs" database.types.ts
```
Expected: a non-zero count.

- [ ] **Step 5: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add supabase/snapshots/2026-05-27-agent-runs-provenance.sql app/src/lib/database.types.ts
git commit -m "drafter: agent_runs provenance table + regenerated types

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 2: Drafter types + shared route helpers

**Files:**
- Create: `app/src/lib/drafters/types.ts`
- Create: `app/src/lib/drafters/route-helpers.ts`

- [ ] **Step 1: Write `types.ts`**

Create `app/src/lib/drafters/types.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import type { ProposableTable } from '../proposals';

/*
  The grounded Drafter contract. A Drafter is a per-`kind` config the
  generic /api/drafts/[kind] route looks up and runs:
    authorize -> ground (read record + grounding rows by id) ->
    prompt -> (Gemini ?? fallback) -> parse -> structured draft.

  The route NEVER writes a content row. For write-draft kinds it returns
  the draft for the human to edit + submit through the existing
  proposalMode path; for assist-only kinds it returns text and writes
  nothing. See docs/superpowers/specs/2026-05-27-grounded-drafter-design.md.
*/

export interface DraftCtx {
  userId: string;
  userEmail: string | undefined;
  admin: SupabaseClient<Database>; // service-role, for grounding reads
  user: SupabaseClient<Database>;  // caller's JWT, for authz checks
}

export interface Drafter<TGround, TDraft> {
  kind: string;
  mode: 'write-draft' | 'assist-only';
  /* Required when mode === 'write-draft'. */
  proposalTarget?: ProposableTable;

  authorize: (input: unknown, ctx: DraftCtx) => Promise<boolean>;
  ground: (input: unknown, ctx: DraftCtx) => Promise<TGround | null>;
  prompt: (g: TGround) => { system: string; user: string };
  fallback: (g: TGround) => TDraft;
  parse: (text: string, g: TGround) => TDraft;
}

/* What the route returns to the client. */
export interface DraftResult<TDraft> {
  ok: true;
  draft: TDraft;
  usedGemini: boolean;
  source: 'gemini' | 'fallback';
  runId: string;
}
```

- [ ] **Step 2: Write `route-helpers.ts`**

Create `app/src/lib/drafters/route-helpers.ts`:

```ts
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';

/*
  Shared head for server routes that authenticate the caller with their
  Supabase JWT. Lifted from api/proposals/notify.ts so the drafts route
  and the notify endpoints share one copy.
*/

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export interface VerifiedCaller {
  userId: string;
  userEmail: string | undefined;
  user: SupabaseClient<Database>;
}

/*
  Verify the Bearer JWT and return the caller + a user-scoped client.
  Returns null when the token is missing/invalid or the server is
  misconfigured (caller should respond 401/500 accordingly — we return
  null and let the route choose the status).
*/
export async function verifyCaller(request: Request): Promise<VerifiedCaller | null> {
  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return null;

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnon) return null;

  const user = createClient<Database>(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data } = await user.auth.getUser(jwt);
  if (!data.user) return null;
  return { userId: data.user.id, userEmail: data.user.email, user };
}

/*
  Publishers for a pillar: admins + super_admins (any pillar) plus the
  sub_admins assigned to that pillar via profile_workstreams. Uses the
  service-role client because it reads across profiles. Lifted from
  notify.ts's inline logic.
*/
export async function publishersForPillar(
  admin: SupabaseClient<Database>,
  pillarId: string,
): Promise<Array<{ id: string; email: string; full_name: string | null }>> {
  const [adminProfilesR, subAssignR] = await Promise.all([
    admin.from('profiles').select('id, email, full_name, role').in('role', ['admin', 'super_admin']),
    admin.from('profile_workstreams').select('profile_id').eq('pillar_id', pillarId),
  ]);
  const adminProfiles = adminProfilesR.data ?? [];
  const subIds = (subAssignR.data ?? []).map((r) => r.profile_id);
  const subProfilesR =
    subIds.length > 0
      ? await admin.from('profiles').select('id, email, full_name, role').in('id', subIds).eq('role', 'sub_admin')
      : { data: [] as typeof adminProfiles };
  const merged = [...adminProfiles, ...((subProfilesR.data ?? []) as typeof adminProfiles)];
  return merged.map((p) => ({ id: p.id, email: p.email, full_name: p.full_name }));
}

/*
  True if userId is a publisher of the pillar (admin/super_admin or an
  assigned sub_admin). Used by Drafter.authorize.
*/
export async function isPublisherOfPillar(
  admin: SupabaseClient<Database>,
  userId: string,
  pillarId: string,
): Promise<boolean> {
  const publishers = await publishersForPillar(admin, pillarId);
  return publishers.some((p) => p.id === userId);
}
```

- [ ] **Step 3: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build (files compile; unused for now).

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/lib/drafters/types.ts app/src/lib/drafters/route-helpers.ts
git commit -m "drafter: Drafter contract + shared route helpers

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 3: `weekly-highlights` Drafter config

**Files:**
- Create: `app/src/lib/drafters/weekly-highlights.ts`

- [ ] **Step 1: Write the Drafter**

Create `app/src/lib/drafters/weekly-highlights.ts`:

```ts
import type { Drafter, DraftCtx } from './types';
import { isPublisherOfPillar } from './route-helpers';

/*
  weekly-highlights Drafter (mode: write-draft -> weekly_highlights).
  Surfaces delivery rows that moved in the trailing 7 days and drafts
  one-line wins for the Minister's Monday board. It restates real rows;
  it never invents a number. With no GEMINI_API_KEY the fallback emits a
  templated line per row, so the feature works today.
*/

const WINDOW_DAYS = 7;

interface MovedOutcome { id: string; title: string; current_value: number | null; target_value: number | null; metric_unit: string | null; pillar_id: string | null }
interface ClosedRisk { id: string; title: string; pillar_id: string | null }
interface MadeDecision { id: string; title: string; pillar_id: string | null }

export interface HighlightsGround {
  pillarId: string | null;
  movedOutcomes: MovedOutcome[];
  closedRisks: ClosedRisk[];
  madeDecisions: MadeDecision[];
}

export interface HighlightDraft {
  title: string;
  body: string;
  kind: 'win' | 'milestone';
  pillar_id: string | null;
  featured_from: string; // yyyy-mm-dd
  featured_until: string; // yyyy-mm-dd
}

interface Input { pillarId?: string }

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
function plusDaysIso(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export const weeklyHighlightsDrafter: Drafter<HighlightsGround, HighlightDraft[]> = {
  kind: 'weekly-highlights',
  mode: 'write-draft',
  proposalTarget: 'weekly_highlights',

  async authorize(input, ctx: DraftCtx) {
    const pillarId = (input as Input)?.pillarId;
    // Admins/super_admins publish any pillar; with a specific pillar we
    // also allow its assigned sub_admins. With no pillar, require admin.
    if (!pillarId) {
      const { data } = await ctx.user.from('profiles').select('role').eq('id', ctx.userId).maybeSingle();
      return data?.role === 'admin' || data?.role === 'super_admin';
    }
    return isPublisherOfPillar(ctx.admin, ctx.userId, pillarId);
  },

  async ground(input, ctx: DraftCtx): Promise<HighlightsGround | null> {
    const pillarId = (input as Input)?.pillarId ?? null;
    const windowStart = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();
    const windowStartDate = windowStart.slice(0, 10);

    let outcomesQ = ctx.admin
      .from('outcomes')
      .select('id, title, current_value, target_value, metric_unit, pillar_id, status, updated_at')
      .gte('updated_at', windowStart);
    let risksQ = ctx.admin
      .from('risks')
      .select('id, title, pillar_id, status, closed_at')
      .eq('status', 'closed')
      .gte('closed_at', windowStart);
    let decisionsQ = ctx.admin
      .from('decisions')
      .select('id, title, pillar_id, status, decision_date')
      .eq('status', 'made')
      .gte('decision_date', windowStartDate);

    if (pillarId) {
      outcomesQ = outcomesQ.eq('pillar_id', pillarId);
      risksQ = risksQ.eq('pillar_id', pillarId);
      decisionsQ = decisionsQ.eq('pillar_id', pillarId);
    }

    const [oR, rR, dR] = await Promise.all([outcomesQ, risksQ, decisionsQ]);

    const movedOutcomes: MovedOutcome[] = (oR.data ?? [])
      .filter((o) => o.status === 'achieved' || o.current_value != null)
      .map((o) => ({ id: o.id, title: o.title, current_value: o.current_value, target_value: o.target_value, metric_unit: o.metric_unit, pillar_id: o.pillar_id }));
    const closedRisks: ClosedRisk[] = (rR.data ?? []).map((r) => ({ id: r.id, title: r.title, pillar_id: r.pillar_id }));
    const madeDecisions: MadeDecision[] = (dR.data ?? []).map((d) => ({ id: d.id, title: d.title, pillar_id: d.pillar_id }));

    return { pillarId, movedOutcomes, closedRisks, madeDecisions };
  },

  prompt(g) {
    const rows = [
      ...g.movedOutcomes.map((o) => `OUTCOME ${o.id}: "${o.title}" — current ${o.current_value ?? '?'} of target ${o.target_value ?? '?'} ${o.metric_unit ?? ''}`.trim()),
      ...g.closedRisks.map((r) => `RISK-CLOSED ${r.id}: "${r.title}"`),
      ...g.madeDecisions.map((d) => `DECISION-MADE ${d.id}: "${d.title}"`),
    ].join('\n');
    return {
      system:
        'You write one-line wins for a government Minister\'s weekly board. ' +
        'Summarise ONLY the rows provided. Cite each source row id in the body in parentheses, e.g. (outcome <id>). ' +
        'Never invent a number, name, or outcome that is not in the rows. ' +
        'Return a JSON array of objects: {"title": string (<=70 chars), "body": string (<=160 chars), "kind": "win"|"milestone"}. Return ONLY the JSON array.',
      user: `Rows that moved in the last ${WINDOW_DAYS} days:\n${rows}`,
    };
  },

  fallback(g): HighlightDraft[] {
    const ff = todayIso();
    const fu = plusDaysIso(WINDOW_DAYS);
    const out: HighlightDraft[] = [];
    for (const o of g.movedOutcomes) {
      const metric = o.metric_unit ? ` ${o.metric_unit}` : '';
      const progress = o.current_value != null && o.target_value != null
        ? `reached ${o.current_value} of ${o.target_value}${metric}`
        : 'progressed this week';
      out.push({ title: o.title, body: `${o.title} ${progress} (outcome ${o.id})`, kind: 'milestone', pillar_id: o.pillar_id, featured_from: ff, featured_until: fu });
    }
    for (const r of g.closedRisks) {
      out.push({ title: `Risk closed: ${r.title}`, body: `Risk "${r.title}" was closed (risk ${r.id})`, kind: 'win', pillar_id: r.pillar_id, featured_from: ff, featured_until: fu });
    }
    for (const d of g.madeDecisions) {
      out.push({ title: `Decision made: ${d.title}`, body: `Decision "${d.title}" was taken (decision ${d.id})`, kind: 'milestone', pillar_id: d.pillar_id, featured_from: ff, featured_until: fu });
    }
    return out;
  },

  parse(text, g): HighlightDraft[] {
    const ff = todayIso();
    const fu = plusDaysIso(WINDOW_DAYS);
    // Best-effort JSON extraction; on any parse failure, degrade to fallback.
    try {
      const jsonStart = text.indexOf('[');
      const jsonEnd = text.lastIndexOf(']');
      if (jsonStart === -1 || jsonEnd === -1) return this.fallback(g);
      const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as Array<{ title?: string; body?: string; kind?: string }>;
      const pillarForBody = g.pillarId; // best-effort: single-pillar runs tag rows directly
      const drafts = parsed
        .filter((p) => p.title && p.body)
        .map((p): HighlightDraft => ({
          title: String(p.title).slice(0, 70),
          body: String(p.body).slice(0, 160),
          kind: p.kind === 'win' ? 'win' : 'milestone', // clamp to the two allowed values
          pillar_id: pillarForBody,
          featured_from: ff,
          featured_until: fu,
        }));
      return drafts.length > 0 ? drafts : this.fallback(g);
    } catch {
      return this.fallback(g);
    }
  },
};
```

- [ ] **Step 2: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build. (If TS complains a column doesn't exist on `outcomes`/`risks`/`decisions`, confirm names against `database.types.ts` — `closed_at` on risks, `decision_date` on decisions, `current_value`/`target_value`/`metric_unit` on outcomes are all present per the spec's grounding tables.)

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/lib/drafters/weekly-highlights.ts
git commit -m "drafter: weekly-highlights config (write-draft, fallback-safe)

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 4: `proposals-review` Drafter config

**Files:**
- Create: `app/src/lib/drafters/proposals-review.ts`

- [ ] **Step 1: Write the Drafter**

Create `app/src/lib/drafters/proposals-review.ts`:

```ts
import type { Drafter, DraftCtx } from './types';
import { isPublisherOfPillar } from './route-helpers';
import type { ProposableTable } from '../proposals';

/*
  proposals-review Drafter (mode: assist-only — writes NOTHING). Briefs a
  reviewer on one draft row so they don't have to open the source table:
  a plain summary, a mechanical readiness checklist, and a suggested
  decision. Grounded entirely in the loaded row. With no key the fallback
  returns a structured field dump (still removes the context switch).
*/

// Title field + fixed pillar per proposable table (mirrors proposals/notify.ts).
const TITLE_FIELD: Record<ProposableTable, string> = {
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
const FIXED_PILLAR: Partial<Record<ProposableTable, string>> = {
  pipeline_engagements: 'p1',
  partners: 'p2',
  recognised_days: 'p4',
  principal_moments: 'p4',
};

export interface ReviewGround {
  table: ProposableTable;
  row: Record<string, unknown>;
  proposerName: string | null;
  siblingTitles: string[];
}

export interface ReviewDraft {
  summary: string;
  checklist: string[];
  suggestion: string;
}

interface Input { table?: ProposableTable; recordId?: string }

function isProposable(t: string | undefined): t is ProposableTable {
  return !!t && t in TITLE_FIELD;
}

async function pillarOf(table: ProposableTable, row: Record<string, unknown>): Promise<string | null> {
  return FIXED_PILLAR[table] ?? ((row.pillar_id as string | null) ?? null);
}

export const proposalsReviewDrafter: Drafter<ReviewGround, ReviewDraft> = {
  kind: 'proposals-review',
  mode: 'assist-only',

  async authorize(input, ctx: DraftCtx) {
    const { table, recordId } = (input as Input) ?? {};
    if (!isProposable(table) || !recordId) return false;
    // Load just the pillar to authorize. Admins pass; sub_admins must own the pillar.
    const { data } = await ctx.admin.from(table as ProposableTable).select('*').eq('id', recordId).maybeSingle();
    if (!data) return false;
    const pillar = await pillarOf(table, data as Record<string, unknown>);
    if (!pillar) {
      const { data: prof } = await ctx.user.from('profiles').select('role').eq('id', ctx.userId).maybeSingle();
      return prof?.role === 'admin' || prof?.role === 'super_admin';
    }
    return isPublisherOfPillar(ctx.admin, ctx.userId, pillar);
  },

  async ground(input, ctx: DraftCtx): Promise<ReviewGround | null> {
    const { table, recordId } = input as Input;
    if (!isProposable(table) || !recordId) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: row } = await (ctx.admin.from(table) as any).select('*').eq('id', recordId).maybeSingle();
    if (!row) return null;

    let proposerName: string | null = null;
    const proposerId = (row as Record<string, unknown>).proposed_by as string | null;
    if (proposerId) {
      const { data: p } = await ctx.admin.from('profiles').select('full_name, email').eq('id', proposerId).maybeSingle();
      proposerName = p?.full_name ?? p?.email ?? null;
    }

    const titleField = TITLE_FIELD[table];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: siblings } = await (ctx.admin.from(table) as any)
      .select(titleField)
      .eq('publish_status', 'published')
      .limit(50);
    const siblingTitles = (siblings ?? [])
      .map((s: Record<string, unknown>) => String(s[titleField] ?? ''))
      .filter(Boolean);

    return { table, row: row as Record<string, unknown>, proposerName, siblingTitles };
  },

  prompt(g) {
    return {
      system:
        'You brief a reviewer on a single draft record before they approve or reject it. ' +
        'Use ONLY the fields in the record. If a fact is not present, say "cannot tell from the record". ' +
        'Return JSON: {"summary": string (2-3 sentences), "checklist": string[] (mechanical gaps you can SEE — empty body, missing date, duplicate of a published sibling title; [] if none), "suggestion": string (one line: approve, or hold for a fix, with the reason)}. Return ONLY the JSON object.',
      user:
        `Table: ${g.table}\nProposer: ${g.proposerName ?? 'unknown'}\n` +
        `Record: ${JSON.stringify(g.row)}\n` +
        `Existing published titles in this table: ${g.siblingTitles.slice(0, 30).join(' | ') || '(none)'}`,
    };
  },

  fallback(g): ReviewDraft {
    // Structured field dump, no prose — still saves the context switch.
    const skip = new Set(['id', 'created_at', 'updated_at', 'publish_status', 'proposed_by', 'published_by', 'published_at', 'rejection_reason']);
    const lines = Object.entries(g.row)
      .filter(([k, v]) => !skip.has(k) && v != null && v !== '')
      .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
    return {
      summary: `Draft in ${g.table} from ${g.proposerName ?? 'unknown'}. AI prose unavailable — showing the record's fields.`,
      checklist: lines,
      suggestion: 'Review the fields above and approve or reject.',
    };
  },

  parse(text, g): ReviewDraft {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return this.fallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<ReviewDraft>;
      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary : this.fallback(g).summary,
        checklist: Array.isArray(parsed.checklist) ? parsed.checklist.map(String) : [],
        suggestion: typeof parsed.suggestion === 'string' ? parsed.suggestion : '',
      };
    } catch {
      return this.fallback(g);
    }
  },
};
```

- [ ] **Step 2: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/lib/drafters/proposals-review.ts
git commit -m "drafter: proposals-review config (assist-only brief + fallback)

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 5: Drafter registry

**Files:**
- Create: `app/src/lib/drafters/registry.ts`

- [ ] **Step 1: Write the registry**

Create `app/src/lib/drafters/registry.ts`:

```ts
import type { Drafter } from './types';
import { weeklyHighlightsDrafter } from './weekly-highlights';
import { proposalsReviewDrafter } from './proposals-review';

/*
  The Drafter registry. Adding a workflow's AI assist = add its config
  here. The generic /api/drafts/[kind] route looks up by `kind`.
*/
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const REGISTRY: Record<string, Drafter<any, any>> = {
  [weeklyHighlightsDrafter.kind]: weeklyHighlightsDrafter,
  [proposalsReviewDrafter.kind]: proposalsReviewDrafter,
};
```

- [ ] **Step 2: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/lib/drafters/registry.ts
git commit -m "drafter: registry wiring the two lead configs

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 6: The generic route + attribute endpoint

**Files:**
- Create: `app/src/pages/api/drafts/[kind].ts`
- Create: `app/src/pages/api/drafts/attribute.ts`

- [ ] **Step 1: Write `[kind].ts`**

Create `app/src/pages/api/drafts/[kind].ts`:

```ts
import type { APIRoute } from 'astro';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import { generateText } from '../../../lib/gemini';
import { REGISTRY } from '../../../lib/drafters/registry';
import { verifyCaller, json } from '../../../lib/drafters/route-helpers';
import type { DraftCtx } from '../../../lib/drafters/types';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
  const kind = params.kind ?? '';
  const drafter = REGISTRY[kind];
  if (!drafter) return json({ ok: false, error: 'unknown kind' }, 400);

  const limited = await rateLimitOrReject(request, `drafts-${kind}`, { windowSecs: 60, maxHits: 10 });
  if (limited) return limited;

  const caller = await verifyCaller(request);
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { input?: unknown; dryRun?: boolean };
  try {
    body = (await request.json()) as { input?: unknown; dryRun?: boolean };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  const input = body.input ?? {};

  const ctx: DraftCtx = {
    userId: caller.userId,
    userEmail: caller.userEmail,
    admin: supabaseAdmin,
    user: caller.user,
  };

  const allowed = await drafter.authorize(input, ctx);
  if (!allowed) return json({ ok: false, error: 'forbidden' }, 403);

  const ground = await drafter.ground(input, ctx);
  if (ground === null) return json({ ok: false, error: 'record not found' }, 404);

  const { system, user } = drafter.prompt(ground);
  const raw = body.dryRun ? null : await generateText({ system, prompt: user });
  const draft = raw ? drafter.parse(raw, ground) : drafter.fallback(ground);
  const usedGemini = !!raw;
  const source = usedGemini ? 'gemini' : 'fallback';

  // Provenance — best-effort; never blocks the response. record_id is
  // stamped later by /api/drafts/attribute for write-draft kinds.
  let runId: string | null = null;
  try {
    const { data } = await supabaseAdmin
      .from('agent_runs')
      .insert({ kind, record_id: null, actor_id: caller.userId, used_gemini: usedGemini, source })
      .select('id')
      .maybeSingle();
    runId = data?.id ?? null;
  } catch {
    // swallow — provenance is best-effort
  }

  return json({ ok: true, draft, usedGemini, source, runId });
};
```

- [ ] **Step 2: Write `attribute.ts`**

Create `app/src/pages/api/drafts/attribute.ts`:

```ts
import type { APIRoute } from 'astro';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import { verifyCaller, json } from '../../../lib/drafters/route-helpers';

export const prerender = false;

/*
  PATCH /api/drafts/attribute  { runId, recordId }
  Stamps the agent_runs row (created at draft time with record_id=null)
  with the id of the row the human just submitted, so the proposals
  queue can show the ✨ AI-drafted chip. Authorization: the run's
  actor_id must equal the caller (you can only attribute your own runs).
  Best-effort from the client's point of view.
*/
export const PATCH: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'drafts-attribute', { windowSecs: 60, maxHits: 30 });
  if (limited) return limited;

  const caller = await verifyCaller(request);
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { runId?: string; recordId?: string };
  try {
    body = (await request.json()) as { runId?: string; recordId?: string };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  if (!body.runId || !body.recordId) return json({ ok: false, error: 'missing runId or recordId' }, 400);

  const { error } = await supabaseAdmin
    .from('agent_runs')
    .update({ record_id: body.recordId })
    .eq('id', body.runId)
    .eq('actor_id', caller.userId); // can only attribute your own run
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true });
};
```

- [ ] **Step 3: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build; the prerender list should not include `/api/drafts/*` (they're server routes).

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/pages/api/drafts/
git commit -m "drafter: generic /api/drafts/[kind] route + attribute endpoint

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 7: Refactor notify.ts onto the shared helpers

**Files:**
- Modify: `app/src/pages/api/proposals/notify.ts`

- [ ] **Step 1: Swap the inline auth head for `verifyCaller`**

In `app/src/pages/api/proposals/notify.ts`, add the import near the top:

```ts
import { verifyCaller } from '../../../lib/drafters/route-helpers';
```

Then replace this block (the JWT + user-client section, currently after the rate-limit guard):

```ts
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
```

with:

```ts
  const caller = await verifyCaller(request);
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);
```

Leave the `json()` helper defined in notify.ts as-is (route-helpers also exports one; that's fine — they're identical and each file imports its own; do NOT remove notify.ts's local `json` unless every usage is migrated). To keep this task minimal and safe, KEEP notify.ts's local `json` and only swap the auth block. If `createClient` / `Database` imports become unused after the swap, remove those specific unused imports (the build will flag them).

- [ ] **Step 2: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build. If the build flags `createClient` or `Database` as unused, delete those import lines and rebuild.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/pages/api/proposals/notify.ts
git commit -m "drafter: notify.ts reuses verifyCaller (de-dupe, no behaviour change)

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 8: Shared `AiDraftButton` component

**Files:**
- Create: `app/src/components/ui/AiDraftButton.tsx`

- [ ] **Step 1: Write the component**

Create `app/src/components/ui/AiDraftButton.tsx`:

```tsx
import { useState } from 'react';
import { supabase } from '../../lib/supabase';

/*
  Shared "Draft with AI" affordance. POSTs to /api/drafts/{kind} with the
  caller's JWT, shows a busy state, and hands the structured draft back to
  the caller via onDraft. The caller decides how to render it (pre-fill a
  modal field vs a read-only panel). Degrades silently: when the server
  used the deterministic fallback (no GEMINI_API_KEY), the hint explains
  why the prose is plainer.
*/
export function AiDraftButton<TDraft>({
  kind,
  input,
  label,
  onDraft,
  className,
}: {
  kind: string;
  input: unknown;
  label: string;
  onDraft: (draft: TDraft, meta: { source: 'gemini' | 'fallback'; runId: string | null }) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const token = sessionRes.session?.access_token;
      if (!token) {
        setError('Not signed in.');
        return;
      }
      const resp = await fetch(`/api/drafts/${kind}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        draft?: TDraft;
        source?: 'gemini' | 'fallback';
        runId?: string | null;
        error?: string;
      };
      if (!resp.ok || !body.ok || body.draft === undefined) {
        setError(body.error ?? `Request failed (${resp.status}).`);
        return;
      }
      onDraft(body.draft, { source: body.source ?? 'fallback', runId: body.runId ?? null });
    } catch {
      setError('Could not reach the drafter.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className={
          className ??
          'inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50'
        }
      >
        <span aria-hidden>✨</span> {busy ? 'Drafting…' : label}
      </button>
      {error && <span className="text-[11px] text-status-blocked">{error}</span>}
    </div>
  );
}

/*
  The "AI draft — verify" notice + optional fallback hint. Rendered above
  any AI-prefilled field/panel so the human-edit gate looks identical
  everywhere.
*/
export function AiDraftNotice({ source }: { source: 'gemini' | 'fallback' }) {
  return (
    <p className="mb-1.5 inline-flex items-center gap-1.5 rounded-sm bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
      <span aria-hidden>✨</span> AI draft — verify
      {source === 'fallback' && (
        <span className="normal-case tracking-normal text-muted">· AI offline, generated from your data</span>
      )}
    </p>
  );
}
```

- [ ] **Step 2: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/components/ui/AiDraftButton.tsx
git commit -m "drafter: shared AiDraftButton + AiDraftNotice

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 9: Wire "Suggest highlights" into DeliveryAdminPage

**Files:**
- Modify: `app/src/components/admin/DeliveryAdminPage.tsx`

Context: `HighlightsTab` (around line 869) renders a `+ New highlight` button and a `HighlightModal` (around line 950) that inserts into `weekly_highlights`. We add a "Suggest highlights" button that calls the drafter and opens the modal pre-filled with the first suggestion; remaining suggestions queue so the user can save each in turn.

- [ ] **Step 1: Import the button + draft type at the top of the file**

Add to the imports in `app/src/components/admin/DeliveryAdminPage.tsx`:

```ts
import { AiDraftButton } from '../ui/AiDraftButton';
import type { HighlightDraft } from '../../lib/drafters/weekly-highlights';
```

- [ ] **Step 2: Add the button + queue state to `HighlightsTab`**

In `HighlightsTab`, add state for queued AI suggestions and a meta flag, just below the existing `const [modal, setModal] = useState…`:

```tsx
  const [aiQueue, setAiQueue] = useState<HighlightDraft[]>([]);
  const [aiSource, setAiSource] = useState<'gemini' | 'fallback' | null>(null);
```

Then replace the header row (the `<div className="mb-3 flex items-center justify-between gap-3">` block) with:

```tsx
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} highlights</p>
        <div className="flex items-center gap-2">
          <AiDraftButton<HighlightDraft[]>
            kind="weekly-highlights"
            input={{}}
            label="Suggest highlights"
            onDraft={(drafts, meta) => {
              if (drafts.length === 0) {
                setAiSource(meta.source);
                window.alert('Nothing moved this week — no highlights to suggest.');
                return;
              }
              setAiSource(meta.source);
              const [first, ...rest] = drafts;
              setAiQueue(rest);
              setModal({ open: true, row: prefillRow(first) });
            }}
          />
          <Button onClick={() => setModal({ open: true })}>+ New highlight</Button>
        </div>
      </div>
```

- [ ] **Step 3: Add the `prefillRow` helper inside `HighlightsTab`**

The `HighlightModal` takes a `row?: Highlight` (a full `weekly_highlights` row). The AI draft is a partial; build a partial row object the modal can edit. Add this helper inside `HighlightsTab` (above the `return`):

```tsx
  // Turn an AI HighlightDraft into the partial row shape HighlightModal edits.
  // id is empty so the modal treats it as an insert; the human edits then saves.
  function prefillRow(d: HighlightDraft): Highlight {
    return {
      id: '',
      title: d.title,
      body: d.body,
      kind: d.kind,
      pillar_id: d.pillar_id,
      featured_from: d.featured_from,
      featured_until: d.featured_until,
      created_at: new Date().toISOString(),
      created_by: null,
      proposed_by: null,
      publish_status: 'draft',
      published_at: null,
      published_by: null,
      rejection_reason: null,
      updated_at: new Date().toISOString(),
    } as Highlight;
  }
```

(If TS reports a missing/extra field vs the real `weekly_highlights` Row, adjust to match `database.types.ts` exactly — every Row column must be present.)

- [ ] **Step 4: Chain the queue + show the notice on save**

Find where `HighlightModal` is rendered in `HighlightsTab` (around line 936) and update its `onClose`/`onSaved` so that after saving one AI suggestion, the next queued one opens. Replace the `<HighlightModal … />` props with:

```tsx
      <HighlightModal
        open={modal.open}
        row={modal.row}
        pillars={pillars}
        aiNoticeSource={modal.row && modal.row.id === '' ? aiSource : null}
        onClose={() => { setModal({ open: false }); setAiQueue([]); }}
        onSaved={() => {
          load();
          if (aiQueue.length > 0) {
            const [next, ...rest] = aiQueue;
            setAiQueue(rest);
            setModal({ open: true, row: prefillRow(next) });
          } else {
            setModal({ open: false });
            setAiSource(null);
          }
        }}
      />
```

(Match the existing `HighlightModal` prop names — if it already takes `onClose`/`onSaved`/`pillars`, keep those identical; only add `aiNoticeSource`.)

- [ ] **Step 5: Render the notice inside `HighlightModal`**

In `HighlightModal` (around line 950), add `aiNoticeSource` to its props type and render `AiDraftNotice` at the top of the form. Add the import at the top of the file:

```ts
import { AiDraftButton, AiDraftNotice } from '../ui/AiDraftButton';
```

(Adjust the Step-1 import to this combined form.) Add to `HighlightModal`'s props:

```ts
  aiNoticeSource?: 'gemini' | 'fallback' | null;
```

And immediately inside the modal's form/body, before the first field:

```tsx
      {aiNoticeSource && <AiDraftNotice source={aiNoticeSource} />}
```

- [ ] **Step 6: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/components/admin/DeliveryAdminPage.tsx
git commit -m "drafter: Suggest highlights button on the delivery highlights tab

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 10: Wire "Brief me" + ✨ chip + reject reason into ProposalsPage

**Files:**
- Modify: `app/src/components/admin/ProposalsPage.tsx`

Context: `ProposalsPage` loads draft rows, renders each with Approve/Reject (`approve()` ~line 177, `reject()` ~line 194). We add: (a) a "Brief me" button per row that shows an inline AI brief, (b) a ✨ chip on rows that were AI-drafted (from `agent_runs`), (c) capture of a reject reason into `rejection_reason`.

- [ ] **Step 1: Add imports**

At the top of `app/src/components/admin/ProposalsPage.tsx`:

```ts
import { AiDraftButton, AiDraftNotice } from '../ui/AiDraftButton';
import type { ReviewDraft } from '../../lib/drafters/proposals-review';
```

- [ ] **Step 2: Load AI-drafted record ids alongside the queue**

In the `load()` function, after the proposals are merged and `setProposals(merged)` is called, add a parallel fetch of recent `agent_runs` and store the set of AI-touched record ids. First add state near the other `useState`s:

```tsx
  const [aiRecordIds, setAiRecordIds] = useState<Set<string>>(new Set());
```

Then at the end of the successful `load()` (after `setProfilesById(...)`), add:

```tsx
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data: runs } = await supabase
        .from('agent_runs')
        .select('record_id')
        .not('record_id', 'is', null)
        .gte('created_at', since);
      setAiRecordIds(new Set((runs ?? []).map((r) => r.record_id as string)));
```

- [ ] **Step 3: Per-row brief state**

Add state to hold the open brief (one at a time keeps it simple):

```tsx
  const [brief, setBrief] = useState<{ id: string; data: ReviewDraft; source: 'gemini' | 'fallback' } | null>(null);
```

- [ ] **Step 4: Render the ✨ chip + Brief me button + brief panel per row**

In the row markup (where each proposal renders its title + Approve/Reject), add the chip next to the title:

```tsx
                {aiRecordIds.has(p.id) && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-2" title="AI-assisted draft">
                    <span aria-hidden>✨</span> AI-drafted
                  </span>
                )}
```

In the row's action area (next to Approve/Reject), add:

```tsx
                <AiDraftButton<ReviewDraft>
                  kind="proposals-review"
                  input={{ table: p.table, recordId: p.id }}
                  label="Brief me"
                  onDraft={(data, meta) => setBrief({ id: p.id, data, source: meta.source })}
                />
```

And below the row (or in an expanded area when `brief?.id === p.id`), render the brief:

```tsx
                {brief?.id === p.id && (
                  <div className="col-span-full mt-2 rounded-md border border-border bg-surface-2 px-3 py-2.5">
                    <AiDraftNotice source={brief.source} />
                    <p className="text-[12.5px] text-text">{brief.data.summary}</p>
                    {brief.data.checklist.length > 0 && (
                      <ul className="mt-1.5 list-disc pl-4 text-[11.5px] text-text-2">
                        {brief.data.checklist.map((c, i) => <li key={i}>{c}</li>)}
                      </ul>
                    )}
                    {brief.data.suggestion && (
                      <p className="mt-1.5 font-mono text-[11px] text-text-2">{brief.data.suggestion}</p>
                    )}
                  </div>
                )}
```

(Adapt the grid wrapper as needed so the panel spans the row; the exact container classes depend on the existing row layout — keep it visually consistent with the existing card.)

- [ ] **Step 5: Capture a reject reason into `rejection_reason`**

Update `reject()` so the reviewer can supply a reason (pre-filled from the brief's suggestion if present) and it persists:

```tsx
  async function reject(p: Proposal) {
    if (busyId) return;
    const suggested = brief?.id === p.id ? brief.data.suggestion : '';
    const reason = window.prompt(
      `Reject "${p.title}"? Optional reason for the proposer:`,
      suggested,
    );
    if (reason === null) return; // cancelled
    setBusyId(p.id);
    setError(null);
    const { error: dbError } = await supabase
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .from(p.table as any)
      .update({ publish_status: 'rejected', rejection_reason: reason.trim() || null })
      .eq('id', p.id);
    setBusyId(null);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    setProposals((rows) => rows.filter((r) => !(r.table === p.table && r.id === p.id)));
  }
```

- [ ] **Step 6: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/components/admin/ProposalsPage.tsx
git commit -m "drafter: Brief me + AI-drafted chip + reject reason in proposals queue

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 11: Wire attribution from the highlight save path

**Files:**
- Modify: `app/src/components/admin/DeliveryAdminPage.tsx`

Context: when an AI-suggested highlight is saved, we want to stamp the `agent_runs` row with the new record id so the ✨ chip shows. The draft route returned a `runId` in Task 9's `onDraft` meta — thread it through to the save.

- [ ] **Step 1: Capture the runId when the AI suggestion arrives**

In `HighlightsTab`, extend the AI state to remember the runId for the current suggestion batch:

```tsx
  const [aiRunId, setAiRunId] = useState<string | null>(null);
```

In the `AiDraftButton` `onDraft` callback (Task 9 Step 2), also store it:

```tsx
            onDraft={(drafts, meta) => {
              setAiSource(meta.source);
              setAiRunId(meta.runId);
              if (drafts.length === 0) {
                window.alert('Nothing moved this week — no highlights to suggest.');
                return;
              }
              const [first, ...rest] = drafts;
              setAiQueue(rest);
              setModal({ open: true, row: prefillRow(first) });
            }}
```

- [ ] **Step 2: After a successful AI-origin save, call attribute**

`HighlightModal.onSaved` doesn't currently return the new row id. The simplest correct approach: have `HighlightModal` pass the inserted id to `onSaved`. Locate `HighlightModal`'s insert (around line 1012: `await supabase.from('weekly_highlights').insert(payload)`) and change it to return the id, then pass it to `onSaved`:

```ts
    // inside HighlightModal save handler — capture the new id on insert
    let savedId: string | undefined = row?.id || undefined;
    if (row && row.id) {
      const { error: dbError } = await supabase.from('weekly_highlights').update(payload).eq('id', row.id);
      if (dbError) { setError(dbError.message); setBusy(false); return; }
    } else {
      const { data: ins, error: dbError } = await supabase.from('weekly_highlights').insert(payload).select('id').maybeSingle();
      if (dbError) { setError(dbError.message); setBusy(false); return; }
      savedId = ins?.id;
    }
    onSaved(savedId);
```

Update `HighlightModal`'s `onSaved` prop type to `(savedId?: string) => void`.

Then in `HighlightsTab`'s `onSaved` handler (Task 9 Step 4), fire attribution for AI-origin saves:

```tsx
        onSaved={(savedId?: string) => {
          load();
          if (aiRunId && savedId) {
            void attributeRun(aiRunId, savedId);
            setAiRunId(null); // only the first save in a batch carries the run
          }
          if (aiQueue.length > 0) {
            const [next, ...rest] = aiQueue;
            setAiQueue(rest);
            setModal({ open: true, row: prefillRow(next) });
          } else {
            setModal({ open: false });
            setAiSource(null);
          }
        }}
```

Add the `attributeRun` helper at the top level of the file (module scope, near other helpers):

```ts
async function attributeRun(runId: string, recordId: string): Promise<void> {
  try {
    const { data: sessionRes } = await supabase.auth.getSession();
    const token = sessionRes.session?.access_token;
    if (!token) return;
    await fetch('/api/drafts/attribute', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ runId, recordId }),
    });
  } catch {
    // best-effort provenance
  }
}
```

(Ensure `supabase` is imported in the file — it already is, since the tab queries it.)

- [ ] **Step 3: Build + commit**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build.

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker"
git add app/src/components/admin/DeliveryAdminPage.tsx
git commit -m "drafter: stamp agent_runs.record_id on AI-origin highlight save

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>"
```

---

## Task 12: Final build, push, smoke test

- [ ] **Step 1: Full build**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker/app" && pnpm build
```
Expected: clean build, no TypeScript errors.

- [ ] **Step 2: Push**

```bash
cd "/Users/akwasiappiah/Desktop/Digital Delivery Tracker" && git push origin main
```
(Vercel auto-deploys. If working on a branch, push the branch and open a PR instead.)

- [ ] **Step 3: Probe the route is live (after ~60s deploy)**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://trackerdelivery.delivery/api/drafts/weekly-highlights -H 'content-type: application/json' -d '{"input":{}}'
```
Expected: `401` (unauthorized — no JWT). A 401, not a 404, confirms the route exists and the auth guard fires.

- [ ] **Step 4: Browser smoke (signed in as super-admin)**

`GEMINI_API_KEY` is unset, so every check below exercises the **fallback** path — that's intended.

- [ ] Open `/admin/delivery` → Highlights tab → click **✨ Suggest highlights**. Either the `HighlightModal` opens pre-filled with a templated highlight (with the "✨ AI draft — verify · AI offline, generated from your data" notice), or an alert says "Nothing moved this week" if no outcomes/risks/decisions moved in 7 days. To force content, edit a recent outcome's `current_value` (or close a risk) in the last 7 days, then retry.
- [ ] Save the suggested highlight → it lands in `/admin/proposals` as a draft.
- [ ] In `/admin/proposals`, the saved highlight row shows the **✨ AI-drafted** chip.
- [ ] Click **✨ Brief me** on any draft row → an inline brief panel renders (fallback = the record's fields listed).
- [ ] Click **Reject** on a draft → the prompt appears (pre-filled with the suggestion if a brief was open) → reject → confirm the row leaves the queue. Verify the reason persisted:

```sql
-- via Supabase MCP execute_sql (project_id oijfuzxtewsszbuehojo); pick a rejected row's table
select id, publish_status, rejection_reason from public.weekly_highlights where publish_status='rejected' order by updated_at desc limit 3;
```
Expected: the `rejection_reason` column holds the typed text.

- [ ] Verify provenance:

```sql
select kind, record_id, used_gemini, source, created_at from public.agent_runs order by created_at desc limit 5;
```
Expected: rows for `weekly-highlights` and `proposals-review`, `used_gemini=false`, `source='fallback'`; the highlights run that was saved has a non-null `record_id`.

- [ ] **Step 5: Done — mark complete**

No code change. The framework is live; the remaining five touchpoints are follow-on config entries per the spec's rollout section.

---

## Self-review notes

**Spec coverage:**
- ✅ Drafter contract — Task 2 (`types.ts`)
- ✅ Generic route (authorize→ground→Gemini→fallback→parse, never writes) — Task 6
- ✅ Shared helpers lifted from notify.ts — Task 2 + Task 7
- ✅ `agent_runs` table + RLS + types — Task 1
- ✅ runId attribution (null at draft, stamped via PATCH by runId) — Task 6 + Task 11
- ✅ weekly-highlights config (write-draft, fallback) — Task 3
- ✅ proposals-review config (assist-only, fallback) — Task 4
- ✅ registry — Task 5
- ✅ AiDraftButton + AiDraftNotice + fallback hint — Task 8
- ✅ "Suggest highlights" wiring + queue + notice — Task 9
- ✅ "Brief me" + ✨ chip + reject reason → rejection_reason — Task 10
- ✅ Deterministic fallback is the live/test path (no key) — Tasks 3,4 + Task 12 smoke
- ✅ Per-kind rate cap (`drafts-${kind}`, 10/min) — Task 6
- ✅ Security: server-only Gemini, service-role grounding, enum clamp in parse — Tasks 3,4,6

**Placeholder scan:** none — every step has exact paths + full code. The two "adjust to match database.types.ts" notes are guarded fallbacks for column-name drift, not placeholders (the expected columns are named).

**Type consistency:** `HighlightDraft` (Task 3) imported in Task 9/11; `ReviewDraft` (Task 4) imported in Task 10; `Drafter`/`DraftCtx` (Task 2) used in Tasks 3,4,6; `verifyCaller`/`isPublisherOfPillar`/`json` (Task 2) used in Tasks 4,6,7; `REGISTRY` (Task 5) used in Task 6; `runId` returned by Task 6, consumed in Task 11. Consistent.

**Note for the implementer:** Task 9 and Task 11 both edit `DeliveryAdminPage.tsx` and Task 11 depends on Task 9's structure — do them in order. Task 11 changes `HighlightModal.onSaved` to pass the new id; make sure both the prop type and every call site update together (the build will catch a mismatch).
