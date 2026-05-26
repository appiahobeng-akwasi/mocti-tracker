# RBAC + Minister Calendar — Design Spec

**Status:** Phase 1 (schema) shipped 2026-05-26. Phase 2 (RLS) + Phase 3 (frontend) pending.
**Date:** 2026-05-26.
**Author:** Akwasi Appiah Obeng (with Claude as design partner).

> **Implementation deviation (2026-05-26):** the publication-lifecycle
> column is named `publish_status` (not `status`) because 11 of the 27
> proposable tables already had a `status` column with domain-specific
> meaning (`partners.status` = Active/Potential/…, `workstreams.status`
> = on_track/at_risk/…). Both columns coexist. References to "status" in
> the propose-publish workflow below should be read as `publish_status`.

## 1. Overview

The MOCTI Tracker today has a two-role model: `admin` (full CRUD on
everything) and `viewer` (read-only on everything). Stakeholder
feedback identified two related gaps:

1. **The role model is too coarse.** Staff want to contribute (add
   meetings they attended, press contacts they have, new days the team
   missed) without being given the same powers as the system owner.
2. **The minister's personal calendar needs its own discipline.** A
   designated staff member manages the minister's diary; users can
   request one-on-ones; only the minister + manager should see the
   meeting subject; everyone else just sees that the slot is busy.

This spec defines a four-role RBAC model with an orthogonal calendar-
manager capability, a propose-and-publish workflow that lets users
contribute new records subject to admin approval, and a privacy-
respecting minister booking system. Edit-proposals (a parallel diff
track on already-published records) are deferred to a phase 2 build.

## 2. Goals + non-goals

**Goals.**
- Move from 2 roles to a 4-role ladder + capability flag.
- Let `user`-role staff propose new records they have ground knowledge
  of; let admins approve/reject from a dedicated queue.
- Scope `sub_admin` powers to assigned workstreams, reusing the
  existing `profile_workstreams` table.
- Privacy-respecting minister calendar: redacted public view + private
  full-detail table.
- Enforce all rules in RLS so the DB is the source of truth; app layer
  hides affordances but never grants extra power.
- Migration is reversible at every step.

**Non-goals (v1).**
- Edit-proposals on already-published records (deferred to v2).
- Per-record permission overrides ("only this user can edit MoUs").
- Booking conflict auto-resolver.
- Time-zone-aware booking display (single timezone, Africa/Freetown).
- Self-service role requests ("ask to be promoted to sub_admin").

## 3. Role model + capability

**Four roles**, stored on `profiles.role`, governed by a CHECK
constraint, strict ladder semantics:

| Role | Authority |
|---|---|
| `super_admin` | Manages users, roles, allowed_emails, audit/alert logs. Everything `admin` can do, plus user management. |
| `admin` | Full CRUD on content across all workstreams. Cannot manage users or roles. |
| `sub_admin` | Full CRUD on content inside workstreams they're assigned to via `profile_workstreams`. |
| `user` | Read everything. Chat. Propose new records (status='draft'). |

**One capability flag**, orthogonal to role:

| Capability | Stored on | Powers |
|---|---|---|
| `manages_minister_calendar` | `profiles.manages_minister_calendar BOOLEAN` | See all minister bookings in full. Approve / decline / cancel any booking. |

Capability is independent of role: a `user`-role profile can have the
flag turned on and become a calendar manager without gaining other
admin powers. Capability is set by `super_admin` via `/admin/users`.

## 4. RLS helpers

All checks compose from these definer-style functions. `search_path`
pinned to `public, pg_temp` on every one. `EXECUTE` revoked from
`anon`; granted to `authenticated`.

```sql
is_super_admin()                    -- role = 'super_admin'
is_admin()                          -- role IN ('super_admin','admin')  (broadened)
can_edit_workstream(p_pillar text)  -- is_admin() OR (role='sub_admin' AND pillar in profile_workstreams)
manages_minister_calendar()         -- profiles.manages_minister_calendar = true
```

The key non-trivial trick is that **`is_admin()` keeps its name** but
its body is broadened to "admin or super_admin". This means every
existing RLS policy that calls `is_admin()` continues to work without
a rewrite — saves ~60 policy edits.

