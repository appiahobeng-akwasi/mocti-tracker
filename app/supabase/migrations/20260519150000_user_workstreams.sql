-- =============================================================================
-- Whitelist sign-in + per-user workstream assignments
-- =============================================================================
-- Adds two tables:
--   - allowed_emails: whitelist of who may sign in. Each row optionally carries
--     a role and a set of default workstreams (pillar ids) that will be
--     auto-assigned the first time the user signs in.
--   - profile_workstreams: junction between profiles and pillars (workstreams).
--     Drives targeted alerts: the weekly digest filters "Activities needing
--     attention" by the user's assigned workstreams.
--
-- Also rewires public.handle_new_user() so that:
--   - Emails not on the whitelist do NOT get a profile row. The AuthGate
--     refuses to render when there's no profile, so unlisted users hit a
--     friendly "no access" page and can sign out.
--   - Listed emails get a profile with the requested role plus pre-seeded
--     workstream assignments.
--
-- DB note: "pillars" remains the table name. The UI calls these "workstreams";
-- see 20260519140000 onwards for the rename history.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- allowed_emails
-- -----------------------------------------------------------------------------
create table public.allowed_emails (
  email text primary key,
  full_name text,
  role text not null default 'viewer'
    check (role in ('admin', 'viewer')),
  default_workstreams text[] not null default '{}',
  note text,
  created_at timestamptz not null default now()
);

-- Normalise to lowercase on the way in so lookups are case-insensitive.
create or replace function public.lowercase_allowed_email()
returns trigger
language plpgsql
as $$
begin
  new.email = lower(new.email);
  return new;
end;
$$;

create trigger normalise_allowed_email
  before insert or update on public.allowed_emails
  for each row execute function public.lowercase_allowed_email();

-- -----------------------------------------------------------------------------
-- profile_workstreams (junction)
-- -----------------------------------------------------------------------------
create table public.profile_workstreams (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  pillar_id text not null references public.pillars(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, pillar_id)
);

create index profile_workstreams_profile_idx on public.profile_workstreams (profile_id);
create index profile_workstreams_pillar_idx on public.profile_workstreams (pillar_id);

-- -----------------------------------------------------------------------------
-- Rewire handle_new_user() to enforce whitelist + seed assignments
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed public.allowed_emails%rowtype;
  pid text;
begin
  -- Look up the email on the whitelist. If not found, do nothing: the user
  -- will land without a profile, and AuthGate will reject them.
  select * into allowed
  from public.allowed_emails
  where email = lower(new.email);

  if not found then
    return new;
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (new.id, lower(new.email), coalesce(allowed.full_name, null), allowed.role)
  on conflict (id) do nothing;

  -- Seed workstream assignments from the whitelist defaults.
  if array_length(allowed.default_workstreams, 1) is not null then
    foreach pid in array allowed.default_workstreams
    loop
      insert into public.profile_workstreams (profile_id, pillar_id)
      values (new.id, pid)
      on conflict do nothing;
    end loop;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.allowed_emails       enable row level security;
alter table public.profile_workstreams  enable row level security;

-- allowed_emails: admin-only read + write.
create policy "Admins manage allowed_emails"
  on public.allowed_emails for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profile_workstreams: a user can read + manage their own assignments;
-- admins can do anything.
create policy "Users read own workstreams"
  on public.profile_workstreams for select to authenticated
  using (profile_id = auth.uid() or public.is_admin());

create policy "Users manage own workstreams"
  on public.profile_workstreams for insert to authenticated
  with check (profile_id = auth.uid() or public.is_admin());

create policy "Users delete own workstreams"
  on public.profile_workstreams for delete to authenticated
  using (profile_id = auth.uid() or public.is_admin());

-- -----------------------------------------------------------------------------
-- Backfill: make sure the seed admin appiahk4@gmail.com is on the whitelist so
-- that re-running the trigger logic on any future sign-in does not lock them
-- out. The existing profile row is untouched.
-- -----------------------------------------------------------------------------
insert into public.allowed_emails (email, full_name, role, default_workstreams)
values (
  'appiahk4@gmail.com',
  'Akwasi Appiah Obeng',
  'admin',
  array['p1', 'p2', 'p3', 'p4']
)
on conflict (email) do nothing;
