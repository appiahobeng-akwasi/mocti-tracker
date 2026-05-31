# Grounded Drafter framework · design

**Date:** 2026-05-27
**Status:** Approved — ready for implementation plan
**Author:** Akwasi Appiah Obeng + Claude (brainstorming session)
**Prior art:** `docs/superpowers/specs/2026-05-26-rbac-and-minister-calendar-design.md` (propose→approve rails), the agentic-touchpoint-map workflow (7-touchpoint analysis, summarised in § Appendix).

## Problem

The user wants agentic value in *every* workflow without building a bespoke agent per workflow. A prior parallel analysis found that 6 of 7 high-value touchpoints are structurally identical: read one record + its grounding rows by id → ask Gemini to *restate* (never invent) them → produce a `publish_status='draft'` row a human approves in the existing `/admin/proposals` queue. The app already ships that exact pipe twice (`api/notify-assignee.ts`, `api/cron/weekly-digest.ts`) and the draft→approve rails already carry 10 proposable tables.

## Goal

Build **one** generic, grounded "Drafter" framework — a single `/api/drafts/[kind]` route + a typed per-workflow config registry — so each new agentic assist is a ~30-line config entry plus a shared "Draft with AI" button, not a new endpoint or a new agent. Ship the framework + two lead touchpoints to prove two shapes (write-draft and assist-only).

## Non-goals

- No autonomous action. The model never publishes and, for write-draft kinds, never writes at all — the human's existing submit writes the draft, a publisher approves it.
- No new approval surface. Everything rides the existing `/admin/proposals` queue (write-draft) or the page's existing Approve/Reject buttons (assist-only).
- No synthetic auth identity. `proposed_by` stays the human; AI involvement is recorded as provenance, surfaced as a chip.
- Not wiring all 7 touchpoints now. Five become follow-on config entries after the framework proves out.
- No change to `lib/gemini.ts` (already returns `null` without a key — exactly the fallback contract we need).

## Decisions locked in brainstorming

1. **Attribution:** human + AI flag chip. `proposed_by` = the human who clicked Draft and edited. AI involvement recorded in a new `agent_runs` table and surfaced as a small ✨ "AI-drafted" chip in the proposals queue. No synthetic auth user (profiles.id is an auth-user FK; a non-human login is needless attack surface).
2. **Fallback:** deterministic template draft. With `GEMINI_API_KEY` unset (its current state in the deployed env), each Drafter still produces a real, plainer draft from the same grounding rows. Adding a key later upgrades the prose; the feature works the day it ships.
3. **MVP scope:** framework + 2 lead touchpoints — `weekly-highlights` (write-draft) and `proposals-review` (assist-only).

## The Drafter contract

All framework code lives under `app/src/lib/drafters/`. A Drafter is a per-`kind` config object:

```ts
// app/src/lib/drafters/types.ts
export interface DraftCtx {
  userId: string;
  userEmail: string | undefined;
  // service-role client for grounding reads (never the anon client)
  admin: SupabaseAdminClient;
  // the caller's authenticated client, for publisher/pillar checks
  user: SupabaseUserClient;
}

export interface Drafter<TGround, TDraft> {
  kind: string;                         // URL segment, e.g. 'weekly-highlights'
  mode: 'write-draft' | 'assist-only';
  proposalTarget?: ProposableTable;     // required iff mode === 'write-draft'

  // 1. WHO can run it — reuses the publisher/pillar logic already in proposals/notify.ts
  authorize: (input: unknown, ctx: DraftCtx) => Promise<boolean>;
  // 2. READ — load the one record + its grounding rows BY ID (service-role, server-side)
  ground: (input: unknown, ctx: DraftCtx) => Promise<TGround | null>;
  // 3. PROMPT — system + user text; the "restate, never invent" guard lives here
  prompt: (g: TGround) => { system: string; user: string };
  // 4. FALLBACK — deterministic draft from the SAME grounding when Gemini returns null
  fallback: (g: TGround) => TDraft;
  // 5. PARSE — raw Gemini text → structured draft, clamped to constrained enums
  parse: (text: string, g: TGround) => TDraft;
}
```

`TGround` is the grounding payload (real rows). `TDraft` is the structured output the client renders into editable fields (write-draft) or read-only prose (assist-only).

