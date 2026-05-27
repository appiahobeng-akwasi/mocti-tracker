# Actionable home design · `/tracker` becomes the inbox

**Date:** 2026-05-27
**Status:** Approved — ready for implementation plan
**Author:** Akwasi Appiah Obeng + Claude (brainstorming session)

## Problem

The current `/tracker` lands every signed-in user on a wall of information — hero KPIs, a 21-day upcoming panel, a 5-view workplan, a multi-filter pipeline table, and a partner section with three sub-views. Users report it overwhelming and not obvious what they should *do*. The app already generates the right "do this" signals — drafts, bookings, decisions, risks, mentions, recognised-day lead-time — they just don't surface anywhere as a unified queue.

## Goal

Replace the `/tracker` landing with an actionable, Linear/Notion-inbox-style home that leads with a personalised queue of cards (one card = one action) and keeps the team "alive" via a quiet activity rail. The dense workplan view moves to `/workplan` so nothing is lost. The page is the new default for signed-in users, but `/tracker` stays the URL so muscle memory and sidebar links survive.

## Non-goals

- Not changing `/board` (Minister's weekly view) — it stays as the totals-at-a-glance surface.
- Not changing `/workstream/p*`, `/calendar`, `/chat` — they stay as drill-downs.
- Not building a social activity feed (likes, comments). The right rail is awareness-only.
- Not redesigning the existing `<PageShell>` shell — the new home renders inside it.

## Route changes

| Before | After |
|---|---|
| `/tracker` → `<TrackerPage>` (hero + workplan + pipeline + partners) | `/tracker` → `<TrackerHome>` (new inbox) |
| no route | `/workplan` → old `<TrackerPage>` body, unchanged |
| Sidebar item: "Tracker" → `/tracker` | Sidebar gains a second item "Workplan" → `/workplan`. "Tracker" still points to `/tracker`. |

No other route moves. `/`, `/board`, `/calendar`, `/admin/*`, `/workstream/*` are untouched.

## Layout

Two-column on desktop (≥ 1024px):

```
┌────────────────────────────────────────────────┬──────────────────┐
│ Greeting + count                                │  Team activity   │
│                                                 │  (read-only)     │
│ Card · Card · Card · …                          │  · 14:02 · …     │
│                                                 │  · 13:45 · …     │
│ +N more                                         │  · …             │
└────────────────────────────────────────────────┴──────────────────┘
   ~ 720px wide                                       ~ 360px wide
```

Below 1024px the rail collapses underneath the queue. The queue width never exceeds 720px so cards stay readable.

## Card grammar — the `Card` type

Every card across all kinds conforms to one TypeScript shape, defined once in `app/src/lib/home/cards.ts`:

```ts
export type CardKind =
  | 'draft'      // proposal awaiting publisher review
  | 'booking'    // minister booking request (managers + admins)
  | 'decision'   // pending decision in a pillar I edit
  | 'risk'       // open high/critical risk in a pillar I edit
  | 'day'        // recognised day I own, lead-time amber/red
  | 'mention'    // @-mention in a channel I'm a member of
  | 'pipeline';  // pipeline next_action stale (>14 days), I'm the lead

export interface Card {
  kind: CardKind;
  recordId: string;            // PK in the source table
  title: string;               // <= 80 chars, single line
  subtitle?: string;           // proposer, urgency band, deadline, etc.
  pillarId: string | null;     // 'p1'..'p4' or null
  urgencyScore: number;        // 0-100 — see § Ranking
  createdAt: string;           // ISO timestamp
  targetUrl: string;           // primary click destination
  primaryCtaLabel: string;     // 'Review →', 'Decide →', 'Approve →', …
  ctaContext?: {               // optional payload for in-place actions (v2)
    table?: ProposableTable;
    bookingId?: string;
  };
}
```

`HomeCard.tsx` renders this shape. It switches icon and CTA label on `kind` but does not branch on logic beyond that — all intelligence is in the per-kind loader.

## The seven MVP card kinds

Each kind has its own loader function in `app/src/lib/home/loaders.ts`. RLS already filters rows to "what this user can see", so the queries stay simple.

| Kind | Source query | Visibility (RLS-enforced) | `targetUrl` |
|---|---|---|---|
| `draft` | `select id, …, pillar_id, proposed_by, proposed_at, publish_status from <table> where publish_status='draft'` — run in parallel across all 10 proposable tables (`workstreams`, `pipeline_engagements`, `partners`, `recognised_days`, `principal_moments`, `comms_messages`, `outcomes`, `risks`, `decisions`, `weekly_highlights`) | Publishers of the pillar — RLS only returns drafts the viewer can publish | `/admin/proposals` |
| `booking` | `select * from minister_bookings where status='pending'` | Calendar managers + admins | `/admin/minister-bookings` |
| `decision` | `select * from decisions where status='pending' and urgency in ('high','critical')` | Edit rights on the pillar | `/workstream/{pillar}?tab=outcomes-risks` |
| `risk` | `select * from risks where status='open' and severity in ('high','critical')` | Edit rights on the pillar | `/workstream/{pillar}?tab=outcomes-risks` |
| `day` | `select * from recognised_days where assignee_id=auth.uid() and production_status not in ('published','skipped') and lead-time tier in ('amber','red')` | Me only | `/advocacy/day?id={id}` |
| `mention` | `select * from chat_messages where body ilike '%@[…](auth.uid())%' and created_at > <last_read_at>` | Me only | `/chat?channel={channel_id}` |
| `pipeline` | `select * from pipeline_engagements where (lead = current_user.email or lead = current_user.full_name) and next_action is not null and updated_at < now() - interval '14 days'` — `pipeline_engagements.lead` is free-text today, so match against both the viewer's email and full_name to catch both styles | Me only | `/workstream/p1` |

Each loader returns at most 25 rows. The page shows up to 50 cards total, top-N by urgency.

## Ranking — single number, single ordering

No grouping bands, no sectioning. One sorted list:

```ts
function urgencyScore(kind: CardKind, row: SourceRow): number {
  const base = baseWeight[kind];           // booking 90, decision 80, risk 75, draft 60, day 55, mention 50, pipeline 40
  const age  = ageBonus(row.createdAt);    // 0 fresh → +20 at 14 days, capped
  const sev  = severityBonus(kind, row);   // 'critical' +15, 'high' +8, 'red' lead-time +12, etc.
  return Math.min(100, base + age + sev);
}
```

Ties break on `createdAt` desc (newest first).

**Display:**
- Cards 1–10: full card (title, subtitle, CTA button)
- Cards 11–50: one-line compact row (`kicker · title · age`) underneath, no CTA button
- Cards > 50: collapse to a single "+N more in /admin/proposals" link at the bottom

## Activity rail (right column)

Read-only awareness panel. Two sources merged by `created_at` desc:

1. **Audit log** — last 20 rows visible to the viewer (RLS already enforces this). Format: `12:14 · Hafsatu approved 'Q3 AI scholarships'`
2. **Chat messages** — last 10 rows from channels I'm a member of. Format: `09:32 · #p4-advocacy · Aïssata: New brief draft uploaded`

Each rail entry: monospace timestamp, plain text body, no CTA. Clicking the row navigates to the relevant detail page. The rail is **not** a feed — items don't auto-aggregate, don't have reactions, don't have inline actions.

## Empty state — team scoreboard

When `cards.length === 0`, the queue column swaps to a five-tile strip. All five queries scoped team-wide (no pillar filter), last-7-day window:

| Tile | Query |
|---|---|
| Outcomes hit | `outcomes` where `current_value >= target_value` and `updated_at > now()-7d`, count |
| Committed (USD) | `funding_commitments` where `committed_at > now()-7d`, sum `amount_usd`, formatted compact |
| Days produced | `recognised_days` where `production_status='published'` and `date >= now()-7d`, count (uses the day's own date, not `updated_at`) |
| Active partners | `partners` where `status='Active'`, count |
| Decisions resolved | `decisions` where `status='made'` and `decision_date > now()-7d`, count |

Below the strip: a kicker — "You're clear — take a look at what shipped this week" — and a link to `/workplan` for the full picture. The activity rail stays visible.

## Realtime + polling strategy

Three Supabase Realtime subscriptions, the rest auto-refresh on focus + a 60s `setInterval`:

| Source | Mechanism | Why |
|---|---|---|
| `minister_bookings` | Realtime (insert + update) | A new request popping up live is the kind of thing a calendar manager wants to see without refreshing |
| `chat_messages` | Realtime (insert) | @-mentions feel broken if they require a refresh |
| `audit_log` | Realtime (insert) | Drives the activity rail's "alive" feel |
| `drafts` (10 tables) | Polling (60s + on-focus) | Drafts arrive several per day, not several per minute — a 60s lag is invisible |
| `decisions`, `risks`, `recognised_days`, `pipeline_engagements` | Polling | Same — slow-changing |

The page registers its 3 Realtime channels on mount and tears them down on unmount via `realtime.ts`. Each subscription calls a `useState` setter to invalidate that loader's cache and refetch.

## Loading + error states

- **Cold load:** skeleton — 3 grey placeholder cards in the queue and 4 in the rail. Each replaced as its loader resolves (not all-or-nothing). The page is interactive within ~200ms of arriving.
- **Partial loader failure:** if `loadDraftCards()` (or any single loader) rejects, the other six render and the failing one shows a single inline "Couldn't load drafts — retry" pill at the bottom of the queue.
- **Hard error (auth lost, full network down):** an error banner at the top of the page; below stays whatever the page had before the failure. We never go blank.
- **AuthGate states (loading / denied / 403)** pass through untouched — `TrackerHome` only mounts once `AuthGate` resolves a valid session.

## File layout

```
app/src/components/home/
  TrackerHome.tsx           // page component — replaces what /tracker renders
  HomeCard.tsx              // one card, all kinds (icon + CTA switch on `kind`)
  HomeQueue.tsx             // left column: sort + cap-to-50 + skeleton
  ActivityRail.tsx          // right column: rail rows + skeleton
  EmptyScoreboard.tsx       // 5 tiles + kicker + "/workplan" link
  realtime.ts               // 3 Realtime subscriptions, invalidation callbacks

app/src/lib/home/
  cards.ts                  // Card type + CardKind + base weights
  loaders.ts                // 7 card loaders + loadActivity + loadScoreboard
  urgency.ts                // baseWeight, ageBonus, severityBonus helpers
```

Old `TrackerPage.tsx` is renamed to `WorkplanPage.tsx`. Its sub-component imports stay where they are (`tracker/`, `advocacy/UpcomingPanel`, etc.).

## Migration of `/tracker`'s current content

- `/tracker` route in Astro now mounts `<TrackerHome client:load />`.
- New route `/workplan` mounts `<WorkplanPage client:load />` (the old TrackerPage body, unchanged).
- Sidebar (`NavSidebar.tsx`) gains a "Workplan" `<NavItem>` directly under "Tracker", using the existing grid icon.
- Anyone with `/tracker` bookmarked still loads — the page they see is just shorter and more actionable.
- No DB migration. No breaking change to other pages. The old TrackerPage code is preserved verbatim at the new path.

## Out of scope / phase 2

The following are deliberately deferred (don't expand the MVP further):

- In-place card actions (approve / decline without leaving the page) — V1 routes to source page
- Card dismissal / snooze
- Per-user inbox preferences (mute kinds, mute pillars)
- Mobile-first layout polish (we ship a working mobile layout but don't optimise it)
- Push notifications / desktop notifications when new cards land
- "Star" cards to pin them above urgency

## Test plan

- Smoke: sign in as each role (super_admin / admin / sub_admin / user), confirm card counts match RLS expectations
- Empty-state smoke: temporarily archive drafts + close decisions in a test fixture, confirm the scoreboard renders
- Realtime smoke: open `/tracker` in two browsers signed in as different users; trigger an action (e.g., book a meeting) and verify the booking card appears in the manager's window without refresh
- Skeleton smoke: throttle the network in DevTools, confirm placeholders + per-loader progressive fill-in
- Partial-failure smoke: simulate one loader failing (e.g., RLS misconfigured momentarily), confirm the other six still render

## Risks

| Risk | Mitigation |
|---|---|
| 7 parallel queries on cold load feel slow on poor connections | Each is small + indexed; skeleton keeps page interactive; total query latency typically <300ms on Vercel + Supabase free tier |
| Realtime subscription churn if user opens many tabs | Channels are scoped per tab, Supabase handles the multiplexing; teardown on unmount is the safeguard |
| `@-mention` query (ILIKE) is slow at scale | At current scale (low hundreds of chat messages) it's fine; if it becomes a problem, denormalise mentions into a `chat_mentions` table with a btree index |
| Sidebar gains an item — does it crowd the navigation? | We move from 1 item ("Tracker") to 2 ("Tracker", "Workplan") in the same group; remains under 10 total nav items |

## Approval

Approved by user 2026-05-27 ("dont cut anything . go ahead"). Implementation plan to follow.