## 5. Schema changes

### 5.1 Roles + capability

```sql
ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check,
  ADD CONSTRAINT profiles_role_ck
    CHECK (role IN ('super_admin','admin','sub_admin','user'));

ALTER TABLE allowed_emails
  DROP CONSTRAINT IF EXISTS allowed_emails_role_check,
  ADD CONSTRAINT allowed_emails_role_ck
    CHECK (role IN ('super_admin','admin','sub_admin','user'));

ALTER TABLE profiles
  ADD COLUMN manages_minister_calendar BOOLEAN NOT NULL DEFAULT FALSE;
```

Default for new allowlist rows: `'user'`. Existing admins (you + the
4 founding-team allowlist rows) backfill to `'super_admin'` and
`manages_minister_calendar = true` for the lone existing profile.

### 5.2 Status quartet on the 27 proposable tables

Applied uniformly. Existing rows treat as `published` so behaviour is
unchanged for today's data.

```sql
ALTER TABLE <tbl>
  ADD COLUMN status        TEXT NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft','published','rejected')),
  ADD COLUMN proposed_by   UUID REFERENCES profiles(id),
  ADD COLUMN published_at  TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN published_by  UUID REFERENCES profiles(id),
  ADD COLUMN rejection_reason TEXT;

UPDATE <tbl> SET status = 'published',
                 published_at = created_at,
                 published_by = NULL
  WHERE status IS NULL;  -- defensive; CHECK + NOT NULL prevent NULLs going forward
```

**Tables receiving the quartet:**

`workstreams`, `partners`, `partner_meetings`, `partner_deliverables`,
`partner_mous`, `partner_stakeholders`, `pipeline_engagements`,
`funding_commitments`, `funder_interactions`, `engagement_closures`,
`grant_cycles`, `recognised_days`, `principal_moments`,
`comms_messages`, `comms_spokespersons`, `comms_press_contacts`,
`comms_audiences`, `comms_audience_messages`, `comms_media_mentions`,
`comms_assets`, `comms_reach_kpis`, `outcomes`, `risks`, `decisions`,
`weekly_highlights`, `network_links`, `ministry_events`.

**Tables explicitly skipped (and why):** chat tables (different model
— every member already writes), audit/alert logs (super-admin-only,
no proposal makes sense), reference data (pillars/themes/tracks —
admin-only, no proposals), user-prefs (per-user), rate-limit infra,
`profile_workstreams` (super-admin managed), `minister_bookings`
(has its own state machine — see §8).

### 5.3 New tables: `minister_bookings`, `ministry_events`

```sql
CREATE TABLE public.minister_bookings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  start_at        TIMESTAMPTZ NOT NULL,
  end_at          TIMESTAMPTZ NOT NULL CHECK (end_at > start_at),
  purpose         TEXT NOT NULL,
  notes           TEXT,
  status          TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','approved','declined','cancelled')),
  decided_by      UUID REFERENCES profiles(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX minister_bookings_status_time_idx
  ON minister_bookings (status, start_at);
CREATE INDEX minister_bookings_requested_by_idx
  ON minister_bookings (requested_by);

CREATE VIEW public.minister_calendar_public AS
  SELECT id, start_at, end_at
  FROM   public.minister_bookings
  WHERE  status = 'approved';

GRANT SELECT ON public.minister_calendar_public TO authenticated;
```

```sql
CREATE TABLE public.ministry_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'event'
    CHECK (kind IN ('event','workshop','town_hall','launch',
                    'public_appearance','internal_meeting','other')),
  start_at        TIMESTAMPTZ NOT NULL,
  end_at          TIMESTAMPTZ,
  location        TEXT,
  description     TEXT,
  pillar_id       TEXT REFERENCES pillars(id),     -- nullable; ministry-wide events have NULL
  visibility      TEXT NOT NULL DEFAULT 'all_signed_in'
    CHECK (visibility IN ('all_signed_in','admins_only')),
  status          TEXT NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft','published','rejected')),
  proposed_by     UUID REFERENCES profiles(id),
  published_at    TIMESTAMPTZ DEFAULT now(),
  published_by    UUID REFERENCES profiles(id),
  rejection_reason TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ministry_events_start_idx ON ministry_events (start_at);
CREATE INDEX ministry_events_pillar_idx ON ministry_events (pillar_id);
```

