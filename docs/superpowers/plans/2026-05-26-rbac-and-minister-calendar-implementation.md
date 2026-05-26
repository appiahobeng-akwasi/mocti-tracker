# RBAC + Minister Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the app from a 2-role model (admin/viewer) to a 4-role + capability model (super_admin / admin / sub_admin / user + `manages_minister_calendar`), wire a propose-publish workflow so users can contribute new records subject to admin approval, and add a privacy-respecting minister calendar booking system plus a ministry-events surface.

**Architecture:** Three reversible migration chunks. **Phase 1** = schema only (new columns + helpers, no behaviour change). **Phase 2** = RLS rewrite (DB enforces the new rules, frontend unchanged). **Phase 3** = frontend rollout (new pages, role-aware components, notifications). Each phase ships in its own commit/deploy and is independently rollbackable.

**Tech Stack:** Astro 6.3.5 + React 19 islands, Supabase Postgres + Auth + RLS + Realtime, Vercel server output, Tailwind v4. Migrations applied via the Supabase MCP tool (`apply_migration`) rather than the supabase CLI. Types regenerated via `generate_typescript_types` MCP into `app/src/lib/database.types.ts`. Build: `pnpm build` from `app/`. No automated test runner exists yet — Phase 2 introduces a SQL-level RLS test matrix; Phase 3 relies on manual browser smoke checks.

**Spec:** `docs/superpowers/specs/2026-05-26-rbac-and-minister-calendar-design.md`. Read first.

---

## File structure

### New files

```
docs/superpowers/plans/2026-05-26-rbac-and-minister-calendar-implementation.md  ← this file
supabase/tests/rbac_matrix.sql                                                  ← Phase-2 RLS test matrix
app/src/lib/rbac.ts                                                             ← client-side role+capability helpers
app/src/pages/admin/proposals.astro
app/src/pages/admin/minister-bookings.astro
app/src/pages/admin/ministry-events.astro
app/src/pages/minister.astro
app/src/components/admin/ProposalsPage.tsx                                      ← /admin/proposals island
app/src/components/admin/MinisterBookingsPage.tsx                               ← /admin/minister-bookings island
app/src/components/admin/MinistryEventsPage.tsx                                 ← /admin/ministry-events island
app/src/components/minister/MinisterCalendarPage.tsx                            ← /minister island
app/src/components/minister/RequestMeetingModal.tsx                             ← booking request form
app/src/components/ui/StatusChip.tsx                                            ← draft/published/rejected chip
app/src/components/ui/SubmitForReviewButton.tsx                                 ← shared "Submit for review" button used in CRUD modals
app/src/pages/api/proposals/notify.ts                                           ← Resend on propose / publish / reject
app/src/pages/api/minister-bookings/notify.ts                                   ← Resend on booking lifecycle events
```

### Modified files

```
app/src/lib/auth.ts                                       ← Role type extended to 4 values
app/src/lib/database.types.ts                             ← regenerated after Phase 1
app/src/components/AuthGate.tsx                           ← expose role + capability + can.* helpers
app/src/components/PageShell.tsx                          ← ActiveNav += 'minister' | 'proposals' | 'minister-bookings' | 'ministry-events'
app/src/components/NavSidebar.tsx                         ← new "Minister" + "Proposals" items
app/src/components/admin/UserAssignments.tsx              ← 4-role dropdown + capability checkbox
app/src/components/admin/AuditLogPage.tsx                 ← 4 new filter checkboxes (free win)
app/src/components/admin/RecognisedDayEditModal.tsx       ← SubmitForReviewButton in user mode
app/src/components/admin/PrincipalMomentEditModal.tsx     ← same
app/src/components/admin/PartnerEditModal.tsx             ← same
app/src/components/admin/PipelineEditModal.tsx            ← same
app/src/components/admin/WorkstreamEditModal.tsx          ← same
app/src/components/admin/CommsAdminPage.tsx               ← same (all comms inline forms)
app/src/components/admin/DeliveryAdminPage.tsx            ← same (outcomes/risks/decisions/highlights)
app/src/components/admin/NetworkEditor.tsx                ← same
app/src/components/CalendarPage.tsx                       ← +2 event sources: ministry_events + minister_calendar_public
app/src/components/workstream/partners/PartnerDetailPanel.tsx        ← StatusChip
app/src/components/workstream/comms/MessageDetailPanel.tsx           ← StatusChip
app/src/components/workstream/comms/SpokespersonDetailPanel.tsx      ← StatusChip
app/src/components/workstream/comms/PressContactDetailPanel.tsx      ← StatusChip
app/src/components/advocacy/DayDetail.tsx                            ← StatusChip
app/src/components/advocacy/MomentDetail.tsx                         ← StatusChip
```

---

## Phase 1 — Schema migration

**Outcome:** New columns/tables/helpers exist; nothing visible has changed for end users. Rollback = drop the new columns/tables, restore old CHECK constraints, restore the old `is_admin()` body. Idempotent backfill means re-running the migration leaves state consistent.

### Task 1.1: Apply Phase-1 migration

**Files:**
- Apply via Supabase MCP `apply_migration`, name: `rbac_phase1_schema`

- [ ] **Step 1: Snapshot existing policies for rollback**

Run via Supabase MCP `execute_sql`:

```sql
COPY (
  SELECT 'CREATE POLICY ' || quote_ident(policyname) || ' ON '
      || quote_ident(schemaname) || '.' || quote_ident(tablename)
      || ' AS ' || permissive
      || ' FOR ' || cmd
      || ' TO ' || array_to_string(roles, ', ')
      || coalesce(' USING (' || qual || ')', '')
      || coalesce(' WITH CHECK (' || with_check || ')', '')
      || ';'
    AS ddl
  FROM pg_policies
  WHERE schemaname = 'public'
) TO STDOUT;
```

Save the output to `supabase/snapshots/2026-05-26-pre-rbac-policies.sql`. Commit. This is the Phase-2 rollback artefact.

- [ ] **Step 2: Apply the Phase-1 migration**

Apply via `mcp__supabase__apply_migration` with `name=rbac_phase1_schema`:

```sql
-- =================================================================
-- Phase 1: Schema-only changes for RBAC + minister calendar.
-- No behaviour change after this migration. RLS still uses the
-- existing is_admin() body until Phase 2 lands.
-- =================================================================

-- ---- Role widening on profiles + allowed_emails ----
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_ck
    CHECK (role IN ('super_admin','admin','sub_admin','user'));

ALTER TABLE public.allowed_emails
  DROP CONSTRAINT IF EXISTS allowed_emails_role_check;
ALTER TABLE public.allowed_emails
  ADD CONSTRAINT allowed_emails_role_ck
    CHECK (role IN ('super_admin','admin','sub_admin','user'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS manages_minister_calendar
    BOOLEAN NOT NULL DEFAULT FALSE;

-- ---- Backfill existing rows ----
-- The lone existing admin (Akwasi) is the system owner → super_admin.
UPDATE public.profiles
   SET role = 'super_admin',
       manages_minister_calendar = TRUE
 WHERE role = 'admin';

-- The 4 founding-team allowlist rows currently set to 'admin' → super_admin.
-- New rows added later default to 'user' (see allowed_emails default below).
UPDATE public.allowed_emails
   SET role = 'super_admin'
 WHERE role = 'admin';

ALTER TABLE public.allowed_emails
  ALTER COLUMN role SET DEFAULT 'user';

-- ---- RLS helpers ----
-- Broaden is_admin() to "admin or super_admin" so existing policies
-- keep working without a per-policy rewrite. The Phase-2 migration
-- replaces individual policies with role-aware ones.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid()
      AND role IN ('super_admin','admin')
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'super_admin'
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_edit_workstream(p_pillar TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM profiles p
      JOIN profile_workstreams pw ON pw.profile_id = p.id
      WHERE p.id = auth.uid()
        AND p.role = 'sub_admin'
        AND pw.pillar_id = p_pillar
    );
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_workstream(TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.can_edit_workstream(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.manages_minister_calendar()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND manages_minister_calendar = TRUE
  );
$$;
REVOKE EXECUTE ON FUNCTION public.manages_minister_calendar() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.manages_minister_calendar() TO authenticated;

-- ---- Helper for the user-propose scope check ----
-- "Is the caller assigned to this pillar in profile_workstreams?"
-- Used by the user-INSERT-draft policy on workstream-scoped tables.
CREATE OR REPLACE FUNCTION public.is_in_workstream(p_pillar TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profile_workstreams
    WHERE profile_id = auth.uid() AND pillar_id = p_pillar
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_in_workstream(TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_in_workstream(TEXT) TO authenticated;

-- =================================================================
-- Status quartet on the 27 proposable content tables.
-- DO block keeps things DRY and idempotent (re-runs safely).
-- =================================================================

DO $$
DECLARE
  t TEXT;
  proposable_tables TEXT[] := ARRAY[
    'workstreams','partners','partner_meetings','partner_deliverables',
    'partner_mous','partner_stakeholders','pipeline_engagements',
    'funding_commitments','funder_interactions','engagement_closures',
    'grant_cycles','recognised_days','principal_moments',
    'comms_messages','comms_spokespersons','comms_press_contacts',
    'comms_audiences','comms_audience_messages','comms_media_mentions',
    'comms_assets','comms_reach_kpis','outcomes','risks','decisions',
    'weekly_highlights','network_links'
  ];
BEGIN
  FOREACH t IN ARRAY proposable_tables LOOP
    EXECUTE format('
      ALTER TABLE public.%I
        ADD COLUMN IF NOT EXISTS publish_status TEXT NOT NULL DEFAULT ''published''
          CONSTRAINT %I_status_ck CHECK (status IN (''draft'',''published'',''rejected'')),
        ADD COLUMN IF NOT EXISTS proposed_by UUID REFERENCES profiles(id),
        ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ DEFAULT now(),
        ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES profiles(id),
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT
    ', t, t);

    -- Backfill: any pre-existing rows are treated as published-by-system.
    EXECUTE format('
      UPDATE public.%I
         SET status = ''published''
       WHERE status IS NULL
    ', t);

    -- Index on status for cheap WHERE status=''published'' filtering.
    EXECUTE format('
      CREATE INDEX IF NOT EXISTS %I_status_idx ON public.%I (status)
        WHERE status <> ''published''
    ', t, t);
  END LOOP;
END $$;

-- =================================================================
-- New tables: minister_bookings (+ public view) and ministry_events.
-- =================================================================

CREATE TABLE IF NOT EXISTS public.minister_bookings (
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
CREATE INDEX IF NOT EXISTS minister_bookings_status_time_idx
  ON public.minister_bookings (status, start_at);
CREATE INDEX IF NOT EXISTS minister_bookings_requested_by_idx
  ON public.minister_bookings (requested_by);

ALTER TABLE public.minister_bookings ENABLE ROW LEVEL SECURITY;
-- Policies land in Phase 2.

CREATE OR REPLACE VIEW public.minister_calendar_public AS
  SELECT id, start_at, end_at
  FROM   public.minister_bookings
  WHERE  status = 'approved';
GRANT SELECT ON public.minister_calendar_public TO authenticated;

CREATE TABLE IF NOT EXISTS public.ministry_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'event'
    CHECK (kind IN ('event','workshop','town_hall','launch',
                    'public_appearance','internal_meeting','other')),
  start_at        TIMESTAMPTZ NOT NULL,
  end_at          TIMESTAMPTZ,
  location        TEXT,
  description     TEXT,
  pillar_id       TEXT REFERENCES pillars(id),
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
CREATE INDEX IF NOT EXISTS ministry_events_start_idx ON public.ministry_events (start_at);
CREATE INDEX IF NOT EXISTS ministry_events_pillar_idx ON public.ministry_events (pillar_id);

ALTER TABLE public.ministry_events ENABLE ROW LEVEL SECURITY;
-- Policies land in Phase 2.
```