Constraint enforced by convention + review, not types: a Drafter must only ever emit **narrative or enum-bounded** fields. It must never originate a number that lands published (risk severity, commitment amount, reach KPI, probability beyond the 0–100 the modal already validates). `parse` clamps any enum-ish field to the source table's allowed set.

## The generic route

`app/src/pages/api/drafts/[kind].ts` — one file, all kinds. `export const prerender = false`.

```
POST /api/drafts/{kind}
body: { input: <kind-specific JSON>, dryRun?: boolean }

 1. rateLimitOrReject(request, `drafts-${kind}`, { windowSecs: 60, maxHits: 10 })
 2. JWT verify  (extracted helper, see § Shared helpers)
 3. const drafter = REGISTRY[kind]            → 400 { ok:false, error:'unknown kind' }
 4. if (!await drafter.authorize(input, ctx)) → 403 { ok:false, error:'forbidden' }
 5. const g = await drafter.ground(input, ctx)
    if (g === null)                           → 404 { ok:false, error:'record not found' }
 6. const raw = await generateText(drafter.prompt(g))   // null when no key OR on Gemini error
 7. const draft = raw ? drafter.parse(raw, g) : drafter.fallback(g)
 8. insert agent_runs row (kind, record_id: null, actor_id, used_gemini: !!raw, source) → keep its id
 9. return { ok:true, draft, usedGemini: !!raw, source: raw ? 'gemini' : 'fallback', runId }
```

The route **never inserts or updates a content row.** For `write-draft` kinds it returns the structured `draft`; the client pre-fills the existing CRUD modal, the human edits, and the modal's existing `proposalMode` path performs the `publish_status='draft'` insert + `notifyProposers` (unchanged). For `assist-only` kinds it returns text the client renders read-only. This keeps a single write path and a single human gate per workflow — the framework only ever produces text.

`dryRun` forces the fallback branch even when a key is present (for testing the templated output).

## Shared helpers

`app/src/lib/drafters/route-helpers.ts` — extract the duplicated head of `api/proposals/notify.ts`:

- `verifyCaller(request): { userId, userEmail } | null` — rate-limit-free JWT verification against the anon client.
- `publishersForPillar(admin, pillarId): Promise<Profile[]>` — admins + super_admins + sub_admins assigned to the pillar (already implemented inline in notify.ts; lift it here and have notify.ts import it so there's one copy).

`api/proposals/notify.ts` and `api/minister-bookings/notify.ts` are refactored to import these (no behaviour change — pure de-duplication).

## Provenance — `agent_runs` table

New migration `agent_runs_provenance`:

```sql
create table public.agent_runs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  record_id   uuid,                                   -- the row it shaped; null for assist-only
  actor_id    uuid references public.profiles(id) on delete set null,
  used_gemini boolean not null,
  source      text not null check (source in ('gemini','fallback')),
  created_at  timestamptz not null default now()
);
alter table public.agent_runs enable row level security;

-- Insert only via service-role (the route). No client insert policy.
-- Read restricted to admins/super_admins, mirroring audit_log's read policy.
create policy agent_runs_admin_read on public.agent_runs
  for select to authenticated
  using (public.is_admin());        -- existing helper from the RBAC work

create index agent_runs_record_idx on public.agent_runs (record_id);
create index agent_runs_created_idx on public.agent_runs (created_at desc);
```

After applying the migration, regenerate `app/src/lib/database.types.ts` (parse the MCP JSON via Python as before).

## Attribution chip in the proposals queue

`ProposalsPage.tsx` already loads draft rows across the proposable tables. Add one parallel query: `agent_runs` rows with `record_id in (…the loaded draft ids…)`, last 30 days, build a `Set<record_id>`. Render a small ✨ "AI-drafted" chip (reuse the `StateBadge`/chip family) next to any row whose id is in the set. Read-only; purely informational. No change to approve/reject logic.

Attribution is race-free via an explicit `runId`. At draft time the route inserts the `agent_runs` row with `record_id = null` and returns its `runId` (step 8/9). For write-draft kinds the target row doesn't exist yet (the human hasn't submitted), so the client holds the `runId`; after the CRUD modal's successful draft insert it calls `PATCH /api/drafts/attribute { runId, recordId }`, which stamps that exact run with the new `record_id` (authorization: the run's `actor_id` must equal the caller). No "latest within N minutes" heuristic, so two quick drafts can't cross-stamp. Assist-only kinds never call attribute — their run stays `record_id = null` (there's no row to point at; the run still records the cost + usedGemini for audit).

