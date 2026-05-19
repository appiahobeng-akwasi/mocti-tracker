-- =============================================================================
-- Assignee field on recognised_days + per-user email preferences
-- =============================================================================
-- Two changes bundled because they wire into the same advocacy / digest flow:
--
-- 1. recognised_days.assignee_id
--    Lets an editor formally assign an advocacy day to a colleague who has a
--    profile. When the assignment changes, the app calls /api/notify-assignee
--    which drafts a brief with Gemini and sends it via Resend.
--    Distinct from the existing free-text `owner` column, which can also hold
--    "Comms team" or other non-user labels.
--
-- 2. user_email_prefs
--    Per-user controls for the weekly digest. Granular:
--      - enabled                 master switch
--      - include_recognised_days flag the recognised-days section in/out
--      - include_principal_moments
--      - include_activities      activities-needing-attention block
--      - tone                    'formal' | 'casual' | 'brief'  (drives the
--                                Gemini-generated per-recipient intro)
--
--    The row is created on demand by the app the first time a user visits
--    /account; absence of a row means "default: everything on, formal tone".
-- =============================================================================

-- -----------------------------------------------------------------------------
-- recognised_days.assignee_id
-- -----------------------------------------------------------------------------
alter table public.recognised_days
  add column assignee_id uuid references public.profiles(id) on delete set null;

create index recognised_days_assignee_idx
  on public.recognised_days (assignee_id);

-- -----------------------------------------------------------------------------
-- user_email_prefs
-- -----------------------------------------------------------------------------
create table public.user_email_prefs (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default true,
  include_recognised_days boolean not null default true,
  include_principal_moments boolean not null default true,
  include_activities boolean not null default true,
  tone text not null default 'formal'
    check (tone in ('formal', 'casual', 'brief')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.user_email_prefs
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.user_email_prefs enable row level security;

-- A user can read + edit their own row. Admins can read + edit anyone's.
create policy "Users read own email prefs"
  on public.user_email_prefs for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());

create policy "Users insert own email prefs"
  on public.user_email_prefs for insert to authenticated
  with check (profile_id = auth.uid() or public.is_admin());

create policy "Users update own email prefs"
  on public.user_email_prefs for update to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());

create policy "Users delete own email prefs"
  on public.user_email_prefs for delete to authenticated
  using (profile_id = auth.uid() or public.is_admin());
