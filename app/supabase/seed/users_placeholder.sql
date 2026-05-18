-- =============================================================================
-- MOCTI Digital Delivery Tracker - seed users (PLACEHOLDER)
-- =============================================================================
-- Per the brief, section 6:
--   - Akwasi Appiah Obeng       -> admin
--   - Hafsatu Cole              -> admin   (surname to be confirmed)
--   - Hon. Salima Bah           -> viewer
--   - Mariama [surname TBC]     -> viewer
--
-- This file is intentionally a placeholder. The brief asks for the four email
-- addresses to be filled in here once they are confirmed. Do NOT commit real
-- email addresses without Akwasi's go-ahead.
--
-- Mechanism: profiles.id references auth.users(id). The new-user trigger in
-- the init migration auto-creates a row in profiles at role 'viewer' whenever
-- a row appears in auth.users. So the workflow is:
--   1. Add the user via Supabase Auth (magic link sign-in, or admin invite).
--   2. The trigger creates the corresponding profiles row at role 'viewer'.
--   3. An admin uses the snippet below to elevate the admin users.
--
-- Once email addresses are confirmed, replace the placeholders with real
-- values and run this against the database via execute_sql or psql.
-- =============================================================================

-- TODO: fill in the four email addresses, then run as an admin.

-- Promote admins.
update public.profiles
   set role = 'admin', full_name = 'Akwasi Appiah Obeng'
 where email = 'PLACEHOLDER_AKWASI_EMAIL';

update public.profiles
   set role = 'admin', full_name = 'Hafsatu Cole'  -- DECISION: surname per brief 6, awaiting confirmation
 where email = 'PLACEHOLDER_HAFSATU_EMAIL';

-- Set viewer profile names (role already defaults to viewer).
update public.profiles
   set full_name = 'Hon. Salima Bah'
 where email = 'PLACEHOLDER_SALIMA_EMAIL';

update public.profiles
   set full_name = 'Mariama'  -- DECISION: surname TBC per brief 11
 where email = 'PLACEHOLDER_MARIAMA_EMAIL';

-- Sanity check: select all profiles and their roles.
-- select id, email, full_name, role from public.profiles order by role, email;