## The two lead Drafter configs

### `weekly-highlights` (mode: write-draft, target: weekly_highlights)

- **input:** `{ pillarId?: string }` — omitted = all pillars the caller can publish.
- **authorize:** caller is an admin/super_admin, or a sub_admin assigned to `pillarId`.
- **ground:** for the trailing 7 days, scoped by pillar(s) the caller can publish —
  - `outcomes` recently touched (`updated_at` in window) with non-null `current_value`, or `status='achieved'` — we can't prove advancement without history, so we surface *recently-updated* outcomes and let the draft state current-vs-target factually;
  - `risks` where `status='closed'` and `closed_at` in window;
  - `decisions` where `status='made'` and `decision_date` in window;
  returns `{ pillarId, movedOutcomes[], closedRisks[], madeDecisions[] }` with row ids. If all three are empty, the route returns `{ ok:true, draft: [] }` and the button shows "Nothing moved this week."
- **prompt:** "You write one-line wins for the Minister's Monday board. Summarise ONLY the rows provided. Cite each source row's id in the body. Never invent a number, name, or outcome not present."
- **fallback:** one templated highlight per moved row — e.g. `{ title: outcome.title, body: \`Reached ${current} of ${target} ${unit} (outcome ${id})\`, kind: 'milestone' }`.
- **parse → TDraft:** array of `{ title, body, kind: 'win'|'milestone', pillar_id, featured_from: today, featured_until: +7d }`. `kind` clamped to the two allowed values.
- **client:** "Suggest highlights" button on `DeliveryAdminPage` highlights tab. Returns N suggested drafts; each renders in the existing `HighlightModal` as an editable pre-fill; the human saves each as a `publish_status='draft'` row through the existing path. Publisher approves in `/admin/proposals`; only then does it surface on `BoardPage` (which filters `featured_from <= today <= featured_until`).

### `proposals-review` (mode: assist-only, writes nothing)

- **input:** `{ table: ProposableTable, recordId: string }`.
- **authorize:** caller can publish the pillar that row belongs to (reuse `publishersForPillar` logic in reverse — caller is among them).
- **ground:** the full draft row by (table, recordId) + proposer profile + titles of already-published rows in the same pillar/table. Returns `{ table, row, proposer, siblingTitles[] }`.
- **prompt:** "Brief a reviewer. (1) 2–3 sentence plain summary of what this draft says. (2) A mechanical readiness checklist — flag only gaps visible in the row (empty body, missing due_date, title duplicates an existing published sibling). (3) One-line suggested decision (approve / hold for a fix) with reason. Cite only provided fields; say 'cannot tell from the record' otherwise."
- **fallback:** structured, label:value dump of the row's own fields (no prose, no suggestion) — still removes the "open the source table" context-switch.
- **parse → TDraft:** `{ summary: string, checklist: string[], suggestion: string }`.
- **client:** "Brief me" button per row in `ProposalsPage`. Renders the brief in an inline panel labelled "✨ AI draft — verify". On **Reject**, the `suggestion` pre-fills an editable reason box that writes to the existing-but-unused `rejection_reason` column (today `reject()` discards the reason). Approve/Reject remain the only buttons that mutate `publish_status`.

Note `rejection_reason` is present on every proposable table but never written today. Wiring it on the reject path is in scope for this touchpoint: `reject()` gains an optional reason argument and writes it alongside the `publish_status='rejected'` flip. Confirm RLS lets the proposer read `rejection_reason` on their own rows (it should, under the existing owner-select policies) so the note is actionable.

## Shared UI affordance

`app/src/components/ui/AiDraftButton.tsx`:
- A button (`✨ Draft with AI` / `✨ Brief me`, label via prop) that POSTs to `/api/drafts/{kind}`, shows a busy state, and hands the returned `draft` to an `onDraft(draft, meta)` callback.
- Renders nothing about *how* the draft is used — the caller decides (pre-fill a modal field vs render a read-only panel).
- A sibling `AiDraftNotice` — the "✨ AI draft — verify" label + light styling — reused wherever a draft preview shows, so the human-edit gate looks identical everywhere.
- When the response is `source: 'fallback'`, show a subtle "(AI offline — generated from your data)" hint so the user knows why the prose is plainer.

## File map