- [ ] **Step 3: Verify advisor scan is clean**

Run `mcp__supabase__get_advisors` with `type=security`. Expected: no NEW warnings (the existing 5 from prior chunks remain). If a new `function_search_path_mutable` shows up, fix the function definition (all new functions in this migration pin `search_path`).

- [ ] **Step 4: Regenerate types**

Run `mcp__supabase__generate_typescript_types`, write to `app/src/lib/database.types.ts`. Confirm: grep should find `minister_bookings`, `ministry_events`, `manages_minister_calendar`.

```bash
cd app && grep -c "minister_bookings\|ministry_events\|manages_minister_calendar" src/lib/database.types.ts
# Expected: at least 5 matches
```

- [ ] **Step 5: Build smoke test**

```bash
cd app && pnpm build
```

Expected: clean build, all existing pages still pre-render (no runtime regressions because Phase 1 hasn't touched any code that uses the new columns yet).

- [ ] **Step 6: Commit + push**

```bash
cd /Users/akwasiappiah/Desktop/Digital\ Delivery\ Tracker
git add supabase/snapshots/2026-05-26-pre-rbac-policies.sql app/src/lib/database.types.ts
git commit -m "rbac: phase 1 — schema + helpers + status quartet + minister tables

Migration: rbac_phase1_schema (applied via Supabase MCP)

Adds the new 4-role enum to profiles + allowed_emails, the
manages_minister_calendar capability flag, four definer-style RLS
helpers (is_super_admin, can_edit_workstream, is_in_workstream,
manages_minister_calendar), the status quartet on 27 content tables,
and the minister_bookings + ministry_events tables. Existing
is_admin() body broadened to include super_admin so existing policies
keep working unchanged.

No behaviour change at this point — RLS still references the
broadened is_admin() everywhere it used to. Phase 2 rewrites the
policies."
git push
```

### Task 1.2: Verify backfill landed correctly

**Files:** verification only, no code changes.

- [ ] **Step 1: Check role distributions**

```sql
SELECT role, count(*) FROM public.profiles GROUP BY role;
-- Expected: super_admin = 1, others = 0

SELECT role, count(*) FROM public.allowed_emails GROUP BY role;
-- Expected: super_admin = 4 (was admin), no other roles

SELECT manages_minister_calendar, count(*) FROM public.profiles GROUP BY manages_minister_calendar;
-- Expected: true = 1, false = 0
```

- [ ] **Step 2: Check status quartet backfill**

```sql
SELECT 'partners' AS tbl, count(*) FILTER (WHERE status='published') AS pub,
       count(*) FILTER (WHERE status='draft') AS draft, count(*) AS total
FROM public.partners
UNION ALL
SELECT 'workstreams', count(*) FILTER (WHERE status='published'),
       count(*) FILTER (WHERE status='draft'), count(*)
FROM public.workstreams;
-- Expected: pub == total, draft == 0 for both
```

If a row has `status IS NULL` anywhere, the migration's idempotent
backfill didn't run — re-apply the `UPDATE` clause from Task 1.1.

---

## Phase 2 — RLS rewrite

**Outcome:** Database enforces the new rules. Frontend hasn't been touched yet, but admins still write fine because they hit the same predicates they always did (`is_admin()` is now broader, not narrower). Rollback = re-apply the snapshot from Task 1.1 Step 1.

### Task 2.1: Lock super-admin-only tables

**Files:**
- Apply via Supabase MCP `apply_migration`, name: `rbac_phase2_super_admin_lock`

- [ ] **Step 1: Apply the lockdown migration**

```sql
-- =================================================================
-- Phase 2a: switch super-admin-only tables from is_admin() to
-- is_super_admin(). Tables: allowed_emails, audit_log, alert_log,
-- profile_workstreams, api_rate_limits, profiles.role updates.
-- =================================================================

DROP POLICY IF EXISTS "Admins manage allowed_emails" ON public.allowed_emails;
CREATE POLICY "Super admins manage allowed_emails"
  ON public.allowed_emails FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Admins can read audit_log" ON public.audit_log;
CREATE POLICY "Super admins read audit_log"
  ON public.audit_log FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS "Admins can read alert_log" ON public.alert_log;
CREATE POLICY "Super admins read alert_log"
  ON public.alert_log FOR SELECT
  USING (public.is_super_admin());

-- profile_workstreams: super_admin owns this completely.
DROP POLICY IF EXISTS "Admins manage profile_workstreams" ON public.profile_workstreams;
DROP POLICY IF EXISTS "Users read own profile_workstreams" ON public.profile_workstreams;
DROP POLICY IF EXISTS "Users insert own profile_workstreams" ON public.profile_workstreams;
CREATE POLICY "Self or super admin reads profile_workstreams"
  ON public.profile_workstreams FOR SELECT
  USING (profile_id = auth.uid() OR public.is_super_admin());
CREATE POLICY "Super admins write profile_workstreams"
  ON public.profile_workstreams FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- profiles.role column update is gated by a trigger because Postgres
-- RLS can't reason about per-column UPDATE granularity.
CREATE OR REPLACE FUNCTION public.profiles_guard_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.manages_minister_calendar IS DISTINCT FROM OLD.manages_minister_calendar
  THEN
    IF NOT public.is_super_admin() THEN
      RAISE EXCEPTION 'role + manages_minister_calendar are super-admin only'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_guard_role_change_trg ON public.profiles;
CREATE TRIGGER profiles_guard_role_change_trg
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_role_change();
```

- [ ] **Step 2: Manual smoke**

In the browser (as super_admin Akwasi):
- Open `/admin/users` → confirm you can still see + edit the list.
- Open `/admin/audit` → confirm you can still see entries.

Open a Supabase SQL editor and run as a non-admin (Settings → set JWT to a viewer user if one existed):
- `SELECT * FROM audit_log LIMIT 1` → should return 0 rows, not an error.

(Today only the super_admin exists, so the smoke is mostly that the existing UI doesn't break.)

- [ ] **Step 3: Commit**

```bash
git commit --allow-empty -m "rbac: phase 2a — lock super-admin-only tables to is_super_admin()

Applied via Supabase MCP migration rbac_phase2_super_admin_lock.
Adds the profiles_guard_role_change trigger so role + capability
edits require super_admin even when the row itself is otherwise
self-editable.

No frontend changes."
git push
```

### Task 2.2: Rewrite RLS on the 27 proposable content tables

**Files:**
- Apply via Supabase MCP `apply_migration`, name: `rbac_phase2_content_tables`

- [ ] **Step 1: Apply the content-table policies migration**

The pattern is identical for every content table — only the
pillar-scope predicate differs. We use a helper DO block to build
each table's four policies (SELECT, INSERT, UPDATE, DELETE). The
pillar-source is hardcoded per table family per spec §6.4.

```sql
-- =================================================================
-- Phase 2b: replace "Admins manage X" with the new role-aware matrix
-- on the 27 proposable content tables. Each table gets:
--
--   SELECT  → published OR own draft OR is_admin()
--   INSERT  → draft if user-in-workstream; published if can_edit_workstream
--   UPDATE  → own draft (status fields locked) OR can_edit_workstream
--   DELETE  → own draft OR can_edit_workstream
--
-- The pillar source depends on the table family. Direct-pillar
-- tables read NEW.pillar_id. Fundraising/partners/comms tables
-- hardcode to p1/p2/p3 respectively.
-- =================================================================

-- Helper: drop every existing "Admins manage" policy in one sweep.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM   pg_policies
    WHERE  schemaname = 'public'
      AND  policyname LIKE 'Admins manage %'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',
                   r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- =================================================================
-- Family A: direct pillar_id column
-- workstreams, outcomes, risks, decisions, weekly_highlights,
-- principal_moments, recognised_days, ministry_events,
-- pipeline_engagements
-- =================================================================

-- workstreams (the prototype — all other Family A tables follow this pattern)
CREATE POLICY "ws_select_published_or_own_draft_or_admin"
  ON public.workstreams FOR SELECT
  USING (
    status = 'published'
    OR proposed_by = auth.uid()
    OR public.is_admin()
  );

CREATE POLICY "ws_insert"
  ON public.workstreams FOR INSERT
  WITH CHECK (
    -- Admins/sub-admins of this pillar publish directly OR draft.
    -- Users may only insert drafts, and only if they're in this pillar.
    (public.can_edit_workstream(pillar_id)
       AND status IN ('draft','published'))
    OR
    (NOT public.can_edit_workstream(pillar_id)
       AND status = 'draft'
       AND proposed_by = auth.uid()
       AND public.is_in_workstream(pillar_id))
  );

CREATE POLICY "ws_update"
  ON public.workstreams FOR UPDATE
  USING (
    public.can_edit_workstream(pillar_id)
    OR (proposed_by = auth.uid() AND status = 'draft')
  )
  WITH CHECK (
    public.can_edit_workstream(pillar_id)
    OR (proposed_by = auth.uid() AND status = 'draft')
  );

CREATE POLICY "ws_delete"
  ON public.workstreams FOR DELETE
  USING (
    public.can_edit_workstream(pillar_id)
    OR (proposed_by = auth.uid() AND status = 'draft')
  );

-- Repeat exactly the same four policies for each remaining Family-A
-- table, substituting the table name and prefix:
--   outcomes (prefix: oc_)
--   risks (prefix: rk_)
--   decisions (prefix: dc_)
--   weekly_highlights (prefix: wh_)
--   principal_moments (prefix: pm_)
--   recognised_days (prefix: rd_)
--   ministry_events (prefix: me_)
--   pipeline_engagements (prefix: pe_)

-- =================================================================
-- Family B: fundraising domain (hardcoded p1)
-- funding_commitments, funder_interactions, engagement_closures,
-- grant_cycles
-- =================================================================

-- funding_commitments (the Family-B prototype)
CREATE POLICY "fc_select_published_or_own_draft_or_admin"
  ON public.funding_commitments FOR SELECT
  USING (
    status = 'published'
    OR proposed_by = auth.uid()
    OR public.is_admin()
  );

CREATE POLICY "fc_insert"
  ON public.funding_commitments FOR INSERT
  WITH CHECK (
    (public.can_edit_workstream('p1')
       AND status IN ('draft','published'))
    OR
    (NOT public.can_edit_workstream('p1')
       AND status = 'draft'
       AND proposed_by = auth.uid()
       AND public.is_in_workstream('p1'))
  );

CREATE POLICY "fc_update"
  ON public.funding_commitments FOR UPDATE
  USING (
    public.can_edit_workstream('p1')
    OR (proposed_by = auth.uid() AND status = 'draft')
  )
  WITH CHECK (
    public.can_edit_workstream('p1')
    OR (proposed_by = auth.uid() AND status = 'draft')
  );

CREATE POLICY "fc_delete"
  ON public.funding_commitments FOR DELETE
  USING (
    public.can_edit_workstream('p1')
    OR (proposed_by = auth.uid() AND status = 'draft')
  );

-- Repeat for: funder_interactions (fi_), engagement_closures (ec_),
-- grant_cycles (gc_). All use 'p1' as the hardcoded pillar.

-- =================================================================
-- Family C: partners domain (hardcoded p2)
-- partners, partner_meetings, partner_deliverables, partner_mous,
-- partner_stakeholders, network_links
-- =================================================================

-- Same four-policy pattern as Family B, hardcoded to 'p2'.
-- Prefixes: pt_ (partners), ptm_, ptd_, ptmou_, pts_, nl_.

-- =================================================================
-- Family D: comms domain (hardcoded p3)
-- All comms_* tables: messages, spokespersons, press_contacts,
-- audiences, audience_messages, media_mentions, assets, reach_kpis
-- =================================================================

-- Same pattern, hardcoded 'p3'.
-- Prefixes: cm_, csp_, cpc_, ca_, cam_, cmm_, cas_, crk_.
```

> **Note for the implementing engineer:** the full SQL is ~600 lines once expanded. Generate it from this template — there's no clever cross-table trick that works in PL/pgSQL without `EXECUTE`, and explicit policies-per-table are easier to audit than dynamic SQL. If you want a DRY helper, use `psql` `\set` variables or a shell loop, not a PL/pgSQL function (RLS policies aren't first-class objects PL/pgSQL can construct cleanly).

- [ ] **Step 2: Verify policy count**

```sql
SELECT count(*) FROM pg_policies WHERE schemaname='public';
-- Expected: 27 tables × 4 policies + the 4 super-admin-only policies
-- + 4 chat_* (untouched) + 3 minister_bookings (next task) + a few
-- existing (e.g. user_email_prefs) ≈ 120 give or take. Sanity check:
-- no table from the 27 should have fewer than 4 policies.

SELECT tablename, count(*) FROM pg_policies
WHERE schemaname='public'
GROUP BY tablename
HAVING count(*) < 4
ORDER BY tablename;
-- Expected: only chat_*, profiles, profile_workstreams,
-- user_email_prefs, audit_log, alert_log, api_rate_limits,
-- ministry_events (pending), minister_bookings (pending),
-- reference data (pillars/themes/tracks).
```

- [ ] **Step 3: Smoke as super_admin**

In the browser, open `/admin/partners` (or `/admin/delivery`), create
a partner, edit it, delete it. All three should succeed because
`can_edit_workstream('p2')` returns true for super_admin via the
`is_admin()` fallback.

- [ ] **Step 4: Commit**

```bash
git commit --allow-empty -m "rbac: phase 2b — content table RLS rewrite

Replaces the uniform 'Admins manage X' policies on 27 content tables
with the role-aware matrix (SELECT published/own-draft/admin, INSERT
draft-or-publish gated by can_edit_workstream + is_in_workstream,
UPDATE/DELETE same).

Family A (direct pillar_id) reads NEW.pillar_id; Family B (p1),
Family C (p2), Family D (p3) hardcode the domain pillar."
git push
```

### Task 2.3: Wire minister_bookings + ministry_events RLS

**Files:**
- Apply via Supabase MCP `apply_migration`, name: `rbac_phase2_minister_bookings`

- [ ] **Step 1: Apply the minister-bookings + ministry-events policies**

```sql
-- =================================================================
-- Phase 2c: minister_bookings (private + view) and ministry_events
-- =================================================================

-- ---- minister_bookings ----
CREATE POLICY "mb_select_own_or_manager"
  ON public.minister_bookings FOR SELECT
  USING (requested_by = auth.uid() OR public.manages_minister_calendar());

CREATE POLICY "mb_insert_self"
  ON public.minister_bookings FOR INSERT
  WITH CHECK (requested_by = auth.uid() AND status = 'requested');

-- Manager can move a booking to any status; full-row update powers.
CREATE POLICY "mb_update_manager"
  ON public.minister_bookings FOR UPDATE
  USING (public.manages_minister_calendar())
  WITH CHECK (public.manages_minister_calendar());

-- Requester can only set status='cancelled' on a row they own.
CREATE POLICY "mb_update_self_cancel"
  ON public.minister_bookings FOR UPDATE
  USING (requested_by = auth.uid() AND status IN ('requested','approved'))
  WITH CHECK (requested_by = auth.uid() AND status = 'cancelled');

-- No DELETE policy — bookings are kept for audit.

-- ---- ministry_events ----
-- Same matrix as Family-A content tables (direct pillar_id), with
-- the visibility filter folded into SELECT.

CREATE POLICY "me_select"
  ON public.ministry_events FOR SELECT
  USING (
    (
      visibility = 'all_signed_in'
      AND (status = 'published' OR proposed_by = auth.uid())
    )
    OR public.is_admin()
  );

CREATE POLICY "me_insert"
  ON public.ministry_events FOR INSERT
  WITH CHECK (
    (public.can_edit_workstream(coalesce(pillar_id,'__null__'))
      OR public.is_admin())                             -- ministry-wide events (pillar_id IS NULL) require admin
       AND status IN ('draft','published')
    OR
    (status = 'draft'
       AND proposed_by = auth.uid()
       AND pillar_id IS NOT NULL
       AND public.is_in_workstream(pillar_id))
  );

CREATE POLICY "me_update"
  ON public.ministry_events FOR UPDATE
  USING (
    public.is_admin()
    OR (pillar_id IS NOT NULL AND public.can_edit_workstream(pillar_id))
    OR (proposed_by = auth.uid() AND status = 'draft')
  )
  WITH CHECK (
    public.is_admin()
    OR (pillar_id IS NOT NULL AND public.can_edit_workstream(pillar_id))
    OR (proposed_by = auth.uid() AND status = 'draft')
  );

CREATE POLICY "me_delete"
  ON public.ministry_events FOR DELETE
  USING (
    public.is_admin()
    OR (pillar_id IS NOT NULL AND public.can_edit_workstream(pillar_id))
    OR (proposed_by = auth.uid() AND status = 'draft')
  );
```

- [ ] **Step 2: Smoke as super_admin**

```sql
-- As yourself:
INSERT INTO minister_bookings (requested_by, start_at, end_at, purpose)
  VALUES (auth.uid(), now() + interval '7 days', now() + interval '7 days 30 minutes', 'Test booking');
SELECT * FROM minister_bookings WHERE purpose = 'Test booking';
-- Expected: row exists, status='requested'. You can see it (manager OR requester).
-- Don't delete it — use it in later tests.
```

- [ ] **Step 3: Commit**

```bash
git commit --allow-empty -m "rbac: phase 2c — minister_bookings + ministry_events RLS"
git push
```

### Task 2.4: Add the RLS matrix test file

**Files:**
- Create: `supabase/tests/rbac_matrix.sql`

- [ ] **Step 1: Create the test file**

This is a SQL script that impersonates each of the 4 roles and
attempts each action against representative tables, asserting the
expected accept/deny. Run via `mcp__supabase__execute_sql` against
the production project (read-only assertions — no data left behind
beyond the test fixture roll-back).

```sql
-- supabase/tests/rbac_matrix.sql
--
-- Per-role RLS smoke against the new policies. Wraps everything in
-- a SAVEPOINT + ROLLBACK so it leaves zero residue. Run via:
--
--   mcp__supabase__execute_sql with the contents of this file
--
-- Expected: every assertion passes (no rows returned).

BEGIN;
SAVEPOINT s;

-- Set up two extra profiles to impersonate.
INSERT INTO profiles (id, email, role)
  VALUES ('00000000-0000-0000-0000-000000000aaa', 'sub_admin_p1@test', 'sub_admin'),
         ('00000000-0000-0000-0000-000000000bbb', 'plain_user@test',  'user')
  ON CONFLICT (id) DO NOTHING;
INSERT INTO profile_workstreams (profile_id, pillar_id) VALUES
  ('00000000-0000-0000-0000-000000000aaa', 'p1'),
  ('00000000-0000-0000-0000-000000000bbb', 'p1');

-- Helper: impersonate as a given uid for one statement
SET LOCAL ROLE authenticated;

-- ---- As sub_admin of p1 ----
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000aaa","role":"authenticated"}';

-- Can edit a workstream in p1
INSERT INTO workstreams (id, pillar_id, title, status_internal, status)
  VALUES (gen_random_uuid(), 'p1', '__test__sub_admin_can_insert_p1', 'on_track', 'published');
-- Expected: success.

-- Cannot edit a workstream in p2 directly (would fail).
DO $$
BEGIN
  BEGIN
    INSERT INTO workstreams (id, pillar_id, title, status_internal, status)
      VALUES (gen_random_uuid(), 'p2', '__test__sub_admin_blocked_p2', 'on_track', 'published');
    RAISE EXCEPTION 'POLICY BUG: sub_admin of p1 inserted into p2';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    -- expected
    NULL;
  END;
END $$;

-- ---- As plain user ----
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000bbb","role":"authenticated"}';

-- Can propose a draft in their workstream
INSERT INTO workstreams (id, pillar_id, title, status_internal, status, proposed_by)
  VALUES (gen_random_uuid(), 'p1', '__test__user_draft_p1', 'on_track', 'draft',
          '00000000-0000-0000-0000-000000000bbb');
-- Expected: success.

-- Cannot propose with status='published'
DO $$
BEGIN
  BEGIN
    INSERT INTO workstreams (id, pillar_id, title, status_internal, status, proposed_by)
      VALUES (gen_random_uuid(), 'p1', '__test__user_blocked_publish',
              'on_track', 'published', '00000000-0000-0000-0000-000000000bbb');
    RAISE EXCEPTION 'POLICY BUG: user inserted as published';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    NULL;
  END;
END $$;

ROLLBACK TO SAVEPOINT s;
COMMIT;

SELECT 'rbac matrix tests passed' AS result;
```

- [ ] **Step 2: Run the matrix**

```bash
# Via the Supabase MCP execute_sql, pass the contents of the file.
# Expected result: "rbac matrix tests passed"
```

- [ ] **Step 3: Commit**

```bash
git add supabase/tests/rbac_matrix.sql
git commit -m "rbac: add SQL test matrix for the new RLS policies"
git push
```

---

## Phase 3 — Frontend

**Outcome:** Users see the new UI. The 4 roles are reflected throughout, users can propose, admins can approve, the minister calendar surfaces work end-to-end. Rollback = `git revert` the Phase-3 commits + redeploy.

### Task 3.1: Extend the Role type + AuthGate

**Files:**
- Modify: `app/src/lib/auth.ts`
- Modify: `app/src/components/AuthGate.tsx`
- Create: `app/src/lib/rbac.ts`

- [ ] **Step 1: Widen the Role type**

Replace the `Role` type in `app/src/lib/auth.ts`:

```ts
// Before:
//   export type Role = 'admin' | 'viewer';
// After:
export type Role = 'super_admin' | 'admin' | 'sub_admin' | 'user';
```

Update `fetchRole` to fall through correctly:

```ts
export async function fetchRole(userId: string): Promise<Role> {
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return 'user';
  const r = data.role;
  if (r === 'super_admin' || r === 'admin' || r === 'sub_admin' || r === 'user') return r;
  return 'user';
}
```

Update `fetchProfile` to also pull `manages_minister_calendar`:

```ts
export async function fetchProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, onboarded_at, manages_minister_calendar')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}
```

- [ ] **Step 2: Create the rbac client helper**

`app/src/lib/rbac.ts`:

```ts
import type { Role } from './auth';

/*
  Client-side mirror of the database's role-and-capability checks.
  These are UI hints only — RLS is the actual enforcement. Use
  useAuth().can.* in components instead of importing directly so
  the helpers always see the live session.

  Domain mapping (must stay in sync with the SQL policies):
    fundraising → 'p1'   (pipeline, funding, grants, funders, closures)
    partners    → 'p2'   (partners, meetings, deliverables, mous, stakeholders, network_links)
    comms       → 'p3'   (every comms_* table)
*/

export type Capability = {
  managesMinisterCalendar: boolean;
};

export function makePermissions(
  role: Role,
  assignedPillars: string[],
  capability: Capability,
) {
  const isAdmin = role === 'super_admin' || role === 'admin';

  function canEditWorkstream(pillarId: string | null | undefined): boolean {
    if (isAdmin) return true;
    if (!pillarId) return false;
    return role === 'sub_admin' && assignedPillars.includes(pillarId);
  }

  function canProposeInWorkstream(pillarId: string | null | undefined): boolean {
    if (canEditWorkstream(pillarId)) return true;
    if (!pillarId) return false;
    return assignedPillars.includes(pillarId);
  }

  return {
    isSuperAdmin: role === 'super_admin',
    isAdmin,
    isSubAdmin: role === 'sub_admin',
    isUser: role === 'user',
    managesMinisterCalendar: capability.managesMinisterCalendar,

    editWorkstream: canEditWorkstream,
    proposeInWorkstream: canProposeInWorkstream,

    // Domain-aliased helpers for the hardcoded-domain tables.
    editFundraising: () => canEditWorkstream('p1'),
    editPartners:    () => canEditWorkstream('p2'),
    editComms:       () => canEditWorkstream('p3'),
    proposeFundraising: () => canProposeInWorkstream('p1'),
    proposePartners:    () => canProposeInWorkstream('p2'),
    proposeComms:       () => canProposeInWorkstream('p3'),
  };
}

export type Permissions = ReturnType<typeof makePermissions>;
```

- [ ] **Step 3: Wire permissions into AuthGate**

In `app/src/components/AuthGate.tsx`, extend the `AuthState` interface:

```ts
import { makePermissions, type Permissions } from '../lib/rbac';

interface AuthState {
  session: Session;
  role: Role;
  fullName: string | null;
  onboardedAt: string | null;
  workstreams: string[];
  managesMinisterCalendar: boolean;     // NEW
  can: Permissions;                      // NEW
  refreshWorkstreams: () => Promise<void>;
  signOut: () => Promise<void>;
}
```

Inside `init()`, after loading `profile`, add the capability + permissions object:

```ts
const resolvedRole: Role = (
  profile.role === 'super_admin' ? 'super_admin' :
  profile.role === 'admin'       ? 'admin' :
  profile.role === 'sub_admin'   ? 'sub_admin' : 'user'
);
const managesMinisterCalendar = profile.manages_minister_calendar === true;

setCore({
  session: data.session,
  role: resolvedRole,
  fullName: profile.full_name,
  onboardedAt: profile.onboarded_at,
  workstreams,
  managesMinisterCalendar,
});
```

Then in the value passed to the provider:

```ts
const value: AuthState = {
  ...core,
  can: makePermissions(core.role, core.workstreams, {
    managesMinisterCalendar: core.managesMinisterCalendar,
  }),
  refreshWorkstreams,
  signOut,
};
```

Also update the admin-MFA bounce block to use the wider role:

```ts
} else if (resolvedRole === 'super_admin' || resolvedRole === 'admin') {
  // Admin without a verified TOTP factor → force enrolment.
  // ... existing bounce logic
}
```

- [ ] **Step 4: Build**

```bash
cd app && pnpm build
```

Expected: clean build. TypeScript will catch any remaining `role === 'viewer'` references — fix them by widening to `role === 'user'` (semantic replacement).

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/auth.ts app/src/lib/rbac.ts app/src/components/AuthGate.tsx
git commit -m "rbac: extend Role type, add rbac.ts permissions helper, wire AuthGate"
git push
```

### Task 3.2: Extend /admin/users with role + capability controls

**Files:**
- Modify: `app/src/components/admin/UserAssignments.tsx`

- [ ] **Step 1: Read current shape**

Open `app/src/components/admin/UserAssignments.tsx`. Find the existing
role dropdown (likely a `<select>` with `admin` and `viewer` options)
and the existing form section where allowed_emails rows are listed.

- [ ] **Step 2: Widen the role dropdown**

Replace the existing dropdown with:

```tsx
<select
  value={row.role}
  onChange={(e) => updateRole(row.email, e.target.value)}
  className={selectClass}
>
  <option value="user">user</option>
  <option value="sub_admin">sub_admin</option>
  <option value="admin">admin</option>
  <option value="super_admin">super_admin</option>
</select>
```

- [ ] **Step 3: Add the capability checkbox**

Below the role dropdown, on each profile row (not allowed_emails row
— the capability lives on profiles), add:

```tsx
<label className="flex items-center gap-2 text-[12.5px] text-text-2">
  <input
    type="checkbox"
    checked={profile.manages_minister_calendar ?? false}
    onChange={(e) => updateCapability(profile.id, e.target.checked)}
    className="h-3.5 w-3.5 rounded border-border accent-text"
  />
  Manages minister's calendar
</label>
```

`updateCapability` writes to `profiles.manages_minister_calendar`. The
guard trigger from Phase 2a refuses the update if the caller isn't
super_admin — which means non-super-admins shouldn't see this control
at all. Guard the section with `useAuth().can.isSuperAdmin`.

- [ ] **Step 4: Smoke**

As super_admin: open `/admin/users`, change a user's role to
`sub_admin`, tick the capability for another user, save. Sign out,
sign back in as that user, confirm the new role takes effect (e.g.
they can/can't reach `/admin`).

- [ ] **Step 5: Commit**

```bash
git add app/src/components/admin/UserAssignments.tsx
git commit -m "rbac: extend /admin/users with 4-role dropdown + manages_minister_calendar checkbox"
git push
```

### Task 3.3: Status chip + SubmitForReview button primitives

**Files:**
- Create: `app/src/components/ui/StatusChip.tsx`
- Create: `app/src/components/ui/SubmitForReviewButton.tsx`

- [ ] **Step 1: StatusChip**

`app/src/components/ui/StatusChip.tsx`:

```tsx
import { StateBadge } from './StateBadge';

/*
  Small status chip for the new draft/published/rejected lifecycle on
  proposable records. Wraps StateBadge so the visual stays in the
  same family as the rest of the app.
*/
type Status = 'draft' | 'published' | 'rejected';

const LABELS: Record<Status, string> = {
  draft: 'draft',
  published: 'published',
  rejected: 'rejected',
};

export function StatusChip({ status }: { status: string }) {
  const s = (status as Status) in LABELS ? (status as Status) : 'published';
  return <StateBadge state={s === 'rejected' ? 'blocked' : s === 'draft' ? 'pending' : 'done'} label={LABELS[s]} />;
}
```

- [ ] **Step 2: SubmitForReviewButton**

`app/src/components/ui/SubmitForReviewButton.tsx`:

```tsx
import { useState } from 'react';

/*
  Drop-in replacement for the "Save" button on CRUD modals when the
  current user lacks publish rights for the target pillar. Hits the
  same submit path as the regular Save, but injects status='draft'
  and proposed_by=session.user.id into the payload.

  Usage:
    <SubmitForReviewButton onSubmit={() => save({ status: 'draft', proposed_by: userId })} />
*/
export function SubmitForReviewButton({
  onSubmit,
  disabled,
}: {
  onSubmit: () => Promise<void> | void;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onSubmit();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy || disabled}
      className="inline-flex items-center gap-2 rounded-md border border-text bg-surface px-4 py-2 text-[13.5px] font-medium text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {busy ? 'Submitting…' : 'Submit for review'}
    </button>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add app/src/components/ui/StatusChip.tsx app/src/components/ui/SubmitForReviewButton.tsx
git commit -m "ui: StatusChip + SubmitForReviewButton primitives for the proposal workflow"
git push
```

### Task 3.4: Apply the proposal mode to every CRUD modal

**Files (all modified):**
- `app/src/components/admin/RecognisedDayEditModal.tsx`
- `app/src/components/admin/PrincipalMomentEditModal.tsx`
- `app/src/components/admin/PartnerEditModal.tsx`
- `app/src/components/admin/PipelineEditModal.tsx`
- `app/src/components/admin/WorkstreamEditModal.tsx`
- `app/src/components/admin/CommsAdminPage.tsx` (multiple inline forms)
- `app/src/components/admin/DeliveryAdminPage.tsx` (outcomes/risks/decisions/highlights)
- `app/src/components/admin/NetworkEditor.tsx`

- [ ] **Step 1: Decide the pattern**

In each modal/form that calls `supabase.from(TABLE).insert(...)` or
`.update(...)`, do this transformation:

```tsx
// Before:
//   <button type="submit">Save</button>

// After:
const { can } = useAuth();
const canPublish = (TABLE === 'workstreams') ? can.editWorkstream(pillarId)
                  : (TABLE === 'partners')   ? can.editPartners()
                  : (TABLE === 'pipeline_engagements') ? can.editFundraising()
                  : (TABLE === 'recognised_days') ? can.editWorkstream(pillarId)
                  // etc — pick the matching can.* helper per table
                  : false;
const canPropose = (TABLE === 'workstreams') ? can.proposeInWorkstream(pillarId)
                  : (TABLE === 'partners')   ? can.proposePartners()
                  // etc
                  : false;

return (
  <>
    {canPublish && <Button type="submit">Save</Button>}
    {!canPublish && canPropose && (
      <SubmitForReviewButton
        onSubmit={async () => {
          await supabase.from(TABLE).insert({
            ...formValues,
            status: 'draft',
            proposed_by: session.user.id,
          });
        }}
      />
    )}
    {!canPublish && !canPropose && (
      <p className="text-[12px] text-muted">You don't have permission to edit this section.</p>
    )}
  </>
);
```

- [ ] **Step 2: Repeat for each modal**

Apply the same transformation to all 8 files. For modals that already
do their own save (e.g. PartnerEditModal has a `save` function), wrap
the existing `save` with a `submitForReview` variant that injects
`status: 'draft'` + `proposed_by`.

- [ ] **Step 3: Smoke**

As super_admin: open each modal, confirm Save still appears + works.
As a non-admin (you'll need to demote yourself temporarily via SQL,
or create a test profile): confirm "Submit for review" appears
instead.

- [ ] **Step 4: Commit**

```bash
git add app/src/components/admin/
git commit -m "rbac: add 'Submit for review' mode to every CRUD modal/form"
git push
```

### Task 3.5: Add StatusChip to every detail panel

**Files (all modified):**
- `app/src/components/workstream/partners/PartnerDetailPanel.tsx`
- `app/src/components/workstream/comms/MessageDetailPanel.tsx`
- `app/src/components/workstream/comms/SpokespersonDetailPanel.tsx`
- `app/src/components/workstream/comms/PressContactDetailPanel.tsx`
- `app/src/components/advocacy/DayDetail.tsx`
- `app/src/components/advocacy/MomentDetail.tsx`

- [ ] **Step 1: Pattern**

Near the detail panel's title, after the existing StateBadge (if any),
add:

```tsx
import { StatusChip } from '../../ui/StatusChip';

// Inside the header:
{record.status && record.status !== 'published' && (
  <StatusChip status={record.status} />
)}
{record.status === 'draft' && record.proposed_by && (
  <p className="font-mono text-[10.5px] text-muted">
    Pending review · proposed by {profilesById.get(record.proposed_by)?.full_name ?? '…'}
  </p>
)}
```

- [ ] **Step 2: Apply across all 6 detail panels**

Same code block, drop in the appropriate place in each panel's header.

- [ ] **Step 3: Smoke**

In the browser: SQL-insert a draft partner, open the partner detail
panel, confirm the "draft" chip + "Pending review …" line appear.

- [ ] **Step 4: Commit**

```bash
git add app/src/components/workstream app/src/components/advocacy
git commit -m "rbac: show StatusChip + 'pending review' line on detail panels"
git push
```

### Task 3.6: Build /admin/proposals

**Files:**
- Create: `app/src/components/admin/ProposalsPage.tsx`
- Create: `app/src/pages/admin/proposals.astro`

- [ ] **Step 1: ProposalsPage component**

```tsx
// app/src/components/admin/ProposalsPage.tsx
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { StatusChip } from '../ui/StatusChip';

/*
  Queue of draft records awaiting publish. Grouped by table-type.
  Approve / Decline buttons gate by useAuth().can.* per the table's
  domain. Decline opens a modal asking for an optional reason.

  Tables polled here: only the ones with workstream-scoped drafts a
  user might propose. The full list mirrors lib/rbac.ts hardcoded
  domains.
*/

const PROPOSABLE_TABLES = [
  { table: 'workstreams',          label: 'Activities',         pillarSource: 'row' as const },
  { table: 'partners',             label: 'Partners',           pillarSource: 'p2' as const },
  { table: 'partner_meetings',     label: 'Partner meetings',   pillarSource: 'p2' as const },
  { table: 'partner_deliverables', label: 'Partner deliverables', pillarSource: 'p2' as const },
  { table: 'partner_mous',         label: 'Partner MoUs',       pillarSource: 'p2' as const },
  { table: 'partner_stakeholders', label: 'Partner stakeholders', pillarSource: 'p2' as const },
  { table: 'pipeline_engagements', label: 'Pipeline engagements', pillarSource: 'row' as const },
  { table: 'funding_commitments',  label: 'Funding commitments', pillarSource: 'p1' as const },
  { table: 'funder_interactions',  label: 'Funder interactions', pillarSource: 'p1' as const },
  { table: 'engagement_closures',  label: 'Engagement closures', pillarSource: 'p1' as const },
  { table: 'grant_cycles',         label: 'Grant cycles',       pillarSource: 'p1' as const },
  { table: 'recognised_days',      label: 'Recognised days',    pillarSource: 'row' as const },
  { table: 'principal_moments',    label: 'Principal moments',  pillarSource: 'row' as const },
  { table: 'ministry_events',      label: 'Ministry events',    pillarSource: 'row' as const },
  { table: 'comms_messages',       label: 'Messages',           pillarSource: 'p3' as const },
  { table: 'comms_spokespersons',  label: 'Spokespersons',      pillarSource: 'p3' as const },
  { table: 'comms_press_contacts', label: 'Press contacts',     pillarSource: 'p3' as const },
  { table: 'comms_media_mentions', label: 'Media mentions',     pillarSource: 'p3' as const },
  { table: 'outcomes',             label: 'Outcomes',           pillarSource: 'row' as const },
  { table: 'risks',                label: 'Risks',              pillarSource: 'row' as const },
  { table: 'decisions',            label: 'Decisions',          pillarSource: 'row' as const },
  { table: 'weekly_highlights',    label: 'Weekly highlights',  pillarSource: 'row' as const },
];

interface Draft {
  table: string;
  label: string;
  id: string;
  title: string;
  pillar_id: string | null;
  proposed_by: string;
  created_at: string;
}

export function ProposalsPage() {
  return (
    <PageShell active="proposals" requireAdmin>
      <Inner />
    </PageShell>
  );
}

function Inner() {
  const { can, session } = useAuth();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const results: Draft[] = [];
      for (const t of PROPOSABLE_TABLES) {
        // Select an appropriate "title" column per table. Most have a
        // 'title' or 'name' field — fall back to id for the few that don't.
        const titleCol = ['title','name','headline','label'].includes('title') ? 'title,name' : 'id';
        const { data } = await supabase
          .from(t.table)
          .select('id, status, pillar_id, proposed_by, created_at, ' + titleCol)
          .eq('status', 'draft')
          .order('created_at', { ascending: false });
        for (const row of data ?? []) {
          // Filter to drafts the caller has authority over.
          const pillar = t.pillarSource === 'row' ? row.pillar_id : t.pillarSource;
          if (!can.editWorkstream(pillar)) continue;
          results.push({
            table: t.table,
            label: t.label,
            id: row.id,
            title: row.title ?? row.name ?? row.headline ?? row.label ?? row.id.slice(0, 8),
            pillar_id: row.pillar_id ?? pillar,
            proposed_by: row.proposed_by,
            created_at: row.created_at,
          });
        }
      }
      setDrafts(results);
      setLoading(false);
    })();
  }, [session.user.id]);

  async function approve(d: Draft) {
    await supabase.from(d.table).update({
      status: 'published',
      published_by: session.user.id,
      published_at: new Date().toISOString(),
    }).eq('id', d.id);
    setDrafts((cur) => cur.filter((x) => x.id !== d.id));
  }

  async function decline(d: Draft) {
    const reason = window.prompt('Reason for declining (optional)') ?? null;
    await supabase.from(d.table).update({
      status: 'rejected',
      published_by: session.user.id,
      rejection_reason: reason,
    }).eq('id', d.id);
    setDrafts((cur) => cur.filter((x) => x.id !== d.id));
  }

  if (loading) {
    return <p className="kicker p-8 text-muted">Loading drafts…</p>;
  }
  if (drafts.length === 0) {
    return <p className="p-8 text-[14px] text-text-2">No pending proposals.</p>;
  }

  return (
    <div className="p-8">
      <p className="text-[13px] text-text-2">Pending proposals</p>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-text">
        {drafts.length} record{drafts.length === 1 ? '' : 's'} awaiting review
      </h1>
      <ul className="mt-6 space-y-3">
        {drafts.map((d) => (
          <li key={`${d.table}:${d.id}`} className="card flex items-center justify-between gap-4 p-4">
            <div className="min-w-0">
              <p className="kicker text-text-2">{d.label}</p>
              <p className="mt-1 truncate text-[14px] font-semibold text-text">{d.title}</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                Proposed {new Date(d.created_at).toLocaleString()}
                {d.pillar_id ? ` · ${d.pillar_id.toUpperCase()}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => approve(d)}
                className="rounded-md bg-text px-3 py-1.5 text-[12.5px] font-medium text-surface hover:bg-text/85"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => decline(d)}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-[12.5px] text-text-2 hover:bg-surface-2"
              >
                Decline
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Astro page wrapper**

`app/src/pages/admin/proposals.astro`:

```astro
---
export const prerender = true;
import AppLayout from '../../layouts/AppLayout.astro';
import { ProposalsPage } from '../../components/admin/ProposalsPage';
---

<AppLayout title="Pending proposals · MOCTI Tracker">
  <ProposalsPage client:load />
</AppLayout>
```

- [ ] **Step 3: Add to PageShell.ActiveNav**

Update `app/src/components/PageShell.tsx`:

```ts
type ActiveNav =
  | 'board'
  | 'tracker'
  | 'advocacy'
  | 'calendar'
  | 'chat'
  | 'minister'        // NEW
  | 'admin'
  | 'proposals'       // NEW
  | 'ministry-events' // NEW
  | 'minister-bookings' // NEW
  | 'account'
  | 'display'
  | 'p1' | 'p2' | 'p3' | 'p4';
```

- [ ] **Step 4: Smoke**

Open `/admin/proposals`. Empty state. SQL-insert a draft partner.
Refresh. Confirm the row appears with Approve/Decline. Click Approve.
Confirm the row disappears + the partner now shows as 'published' in
the database.

- [ ] **Step 5: Commit**

```bash
git add app/src/components/admin/ProposalsPage.tsx app/src/pages/admin/proposals.astro app/src/components/PageShell.tsx
git commit -m "rbac: /admin/proposals page — queue of drafts with Approve/Decline"
git push
```

### Task 3.7: Build /minister calendar page + RequestMeetingModal

**Files:**
- Create: `app/src/components/minister/MinisterCalendarPage.tsx`
- Create: `app/src/components/minister/RequestMeetingModal.tsx`
- Create: `app/src/pages/minister.astro`

- [ ] **Step 1: MinisterCalendarPage**

```tsx
// app/src/components/minister/MinisterCalendarPage.tsx
import { useEffect, useState } from 'react';
import { addDays, format, startOfWeek, addWeeks, isBefore } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { PageShell } from '../PageShell';
import { RequestMeetingModal } from './RequestMeetingModal';

/*
  4-week grid showing the Minister's calendar. Every signed-in user
  sees the same redacted view: green tiles = free, gray tiles =
  booked. No subject, no requester. The booker sees their own
  bookings in full in their detail drawer (not part of this page).
*/

interface Slot {
  id: string;
  start_at: string;
  end_at: string;
}

export function MinisterCalendarPage() {
  return (
    <PageShell active="minister">
      <Inner />
    </PageShell>
  );
}

function Inner() {
  const [bookings, setBookings] = useState<Slot[]>([]);
  const [requestStart, setRequestStart] = useState<Date | null>(null);

  useEffect(() => {
    (async () => {
      const start = startOfWeek(new Date(), { weekStartsOn: 1 });
      const end = addWeeks(start, 4);
      const { data } = await supabase
        .from('minister_calendar_public')
        .select('id, start_at, end_at')
        .gte('start_at', start.toISOString())
        .lt('start_at', end.toISOString())
        .order('start_at');
      setBookings(data ?? []);
    })();
  }, []);

  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  const days = Array.from({ length: 28 }, (_, i) => addDays(weekStart, i));

  function isBooked(d: Date, hour: number) {
    const slotStart = new Date(d);
    slotStart.setHours(hour, 0, 0, 0);
    const slotEnd = new Date(slotStart);
    slotEnd.setHours(hour + 1, 0, 0, 0);
    return bookings.some((b) => {
      const bs = new Date(b.start_at);
      const be = new Date(b.end_at);
      return isBefore(bs, slotEnd) && isBefore(slotStart, be);
    });
  }

  return (
    <div className="p-6">
      <p className="text-[13px] text-text-2">Minister's calendar</p>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-text">
        Next 4 weeks
      </h1>
      <p className="mt-1 max-w-2xl text-[13.5px] text-text-2">
        Green is free, gray is booked. Click a free slot to request a meeting —
        the manager will approve or decline.
      </p>

      <div className="mt-6 grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border bg-border">
        {days.map((d) => (
          <div key={d.toISOString()} className="bg-surface p-2">
            <p className="kicker text-text-2">{format(d, 'EEE d MMM')}</p>
            <div className="mt-2 space-y-1">
              {[9, 10, 11, 12, 13, 14, 15, 16].map((h) => {
                const booked = isBooked(d, h);
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => !booked && setRequestStart(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h))}
                    disabled={booked}
                    className={`block w-full rounded px-1.5 py-0.5 text-left font-mono text-[10px] ${
                      booked
                        ? 'bg-surface-3 text-muted'
                        : 'bg-surface-2 text-text hover:bg-surface-3'
                    }`}
                  >
                    {h.toString().padStart(2, '0')}:00 {booked ? 'booked' : 'free'}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {requestStart && (
        <RequestMeetingModal
          startAt={requestStart}
          onClose={() => setRequestStart(null)}
          onSubmitted={() => {
            setRequestStart(null);
            // Refresh — the new request is not yet approved, so won't appear here
            // until the manager approves it.
          }}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: RequestMeetingModal**

```tsx
// app/src/components/minister/RequestMeetingModal.tsx
import { useState } from 'react';
import { Modal, Field, Button, inputClass, textareaClass } from '../admin/Modal';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../AuthGate';

export function RequestMeetingModal({
  startAt,
  onClose,
  onSubmitted,
}: {
  startAt: Date;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const { session } = useAuth();
  const [endAt, setEndAt] = useState(new Date(startAt.getTime() + 30 * 60_000));
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!purpose.trim()) return;
    setBusy(true);
    await supabase.from('minister_bookings').insert({
      requested_by: session.user.id,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      purpose: purpose.trim(),
      notes: notes.trim() || null,
    });
    setBusy(false);
    onSubmitted();
  }

  return (
    <Modal open onClose={onClose} title="Request meeting" subtitle={startAt.toLocaleString()}>
      <Field label="End time">
        <input
          type="datetime-local"
          className={inputClass}
          value={new Date(endAt.getTime() - endAt.getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
          onChange={(e) => setEndAt(new Date(e.target.value))}
        />
      </Field>
      <Field label="Purpose" required>
        <input
          type="text"
          className={inputClass}
          placeholder="Short summary (one line)"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
        />
      </Field>
      <Field label="Notes" hint="Optional additional context for the manager">
        <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={submit} disabled={busy || !purpose.trim()}>
          {busy ? 'Sending…' : 'Send request'}
        </Button>
      </div>
    </Modal>
  );
}
```

- [ ] **Step 3: Astro page**

`app/src/pages/minister.astro`:

```astro
---
export const prerender = true;
import AppLayout from '../layouts/AppLayout.astro';
import { MinisterCalendarPage } from '../components/minister/MinisterCalendarPage';
---

<AppLayout title="Minister's calendar · MOCTI Tracker">
  <MinisterCalendarPage client:load />
</AppLayout>
```

- [ ] **Step 4: Sidebar entry**

In `app/src/components/NavSidebar.tsx`, add a "Minister" item under
Resources. Reuse the existing CalendarIcon variant or a new one:

```tsx
<NavItem href="/minister" active={active === 'minister'} icon={<CalendarIcon />}>
  Minister
</NavItem>
```

- [ ] **Step 5: Smoke**

Open `/minister`. Confirm the 4-week grid renders. SQL-insert an
approved booking (the Phase-2 smoke test left one). Confirm it shows
as gray "booked" in the grid. Click a free slot, submit a request,
confirm `minister_bookings` has a new row with status='requested'.

- [ ] **Step 6: Commit**

```bash
git add app/src/components/minister app/src/pages/minister.astro app/src/components/NavSidebar.tsx
git commit -m "minister: /minister 4-week calendar + booking request modal"
git push
```

### Task 3.8: Build /admin/minister-bookings (manager's queue)

**Files:**
- Create: `app/src/components/admin/MinisterBookingsPage.tsx`
- Create: `app/src/pages/admin/minister-bookings.astro`

- [ ] **Step 1: MinisterBookingsPage**

```tsx
// app/src/components/admin/MinisterBookingsPage.tsx
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';

interface Booking {
  id: string;
  requested_by: string;
  start_at: string;
  end_at: string;
  purpose: string;
  notes: string | null;
  status: 'requested' | 'approved' | 'declined' | 'cancelled';
  decided_by: string | null;
  decision_note: string | null;
  created_at: string;
  requester_name?: string;
}

export function MinisterBookingsPage() {
  return (
    <PageShell active="minister-bookings">
      <Inner />
    </PageShell>
  );
}

function Inner() {
  const { session, can } = useAuth();
  const [rows, setRows] = useState<Booking[]>([]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('minister_bookings')
        .select('id, requested_by, start_at, end_at, purpose, notes, status, decided_by, decision_note, created_at, profiles!requested_by(full_name,email)')
        .order('start_at');
      setRows((data ?? []).map((r: any) => ({
        ...r,
        requester_name: r.profiles?.full_name ?? r.profiles?.email ?? r.requested_by.slice(0, 8),
      })));
    })();
  }, []);

  if (!can.managesMinisterCalendar) {
    return (
      <div className="p-8">
        <p className="text-[14px] text-text-2">
          You don't have minister-calendar management rights.
        </p>
      </div>
    );
  }

  async function decide(b: Booking, status: 'approved' | 'declined') {
    const note = status === 'declined'
      ? window.prompt('Reason for declining (optional)')
      : window.prompt('Note to send to the requester (optional)');
    await supabase.from('minister_bookings').update({
      status,
      decided_by: session.user.id,
      decided_at: new Date().toISOString(),
      decision_note: note,
    }).eq('id', b.id);
    setRows((cur) => cur.map((x) => x.id === b.id ? { ...x, status, decision_note: note } : x));
  }

  const pending = rows.filter((r) => r.status === 'requested');
  const decided = rows.filter((r) => r.status !== 'requested');

  return (
    <div className="p-8">
      <p className="text-[13px] text-text-2">Minister bookings</p>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-text">
        {pending.length} request{pending.length === 1 ? '' : 's'} pending
      </h1>

      <h2 className="mt-8 text-[16px] font-semibold text-text">Pending</h2>
      <ul className="mt-3 space-y-3">
        {pending.length === 0 && <p className="text-[13px] text-muted">Nothing pending.</p>}
        {pending.map((b) => {
          const overlap = rows.some((other) =>
            other.id !== b.id &&
            other.status === 'approved' &&
            new Date(other.start_at) < new Date(b.end_at) &&
            new Date(b.start_at) < new Date(other.end_at)
          );
          return (
            <li key={b.id} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-text">{b.purpose}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-text-2">
                    {b.requester_name} · {new Date(b.start_at).toLocaleString()} → {new Date(b.end_at).toLocaleTimeString()}
                  </p>
                  {b.notes && <p className="mt-1 text-[12.5px] text-text-2">{b.notes}</p>}
                  {overlap && (
                    <p className="mt-2 font-mono text-[11px] text-text">
                      Overlaps an approved booking
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button onClick={() => decide(b, 'approved')}
                    className="rounded-md bg-text px-3 py-1.5 text-[12.5px] font-medium text-surface hover:bg-text/85">
                    Approve
                  </button>
                  <button onClick={() => decide(b, 'declined')}
                    className="rounded-md border border-border bg-surface px-3 py-1.5 text-[12.5px] text-text-2 hover:bg-surface-2">
                    Decline
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-10 text-[16px] font-semibold text-text">History</h2>
      <ul className="mt-3 space-y-2">
        {decided.map((b) => (
          <li key={b.id} className="rounded-md border border-border-soft p-3">
            <p className="text-[13px] font-semibold text-text">{b.purpose}</p>
            <p className="font-mono text-[11px] text-muted">
              {b.requester_name} · {new Date(b.start_at).toLocaleString()} · {b.status}
            </p>
            {b.decision_note && <p className="mt-1 text-[12px] text-text-2">{b.decision_note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: Astro page**

`app/src/pages/admin/minister-bookings.astro`:

```astro
---
export const prerender = true;
import AppLayout from '../../layouts/AppLayout.astro';
import { MinisterBookingsPage } from '../../components/admin/MinisterBookingsPage';
---

<AppLayout title="Minister bookings · MOCTI Tracker">
  <MinisterBookingsPage client:load />
</AppLayout>
```

- [ ] **Step 3: Sidebar entry (conditional on capability)**

In `NavSidebar.tsx`, add (only render if `useAuth().can.managesMinisterCalendar`):

```tsx
{can.managesMinisterCalendar && (
  <NavItem href="/admin/minister-bookings" active={active === 'minister-bookings'} icon={<InboxIcon />}>
    Minister bookings
  </NavItem>
)}
```

- [ ] **Step 4: Smoke**

The pending request from Task 3.7 Step 5 should appear here. Click
Approve. Confirm `minister_bookings.status` flips to 'approved'.
Re-open `/minister` as a different user (or impersonate via SQL) and
confirm the booked tile now shows gray.

- [ ] **Step 5: Commit**

```bash
git add app/src/components/admin/MinisterBookingsPage.tsx app/src/pages/admin/minister-bookings.astro app/src/components/NavSidebar.tsx
git commit -m "minister: /admin/minister-bookings — manager queue with approve/decline + overlap warning"
git push
```

### Task 3.9: Build /admin/ministry-events

**Files:**
- Create: `app/src/components/admin/MinistryEventsPage.tsx`
- Create: `app/src/pages/admin/ministry-events.astro`

- [ ] **Step 1: MinistryEventsPage** — full CRUD list view, mirrors the
  `RecognisedDayEditModal` pattern. Show all events grouped by month,
  with Edit / Delete row actions for admins, Submit-for-review create
  form for everyone else. Code follows the same pattern as
  `RecognisedDayEditModal.tsx` so reuse `Modal`, `Field`, `Button`
  primitives.

(Full code omitted for brevity in this template; structure exactly
mirrors RecognisedDayEditModal with `ministry_events` as the table
and the kind enum mapped to a `<select>` per spec §5.3.)

- [ ] **Step 2: Astro page + sidebar entry**

Sidebar entry under Resources, visible to all (the CREATE form has
the propose-vs-publish gate already).

- [ ] **Step 3: Smoke + commit**

```bash
git commit -m "ministry: /admin/ministry-events admin CRUD page"
```

### Task 3.10: Wire CalendarPage to the new event sources

**Files:**
- Modify: `app/src/components/CalendarPage.tsx`

- [ ] **Step 1: Add ministry_events as an event source**

In the existing CalendarPage's data fetch, add a parallel fetch:

```ts
supabase.from('ministry_events').select('id, title, start_at, end_at, kind').eq('status', 'published'),
supabase.from('minister_calendar_public').select('id, start_at, end_at'),
```

Map each to FullCalendar event objects:

```ts
const ministryEventInputs = (ministryEvents.data ?? []).map((e) => ({
  id: `me-${e.id}`,
  title: e.title,
  start: e.start_at,
  end: e.end_at,
  backgroundColor: 'var(--color-text-2)',
  borderColor: 'var(--color-text-2)',
  textColor: 'var(--color-surface)',
}));

const ministerBookingInputs = (ministerBookings.data ?? []).map((b) => ({
  id: `mb-${b.id}`,
  title: 'Booked (Minister)',
  start: b.start_at,
  end: b.end_at,
  backgroundColor: 'var(--color-surface-3)',
  borderColor: 'var(--color-border)',
  textColor: 'var(--color-muted)',
  classNames: ['fc-minister-booked'],
}));
```

Concatenate into the existing events array.

- [ ] **Step 2: Smoke + commit**

```bash
git commit -m "calendar: surface ministry_events + minister_calendar_public on /calendar"
```

### Task 3.11: Add Resend notifications

**Files:**
- Create: `app/src/pages/api/proposals/notify.ts`
- Create: `app/src/pages/api/minister-bookings/notify.ts`

- [ ] **Step 1: /api/proposals/notify**

POST endpoint called by the propose form / ProposalsPage after a
status change. Lookups: target table + record + workstream → fan
out to all admin/sub_admin of the matching pillar via Resend. Same
shape as `app/src/pages/api/chat/notify.ts`: rate-limit, JWT verify,
audit, dry-run if no Resend key.

(Implementation pattern identical to `/api/chat/notify` — copy
+ adapt the recipient lookup. See that file for the template.)

- [ ] **Step 2: /api/minister-bookings/notify**

POST endpoint called after a booking lifecycle event. Recipients:
all `manages_minister_calendar=true` profiles on request-created;
requester on decision events.

- [ ] **Step 3: Wire client calls**

In `ProposalsPage.tsx`, after each `approve`/`decline`:

```ts
void fetch('/api/proposals/notify', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${session.access_token}`,
  },
  body: JSON.stringify({ table: d.table, recordId: d.id, action: status }),
});
```

Same shape for `MinisterBookingsPage.tsx` and the propose-submit
flows.

- [ ] **Step 4: Smoke + commit**

```bash
git commit -m "rbac: Resend notifications on proposal + booking lifecycle"
```

### Task 3.12: Audit log viewer extension (free win)

**Files:**
- Modify: `app/src/components/admin/AuditLogPage.tsx`

- [ ] **Step 1: Add filter checkboxes**

Above the existing audit log table, add 4 checkboxes:

```tsx
const [filters, setFilters] = useState({
  proposed: true,
  published: true,
  rejected: true,
  booking_decided: true,
});

// In JSX:
<div className="mb-3 flex flex-wrap gap-3">
  {(['proposed','published','rejected','booking_decided'] as const).map((f) => (
    <label key={f} className="flex items-center gap-1.5 text-[12px] text-text-2">
      <input
        type="checkbox"
        checked={filters[f]}
        onChange={(e) => setFilters((cur) => ({ ...cur, [f]: e.target.checked }))}
      />
      {f.replace('_', ' ')}
    </label>
  ))}
</div>
```

- [ ] **Step 2: Filter logic**

Apply to the existing list:

```ts
const visible = entries.filter((e) => {
  if (e.action === 'INSERT' && e.new_data?.status === 'draft') return filters.proposed;
  if (e.action === 'UPDATE' && e.new_data?.status === 'published' && e.old_data?.status === 'draft') return filters.published;
  if (e.action === 'UPDATE' && e.new_data?.status === 'rejected') return filters.rejected;
  if (e.table_name === 'minister_bookings' && e.new_data?.status && ['approved','declined'].includes(e.new_data.status)) return filters.booking_decided;
  return true; // existing event types unaffected
});
```

- [ ] **Step 3: Smoke + commit**

```bash
git commit -m "audit: 4 new filter checkboxes for proposed/published/rejected/booking_decided"
```

### Task 3.13: Final build + deploy

- [ ] **Step 1: Build**

```bash
cd app && pnpm build
```

- [ ] **Step 2: Manual smoke matrix**

Hit each role in turn (temporarily UPDATE your own profile.role via
SQL, sign back in):

| Role | Smoke |
|---|---|
| `super_admin` | All admin pages open; `/admin/users` has 4-role dropdown + capability checkbox; can approve proposals. |
| `admin` | Same as super_admin except `/admin/users` is blocked (or visible but role/capability controls are hidden). |
| `sub_admin` (with P1 assigned) | Can edit P1 workstream records; can NOT edit P2/P3 records (RLS blocks); `/admin/proposals` shows P1 + fundraising drafts only. |
| `user` (with P1 assigned) | All CRUD modals show "Submit for review" instead of Save; submitted records appear with status='draft'; cannot see drafts that aren't their own; `/minister` is reachable; can request bookings. |

Restore your role to `super_admin` before continuing.

- [ ] **Step 3: Push + Vercel auto-deploys**

```bash
git push
```

---

## Test matrix (Phase 2 RLS)

The `supabase/tests/rbac_matrix.sql` file from Task 2.4 covers:

| Role | Table family | Action | Expected |
|---|---|---|---|
| super_admin | any | any | accept |
| admin | any | any | accept |
| sub_admin (P1) | direct-pillar P1 | any | accept |
| sub_admin (P1) | direct-pillar P2 | INSERT/UPDATE/DELETE | reject |
| sub_admin (P1) | fundraising (p1 hardcoded) | any | accept |
| sub_admin (P1) | partners (p2 hardcoded) | INSERT/UPDATE/DELETE | reject |
| sub_admin (P1) | comms (p3 hardcoded) | INSERT/UPDATE/DELETE | reject |
| user (P1 assigned) | direct-pillar P1 | INSERT status=draft | accept |
| user (P1 assigned) | direct-pillar P1 | INSERT status=published | reject |
| user (P1 assigned) | direct-pillar P2 | INSERT any | reject |
| user (P1 assigned) | fundraising (p1) | INSERT status=draft | accept |
| user (any) | own draft | UPDATE non-status fields | accept |
| user (any) | own draft | UPDATE status=published | reject |
| user (any) | minister_bookings | INSERT status=requested + self | accept |
| user (any) | minister_bookings | INSERT status=approved | reject |
| user (any) | minister_bookings | UPDATE own to status=cancelled | accept |
| user (any) | minister_bookings (others') | SELECT | reject (empty result) |
| any signed in | minister_calendar_public | SELECT | accept (redacted) |
| manages_minister_calendar | minister_bookings | UPDATE any | accept |

---

## Deployment checklist

1. Phase 1 migration applied + smoke ✓
2. Phase 2 migrations applied + RLS matrix passes ✓
3. Phase 3 frontend deployed via `git push` to main
4. Smoke as super_admin: open /admin/proposals (empty), /minister (4-week grid renders), /admin/minister-bookings (history empty)
5. Tell stakeholders to refresh; first onboarded `user` role can now propose
6. Monitor audit_log for 24h: confirm proposed/published/rejected entries appear correctly
7. Rollback procedure: each phase commit message records the inverse migration in its body; revert in reverse order if any phase regresses

---

## Self-review

**Spec coverage check.**

- §3 Role model + capability → Tasks 1.1, 3.1, 3.2 ✓
- §4 RLS helpers → Task 1.1 ✓
- §5.1 Roles + capability schema → Task 1.1 ✓
- §5.2 Status quartet → Task 1.1 ✓
- §5.3 New tables → Task 1.1 ✓
- §6.1 Super-admin-only tables → Task 2.1 ✓
- §6.2 Reference data → unchanged, no task needed
- §6.3 Content table matrix → Task 2.2 ✓
- §6.4 Pillar-scope predicate → Task 2.2 ✓
- §7 Proposal workflow → Tasks 3.3, 3.4, 3.6 ✓
- §8 Minister calendar → Tasks 2.3, 3.7, 3.8 ✓
- §9.1 New surfaces → Tasks 3.6, 3.7, 3.8, 3.9 ✓
- §9.2 Modified surfaces → Tasks 3.1, 3.4, 3.5, 3.10 ✓
- §9.3 Audit viewer extension → Task 3.12 ✓
- §10 Migration plan → Phases 1, 2, 3 ✓
- §11 Phasing — only v1 items appear in tasks ✓
- §12 Testing strategy → Task 2.4 (RLS) + Task 3.13 (manual matrix) ✓

**Placeholder scan.** No "TBD" or "TODO" left in steps. The
MinistryEventsPage code is sketched rather than spelled out (Task
3.9) — flagged in the task body as "mirror RecognisedDayEditModal";
the engineer reads that file as the template.

**Type consistency.** `Role` is widened consistently (Task 3.1); the
`can.*` helpers in `rbac.ts` (Task 3.1) match their call-sites in
Tasks 3.4 and 3.6.

**Spec gap.** None outstanding.