## 6. Permission matrix

### 6.1 Super-admin-only tables

`profiles.role` updates, `allowed_emails`, `audit_log`, `alert_log`,
`profile_workstreams`, `api_rate_limits`.

- `SELECT/INSERT/UPDATE/DELETE` → `is_super_admin()` (existing
  `is_admin()` policies on these tables get rewritten to `is_super_admin()`).
- Caveat: `profiles` SELECT still allows the caller to read their own
  row (existing policy preserved).

### 6.2 Reference data

`pillars`, `themes`, `tracks`.

- `SELECT` → any signed-in user (unchanged).
- `INSERT/UPDATE/DELETE` → `is_admin()` (unchanged).

### 6.3 Content tables (the 27 proposable ones)

Uniform matrix; the only thing that differs per table is the
pillar-scope predicate (see §6.4). For users to INSERT a draft on a
table, the **record must fall under a pillar the user is assigned to
via `profile_workstreams`** — same predicate as `sub_admin` scoping
but applied to the proposer rather than the publisher. So a user
assigned only to P1 cannot propose a new `comms_message` (a P3-domain
table); a user assigned to both P1 and P3 can propose into both
fundraising and comms tables.

| Action | `user` | `sub_admin` (assigned pillar) | `admin` / `super_admin` |
|---|---|---|---|
| `SELECT` published | ✓ | ✓ | ✓ |
| `SELECT` own draft | ✓ | ✓ | ✓ |
| `SELECT` others' drafts | ✗ | ✓ | ✓ |
| `INSERT` with status='draft' | ✓ if record in own workstream | ✓ | ✓ |
| `INSERT` with status='published' | ✗ | ✓ if in own pillar | ✓ |
| `UPDATE` body fields of own draft | ✓ | ✓ | ✓ |
| `UPDATE` body fields of published row | ✗ | ✓ if in own pillar | ✓ |
| `UPDATE` status='draft' → 'published' | ✗ | ✓ if in own pillar | ✓ |
| `UPDATE` status='draft' → 'rejected' | ✗ | ✓ if in own pillar | ✓ |
| `DELETE` own draft | ✓ | ✓ | ✓ |
| `DELETE` published row | ✗ | ✓ if in own pillar | ✓ |
| `DELETE` others' draft | ✗ | ✓ if in own pillar | ✓ |

### 6.4 Pillar-scope predicate per table

For each content table the `can_edit_workstream(p_pillar)` argument
is computed differently:

| Table family | Pillar source |
|---|---|
| Direct `pillar_id` column (workstreams, outcomes, risks, decisions, weekly_highlights, principal_moments, recognised_days, ministry_events, pipeline_engagements) | `NEW.pillar_id` |
| Fundraising domain (`funding_commitments`, `grant_cycles`, `funder_interactions`, `engagement_closures`) | Hardcoded `'p1'` |
| Partners domain (`partners`, `partner_meetings`, `partner_deliverables`, `partner_mous`, `partner_stakeholders`, `network_links`) | Hardcoded `'p2'` |
| Comms domain (all `comms_*`) | Hardcoded `'p3'` |

A `sub_admin` of P1 (fundraising lead) thus gets full CRUD on
fundraising tables + their P1 workstream rows, but not comms; a
`sub_admin` of P3 (comms lead) gets full CRUD on every `comms_*`
table but not partners; and so on. Domain hardcoding is the
intentional choice — data-driven domain mapping is a v2 problem.

## 7. Proposal workflow

### 7.1 States

```
                ┌──── 'published'
                │
'draft' ────────┤
                │
                └──── 'rejected'
```

Three states only. Rejected drafts are not deleted — they remain in
the table with `rejection_reason` set so the proposer and the
admin can review the history. List queries default to
`WHERE status='published'` to keep noise out of the regular UI.

### 7.2 Submission