```
Create:
  app/src/lib/drafters/types.ts                 # Drafter, DraftCtx, TGround/TDraft contracts
  app/src/lib/drafters/route-helpers.ts         # verifyCaller, publishersForPillar (lifted from notify.ts)
  app/src/lib/drafters/registry.ts              # REGISTRY: Record<string, Drafter<any,any>>
  app/src/lib/drafters/weekly-highlights.ts     # config #1
  app/src/lib/drafters/proposals-review.ts      # config #2
  app/src/pages/api/drafts/[kind].ts            # the generic route
  app/src/pages/api/drafts/attribute.ts         # PATCH: stamp record_id onto a run by runId (write-draft only)
  app/src/components/ui/AiDraftButton.tsx        # shared button + AiDraftNotice

Migration:
  applied via the Supabase MCP apply_migration (name: agent_runs_provenance), same as all prior
  migrations in this project — there is no local supabase/migrations/ directory. A snapshot of the
  SQL is saved under supabase/snapshots/ for the record, matching the existing convention.

Modify:
  app/src/pages/api/proposals/notify.ts          # import lifted helpers (no behaviour change)
  app/src/components/admin/DeliveryAdminPage.tsx  # "Suggest highlights" on the highlights tab
  app/src/components/admin/ProposalsPage.tsx      # "Brief me" per row + AI-drafted chip + reject reason
  app/src/lib/database.types.ts                   # regenerate after migration
```

## Error / degradation model

- **No key (current prod):** `generateText` returns null → fallback branch → real templated draft. No user-visible error.
- **Gemini error / timeout:** same null path → fallback. The route logs `source='fallback'`; the human is never blocked.
- **Unknown kind / forbidden / missing record:** 400 / 403 / 404 JSON; the button surfaces a single inline pill, the page is otherwise unaffected.
- **Rate limit hit:** 429 from `rateLimitOrReject`; button shows "Try again in a moment."
- **agent_runs insert fails:** swallowed (best-effort provenance) — never blocks returning the draft.

## Security posture

- Gemini stays server-only (`GEMINI_API_KEY` never reaches the browser — unchanged).
- Per-kind rate bucket (`drafts-${kind}`, 10/min) so a leaked token can't fan out unbounded spend; mirrors `notify-assignee`'s cap.
- Service-role reads are scoped to the one record + its grounding rows by id — the model never sees more than the record in scope.
- Every Drafter constrained to narrative/enum-bounded fields; `parse` clamps enums; no Drafter may originate a published number.
- `agent_runs` is service-role-insert, admin-read — a full audit trail of every AI-touched draft, including which fell back.
- Two human gates preserved on every write-draft kind (proposer edits → publisher approves); assist-only kinds touch nothing.

## Test plan

- **Framework unit-ish (build-time):** `pnpm build` clean after each task (no test runner in repo; build is the gate).
- **Fallback smoke (no key):** click "Suggest highlights" with `GEMINI_API_KEY` unset → real templated drafts appear in `HighlightModal`; save one → it lands in `/admin/proposals` as a draft → approve → appears on `BoardPage`.
- **Brief smoke (no key):** "Brief me" on a draft row → structured field dump renders; Reject with a typed reason → `rejection_reason` persists and is readable by the proposer.
- **Attribution:** after saving an AI-assisted highlight, the ✨ chip shows on that row in `/admin/proposals`; `agent_runs` has a row with `used_gemini=false, source='fallback'`.
- **Key present (manual, later):** set `GEMINI_API_KEY` locally → same flows produce prose drafts; `agent_runs.source='gemini'`.
- **Authorization:** a sub_admin not assigned to a pillar gets 403 from `/api/drafts/weekly-highlights?pillarId=<other>`.

## Rollout after MVP

The remaining five touchpoints from the analysis become config entries (each ~30 lines + a button), in leverage-to-risk order: recognised-days messaging angle → partner_meetings log → comms audience-framing matrix cell → pipeline follow-up → minister-booking decision co-pilot. The last requires wiring `partner_meetings`, `comms_audience_messages` into the proposals queue union (columns already exist) and is assist-only for the booking case (no `proposed_by` on `minister_bookings`).

## Appendix — touchpoint analysis source

Full per-workflow analysis (7 touchpoints, grounding tables, rationale) produced by the `agentic-touchpoint-map` workflow run `wf_5501824f-2ca`. The shared primitive it identified is this Drafter framework; the MVP picks its two highest leverage-to-risk, lowest-schema-change touchpoints.
