-- =============================================================================
-- MOCTI Digital Delivery Tracker - initial schema
-- =============================================================================
-- Implements the data model from the brief, section 4.
-- 11 tables: pillars, tracks, themes, partners, network_links, workstreams,
-- pipeline_engagements, recognised_days, principal_moments, profiles, alert_log.
-- Plus RLS, helper functions, triggers, and indexes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Reference tables (small, mostly static)
-- -----------------------------------------------------------------------------

create table public.pillars (
  id text primary key,
  num text not null,
  name text not null,
  description text
);

create table public.tracks (
  id text primary key,
  name text not null,
  description text
);

create table public.themes (
  id text primary key,
  name text not null,
  description text
);

-- -----------------------------------------------------------------------------
-- Partners
-- -----------------------------------------------------------------------------

create table public.partners (
  id text primary key,
  name text not null,
  is_ta boolean not null default false,
  status text not null
    check (status in ('Active', 'Exploratory', 'TA Live', 'TA Scoping', 'Paused')),
  stage text
    check (stage is null or stage in ('Mapped', 'Engaged', 'Pitched', 'Committed', 'Active')),
  lead text,
  focus_areas text[],
  note text,
  size_weight int not null default 24,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Network graph links. source/target_type identify which reference table to
-- resolve the id against. Kept loose by design: partners ↔ tracks ↔ themes ↔
-- pillars all use text PKs and we want to join freely without a polymorphic FK.
-- -----------------------------------------------------------------------------

create table public.network_links (
  id uuid primary key default gen_random_uuid(),
  source_id text not null,
  source_type text not null
    check (source_type in ('partner', 'pillar', 'track', 'theme')),
  target_id text not null,
  target_type text not null
    check (target_type in ('partner', 'pillar', 'track', 'theme')),
  created_at timestamptz not null default now(),
  unique (source_id, source_type, target_id, target_type)
);

create index network_links_source_idx on public.network_links (source_type, source_id);
create index network_links_target_idx on public.network_links (target_type, target_id);

-- -----------------------------------------------------------------------------
-- Workstreams (the kanban cards)
-- -----------------------------------------------------------------------------

create table public.workstreams (
  id uuid primary key default gen_random_uuid(),
  pillar_id text not null references public.pillars(id) on delete restrict,
  title text not null,
  status text not null
    check (status in ('on_track', 'at_risk', 'blocked', 'done')),
  owner text,
  due_date date,
  due_label text,
  note text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workstreams_pillar_status_idx
  on public.workstreams (pillar_id, status, sort_order);

-- -----------------------------------------------------------------------------
-- Fundraising pipeline
-- -----------------------------------------------------------------------------

create table public.pipeline_engagements (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners(id) on delete cascade,
  track_or_theme text not null,
  stage text not null
    check (stage in ('Mapped', 'Engaged', 'Pitched', 'Committed', 'Active')),
  status text not null
    check (status in ('Active', 'Exploratory', 'TA Live', 'TA Scoping')),
  lead text,
  next_action text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index pipeline_engagements_partner_idx
  on public.pipeline_engagements (partner_id);

create index pipeline_engagements_updated_idx
  on public.pipeline_engagements (updated_at desc);

-- -----------------------------------------------------------------------------
-- Recognised days for the advocacy calendar
-- -----------------------------------------------------------------------------

create table public.recognised_days (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  name text not null,
  why_it_matters text,
  messaging_angle text,
  product_formats text[],
  lead_time_tier text not null default 'medium'
    check (lead_time_tier in ('big', 'medium', 'small')),
  priority text not null default 'medium'
    check (priority in ('high', 'medium', 'low')),
  production_status text not null default 'not_started'
    check (production_status in ('not_started', 'in_production', 'ready', 'published', 'skipped')),
  owner text,
  source text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index recognised_days_date_idx on public.recognised_days (date);

-- -----------------------------------------------------------------------------
-- Principal moments (overlay layer on the calendar)
-- -----------------------------------------------------------------------------

create table public.principal_moments (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  end_date date,
  principal text not null
    check (principal in ('Minister', 'VP', 'Chief Minister', 'Other')),
  event_name text not null,
  location text,
  talking_points_status text not null default 'not_started'
    check (talking_points_status in ('not_started', 'in_progress', 'ready', 'delivered')),
  related_day_ids uuid[],
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index principal_moments_date_idx on public.principal_moments (date);

-- -----------------------------------------------------------------------------
-- User profiles (extends Supabase Auth)
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'viewer'
    check (role in ('admin', 'viewer')),
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Email alert log
-- -----------------------------------------------------------------------------

create table public.alert_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  alert_type text not null
    check (alert_type in ('weekly_digest', 'lead_time_warning')),
  payload jsonb,
  sent_at timestamptz not null default now()
);

create index alert_log_user_idx on public.alert_log (user_id, sent_at desc);

-- =============================================================================
-- Helper functions
-- =============================================================================

-- is_admin(uid) returns true if the given user has role = 'admin'. Defaults to
-- the calling user. SECURITY DEFINER so it can read profiles regardless of RLS,
-- which avoids any chance of recursion between the policies and the function.
create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = uid and role = 'admin'
  );
$$;

grant execute on function public.is_admin(uuid) to authenticated;

-- updated_at trigger
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_updated_at before update on public.partners
  for each row execute function public.handle_updated_at();
create trigger set_updated_at before update on public.workstreams
  for each row execute function public.handle_updated_at();
create trigger set_updated_at before update on public.pipeline_engagements
  for each row execute function public.handle_updated_at();
create trigger set_updated_at before update on public.recognised_days
  for each row execute function public.handle_updated_at();
create trigger set_updated_at before update on public.principal_moments
  for each row execute function public.handle_updated_at();

-- New-user trigger: every auth.users insert lands a profile row at role 'viewer'.
-- An admin can later promote them via /admin (Step 3 onwards).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'viewer')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- Row-Level Security
-- =============================================================================
-- Pattern (brief, section 4):
-- - All tables: read by any authenticated user.
-- - All tables except profiles + alert_log: write by admins only.
-- - profiles: self-read + admin-read, admin-write only.
-- - alert_log: admin-read only. Inserts come from edge functions via service
--   role, which bypasses RLS entirely; no client-side write policies needed.
-- =============================================================================

alter table public.pillars               enable row level security;
alter table public.tracks                enable row level security;
alter table public.themes                enable row level security;
alter table public.partners              enable row level security;
alter table public.network_links         enable row level security;
alter table public.workstreams           enable row level security;
alter table public.pipeline_engagements  enable row level security;
alter table public.recognised_days       enable row level security;
alter table public.principal_moments     enable row level security;
alter table public.profiles              enable row level security;
alter table public.alert_log             enable row level security;

-- Generic read+admin-write policies on the "data" tables.
create policy "Authenticated can read pillars"
  on public.pillars for select to authenticated using (true);
create policy "Admins can write pillars"
  on public.pillars for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read tracks"
  on public.tracks for select to authenticated using (true);
create policy "Admins can write tracks"
  on public.tracks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read themes"
  on public.themes for select to authenticated using (true);
create policy "Admins can write themes"
  on public.themes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read partners"
  on public.partners for select to authenticated using (true);
create policy "Admins can write partners"
  on public.partners for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read network_links"
  on public.network_links for select to authenticated using (true);
create policy "Admins can write network_links"
  on public.network_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read workstreams"
  on public.workstreams for select to authenticated using (true);
create policy "Admins can write workstreams"
  on public.workstreams for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read pipeline_engagements"
  on public.pipeline_engagements for select to authenticated using (true);
create policy "Admins can write pipeline_engagements"
  on public.pipeline_engagements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read recognised_days"
  on public.recognised_days for select to authenticated using (true);
create policy "Admins can write recognised_days"
  on public.recognised_days for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Authenticated can read principal_moments"
  on public.principal_moments for select to authenticated using (true);
create policy "Admins can write principal_moments"
  on public.principal_moments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles: self-read + admin-read; admin-write only.
create policy "Users read own profile or admin reads all"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy "Admins manage profiles"
  on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- alert_log: admin-read only. No client-side write policies; edge functions
-- run as service role and bypass RLS.
create policy "Admins can read alert_log"
  on public.alert_log for select to authenticated
  using (public.is_admin());