User opens the existing create form for a table they have proposal
rights on (e.g. `RecognisedDayEditModal`). Instead of `Save`, the
button reads `Submit for review`. On click:

```ts
await supabase.from(table).insert({
  ...fields,
  status: 'draft',
  proposed_by: session.user.id,
});
```

RLS allows the INSERT because `status='draft'` and the user has at
least pillar membership (for tables with workstream scope) or
domain mapping (for fundraising/partners/comms tables matching their
sub_admin scope, when applicable).

### 7.3 Review

Admins/sub_admins open `/admin/proposals`. The page lists every
draft the caller has authority to publish, grouped by table-type
(Partners, Recognised days, Comms messages, ...). Each row shows
proposer, proposed_at, a one-line summary, and Approve / Decline
buttons.

- **Approve** → `UPDATE … SET status='published', published_by=auth.uid(),
  published_at=now()`. RLS predicate
  `can_edit_workstream(NEW.<pillar source>)` gates the transition.
- **Decline** → `UPDATE … SET status='rejected', published_by=auth.uid(),
  decided_at=now(), rejection_reason=$1`. Same gate.

### 7.4 Notifications

- Submission triggers a Resend email to admins of the relevant
  pillar (looked up via `profile_workstreams` for sub_admins; all
  admins for cross-pillar tables).
- Approval / decline triggers a Resend email to the proposer.

Both reuse the existing `/api/chat/notify`-style pattern: rate-
limited, audited, dry-run if `RESEND_API_KEY` is missing.

## 8. Minister calendar

### 8.1 Capability assignment

A boolean `profiles.manages_minister_calendar`. Set by `super_admin`
in the existing `/admin/users` page (extended with a new checkbox).
Migration backfill sets it `true` for the lone existing super_admin
(Akwasi). Later, when a named staff member is allowlisted, they get
the flag and Akwasi can turn his off if appropriate.

### 8.2 Two access surfaces

`minister_bookings` (full table) is locked down: requester sees their
own rows + managers see everything. Everyone else sees nothing.

`minister_calendar_public` (view) is granted to all authenticated
users and exposes only `(id, start_at, end_at)` for `approved` rows.
This view powers the public Minister calendar grid that every staff
member sees.

### 8.3 Booking lifecycle

```
   user opens /minister, clicks a free slot
              │
              ▼
   INSERT minister_bookings(status='requested', ...)
              │
              ▼
   manager's queue at /admin/minister-bookings
              │
   ┌──────────┴──────────┐
   │                     │
   ▼                     ▼
 Approve              Decline
   │                     │
   status=approved      status=declined
   appears in public    invisible to others
   calendar as "Booked"
```

Cancellation: requester can update their own row's status to
`cancelled` at any time. Manager can also cancel an approved booking
(status='cancelled'; preserved for audit, removed from public view).

### 8.4 Conflict policy

No DB-level overlap check. The minister might intentionally
double-book back-to-back; the manager always has the override anyway.
The manager's queue UI surfaces an overlap warning inline ("this
request overlaps Oct 15 14:00–14:30 approved") but does not block.

### 8.5 RLS

```sql
ALTER TABLE minister_bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY mb_select_own_or_manager
  ON minister_bookings FOR SELECT
  USING (requested_by = auth.uid() OR manages_minister_calendar());

CREATE POLICY mb_insert_self
  ON minister_bookings FOR INSERT
  WITH CHECK (requested_by = auth.uid() AND status = 'requested');

CREATE POLICY mb_update_manager
  ON minister_bookings FOR UPDATE
  USING (manages_minister_calendar())
  WITH CHECK (manages_minister_calendar());

CREATE POLICY mb_update_self_cancel
  ON minister_bookings FOR UPDATE
  USING (requested_by = auth.uid() AND status IN ('requested','approved'))
  WITH CHECK (requested_by = auth.uid() AND status = 'cancelled');
```

No DELETE policy — cancelled rows are kept for audit.

### 8.6 Notifications

- Request created → email to all `manages_minister_calendar()=true`
  users.
- Request decided (approved/declined/cancelled) → email to requester.

## 9. UI changes

### 9.1 New surfaces

| Route / Component | Audience | Purpose |
|---|---|---|
| `/admin/proposals` | admin, sub_admin | Queue of drafts awaiting publish. Filters by table-type. Approve / Decline per row. |
| `/minister` | everyone signed in | 4-week grid. Green tiles = free, gray = booked. Click free → RequestMeetingModal. |
| `/admin/minister-bookings` | `manages_minister_calendar()` | Manager's queue: pending requests with overlap warnings, Approve / Decline UI. |
| `RequestMeetingModal` | everyone | Form: start, end, purpose, notes. Submits a request. |
| Sidebar **Minister** item | everyone | Links to `/minister`. |
| Sidebar **Proposals** item w/ badge | admin, sub_admin | Pending-count badge. |

### 9.2 Modified surfaces

- **Every existing CRUD modal** gains a `Submit for review` mode when
  the caller is a `user`. `Save` (direct publish) is gated by
  `can_edit_workstream(pillar)`.
- **Every detail panel** shows a small `Status: draft|published|rejected`
  chip. Drafts also show "Pending review · proposed by X" inline.
- **`/calendar`** adds two new event sources: `minister_calendar_public`
  (gray "Booked" tiles for approved minister meetings) and
  `ministry_events` (a new event type, coloured separately to distinguish
  from activities and recognised days).
- **`/admin/ministry-events`** (new) is the admin CRUD page for ministry
  events — same shape as `/admin/comms`, `/admin/delivery`. Users with
  proposal rights can also reach the create form (with "Submit for
  review" mode) from the calendar's empty-day modal.
- **`/admin/users`** grows: role dropdown becomes a 4-option select,
  and a `manages_minister_calendar` checkbox sits next to it.
- **`AuthGate`** exposes `role` (4-tuple), `assignedPillars: string[]`,
  and `managesMinisterCalendar: boolean` on its context. Component-side
  helpers: `useAuth().can.editWorkstream(pillarId)`,
  `useAuth().can.manageMinisterCalendar()`.

### 9.3 Audit log viewer extension (free win)

The existing `/admin/audit` page gains four extra filter checkboxes
for the new event types it'll start capturing: `proposed`,
`published`, `rejected`, `booking_decided`. ~20 lines of UI + four
trigger filters. Not strictly required for v1 but trivial to include
since the audit log triggers already cover the underlying tables.

## 10. Migration plan — three reversible chunks

### Chunk 1 — Schema only

No behaviour change after this chunk: the new columns/tables exist
but no code reads or writes them differently.

```
- ALTER profiles + allowed_emails CHECKs to 4-role enum
- ADD profiles.manages_minister_calendar
- CREATE is_super_admin(), can_edit_workstream(), manages_minister_calendar()
- REDEFINE is_admin() to include super_admin (backward compatible)
- ALTER 27 content tables to add (status, proposed_by, published_at,
  published_by, rejection_reason)
- CREATE minister_bookings + minister_calendar_public + ministry_events
- Backfill: 1 existing admin profile → super_admin, manages=true
- Backfill: 4 existing allowlist admins → super_admin (manual review)
- Backfill: every existing row in the 27 tables → status='published',
  published_at = created_at
```

**Rollback for Chunk 1:** drop the new columns/tables, restore the old
CHECK constraints, restore the original `is_admin()` body. No data
loss — the new columns held only published-status flags for existing
rows.

### Chunk 2 — RLS rewrite

Behaviour change at the DB layer: the rules of who can write what now
match the new matrix. Frontend is still unchanged so admins still
write fine.

```
- For each of the 27 content tables: DROP existing "Admins manage X"
  policy, CREATE new policies per §6.3 matrix using
  can_edit_workstream() + status-aware predicates
- Lock super-admin-only tables (allowed_emails, audit_log, alert_log,
  profile_workstreams, api_rate_limits) to is_super_admin()
- minister_bookings policies per §8.5
- ministry_events policies per §6.3 (with visibility extension)
```

**Rollback for Chunk 2:** policies are restored from a saved snapshot
taken before the chunk runs. The snapshot is a `pg_dump --schema-only
--table=public.* --section=pre-data` filtered for policies, archived
in the migration's own folder.

### Chunk 3 — Frontend rollout

Behaviour change at the UI: new routes appear, role-aware buttons,
proposal queue, minister calendar.

```
- Build /admin/proposals + /minister + /admin/minister-bookings
- Extend /admin/users with role dropdown + capability checkbox
- Add "Submit for review" mode to all create forms
- Add status chip to detail panels
- Wire Resend notifications for proposal + booking events
- Update AuthGate with role-aware helpers
- Audit-log viewer extension (the free win)
```

**Rollback for Chunk 3:** `git revert <range>` + redeploy. The DB
remains in the post-Chunk-2 state, which is functionally compatible
with the pre-Chunk-3 UI.

## 11. Phasing

| | v1 (this build) | v2 (later) |
|---|---|---|
| 4-role model + capability | ✓ | |
| Status quartet on 27 tables | ✓ | |
| `/admin/proposals` queue | ✓ | |
| Minister bookings + redacted view | ✓ | |
| `ministry_events` table + admin CRUD | ✓ | |
| Audit-log viewer extension | ✓ | |
| Resend notifications | ✓ | |
| Edit-proposals (pending edits diff) | | ✓ |
| Per-record permission overrides | | ✓ |
| Booking conflict auto-resolver | | ✓ |
| Manager-published "office hours" template slots | | ✓ |
| Multi-timezone bookings | | ✓ |

## 12. Testing strategy

### Migration

- Each chunk applied first in a Supabase branch (`supabase mcp create_branch`).
- Per-chunk smoke: schema diff matches expectation; existing
  features still work end-to-end.
- Advisor runs after each chunk; expectation = 0 new warnings.

### RLS

- 4-role × 27-table × 4-CRUD matrix → 432 cases.
- Covered by a SQL test file invoked from CI: per-role JWT, attempt
  each action, assert expected accept/deny via `pg_temp` setup
  using `SET LOCAL role` and `SET LOCAL request.jwt.claims`.

### Application

- Manual smoke: propose → review → publish flow as each role.
- Manual smoke: minister booking → approve → public view shows
  "Booked" → only requester + manager see purpose.
- Realtime regression: chat still works (chat RLS untouched).
- AuthGate: a `user`-role profile cannot navigate to `/admin/*`; a
  `manages_minister_calendar=true` user CAN navigate to
  `/admin/minister-bookings` even without admin role.

### Rollback rehearsal

Before deploying any chunk to prod, run its rollback SQL against
the Supabase branch and confirm the system reaches the pre-chunk
state.

## 13. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| RLS policy misconfiguration locks out legitimate users | Med | Per-role matrix tests in CI; rollback rehearsal; advisor scan after each chunk |
| Domain hard-mapping (P1=fundraising, P2=partners, P3=comms) needs to change later | Med | The mapping lives in a small set of policy bodies; rewriting is a contained migration, not a schema change |
| `is_admin()` body broadening causes a sub_admin to accidentally pass an admin-only check elsewhere | Low | All non-super-admin tables are reviewed in Chunk 2; super-admin-only tables are explicitly converted to `is_super_admin()` |
| User submits a flood of low-quality drafts, swamping admin queue | Low-Med | Rate-limiter on the propose endpoint (already exists on `/api/*`); admin queue supports bulk reject in v2 if it becomes a pain point |
| Minister-calendar privacy leak via the public view | Low | View deliberately excludes every column except `(id, start_at, end_at)`; `id` is a random UUID so it doesn't even reveal sequencing |
| Booking notifications hit Resend hard | Low | Already rate-limited; volume is human-bounded (one minister, finite calendar) |
| Migration fails mid-Chunk-2 leaving inconsistent policies | Low | Each chunk wrapped in a single transaction; if it fails it rolls back atomically; per-chunk snapshot before apply |

## 14. Open questions

None as of the brainstorming session. Anything that surfaces during
implementation gets folded into the plan doc and re-reviewed.

---

## Approval gate

Once this spec is approved, the next step is invoking the
`writing-plans` skill to produce a concrete implementation plan
(file changes, migration SQL, test additions, deployment checklist).
No code changes have been made yet.
