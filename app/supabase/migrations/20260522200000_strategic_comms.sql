-- =============================================================================
-- Phase 6 — strategic comms
-- =============================================================================
-- Lifts comms from "ad-hoc messaging" to a proper strategic communications
-- operation. Eight additions:
--
--   comms_messages              Hierarchical narrative: pillar story →
--                               key messages → proof points. Tier-tagged
--                               with optional self-referential parent_id.
--   comms_spokespersons         Register of who can speak on what, with
--                               availability and briefing status.
--   comms_press_contacts        Journalist CRM with sentiment + last-touch.
--   comms_assets                Library of decks / talking points / Q&As /
--                               press releases / videos with version + status.
--   comms_audiences             Named stakeholder groups (Donor / Parliament
--                               / Civil society / Public / Media / Sector).
--   comms_audience_messages     Matrix mapping audiences to messages, with
--                               audience-specific framing and a primary
--                               spokesperson per cell.
--   comms_media_mentions        Manual log of earned-media coverage with
--                               outlet, sentiment, reach estimate.
--   comms_reach_kpis            Quarterly KPI snapshots (mentions, op-eds,
--                               impressions, etc).
--
-- All RLS-locked: read by authenticated, write by admin. Audit triggers on
-- all eight tables.
-- =============================================================================

create table public.comms_messages (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references public.pillars(id) on delete set null,
  parent_id uuid references public.comms_messages(id) on delete cascade,
  tier text not null default 'key_message'
    check (tier in ('pillar_narrative','key_message','proof_point')),
  title text not null,
  body text,
  status text not null default 'draft'
    check (status in ('draft','approved','retired')),
  owner_id uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comms_messages_pillar_idx on public.comms_messages (pillar_id);
create index comms_messages_parent_idx on public.comms_messages (parent_id);
create index comms_messages_tier_idx   on public.comms_messages (tier);

create trigger set_updated_at before update on public.comms_messages
  for each row execute function public.handle_updated_at();

create table public.comms_spokespersons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  title text,
  topics text[],
  pillar_ids text[],
  availability text,
  briefing_status text not null default 'not_briefed'
    check (briefing_status in ('not_briefed','briefed','needs_refresh')),
  contact_email text,
  contact_phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comms_spokespersons_briefing_idx on public.comms_spokespersons (briefing_status);

create trigger set_updated_at before update on public.comms_spokespersons
  for each row execute function public.handle_updated_at();

create table public.comms_press_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  outlet text,
  beat text,
  email text,
  phone text,
  sentiment text not null default 'neutral'
    check (sentiment in ('friendly','neutral','critical','unknown')),
  last_contacted_at date,
  next_action text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comms_press_contacts_sentiment_idx on public.comms_press_contacts (sentiment);
create index comms_press_contacts_outlet_idx    on public.comms_press_contacts (outlet);

create trigger set_updated_at before update on public.comms_press_contacts
  for each row execute function public.handle_updated_at();

create table public.comms_assets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'factsheet'
    check (kind in ('deck','talking_points','factsheet','q_and_a','press_release','video','image','op_ed','social','other')),
  pillar_id text references public.pillars(id) on delete set null,
  drive_url text,
  version text,
  status text not null default 'draft'
    check (status in ('draft','review','approved','retired')),
  last_reviewed_at date,
  owner_id uuid references public.profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comms_assets_pillar_idx on public.comms_assets (pillar_id);
create index comms_assets_kind_idx   on public.comms_assets (kind);
create index comms_assets_status_idx on public.comms_assets (status);

create trigger set_updated_at before update on public.comms_assets
  for each row execute function public.handle_updated_at();

create table public.comms_audiences (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  goals text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.comms_audiences
  for each row execute function public.handle_updated_at();

create table public.comms_audience_messages (
  id uuid primary key default gen_random_uuid(),
  audience_id uuid not null references public.comms_audiences(id) on delete cascade,
  message_id uuid not null references public.comms_messages(id) on delete cascade,
  framing text,
  primary_spokesperson_id uuid references public.comms_spokespersons(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (audience_id, message_id)
);

create index comms_audience_messages_audience_idx on public.comms_audience_messages (audience_id);
create index comms_audience_messages_message_idx  on public.comms_audience_messages (message_id);

create trigger set_updated_at before update on public.comms_audience_messages
  for each row execute function public.handle_updated_at();

create table public.comms_media_mentions (
  id uuid primary key default gen_random_uuid(),
  outlet text not null,
  headline text not null,
  url text,
  published_at date,
  sentiment text not null default 'neutral'
    check (sentiment in ('positive','neutral','negative','mixed')),
  reach_estimate integer,
  related_message_id uuid references public.comms_messages(id) on delete set null,
  summary text,
  logged_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comms_media_mentions_published_idx on public.comms_media_mentions (published_at desc);
create index comms_media_mentions_sentiment_idx on public.comms_media_mentions (sentiment);

create trigger set_updated_at before update on public.comms_media_mentions
  for each row execute function public.handle_updated_at();

create table public.comms_reach_kpis (
  id uuid primary key default gen_random_uuid(),
  quarter text not null,
  metric text not null,
  value numeric not null,
  target numeric,
  unit text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quarter, metric)
);

create index comms_reach_kpis_quarter_idx on public.comms_reach_kpis (quarter);

create trigger set_updated_at before update on public.comms_reach_kpis
  for each row execute function public.handle_updated_at();

alter table public.comms_messages           enable row level security;
alter table public.comms_spokespersons      enable row level security;
alter table public.comms_press_contacts     enable row level security;
alter table public.comms_assets             enable row level security;
alter table public.comms_audiences          enable row level security;
alter table public.comms_audience_messages  enable row level security;
alter table public.comms_media_mentions     enable row level security;
alter table public.comms_reach_kpis         enable row level security;

create policy "Read comms_messages"
  on public.comms_messages for select to authenticated using (true);
create policy "Admins manage comms_messages"
  on public.comms_messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_spokespersons"
  on public.comms_spokespersons for select to authenticated using (true);
create policy "Admins manage comms_spokespersons"
  on public.comms_spokespersons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_press_contacts"
  on public.comms_press_contacts for select to authenticated using (true);
create policy "Admins manage comms_press_contacts"
  on public.comms_press_contacts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_assets"
  on public.comms_assets for select to authenticated using (true);
create policy "Admins manage comms_assets"
  on public.comms_assets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_audiences"
  on public.comms_audiences for select to authenticated using (true);
create policy "Admins manage comms_audiences"
  on public.comms_audiences for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_audience_messages"
  on public.comms_audience_messages for select to authenticated using (true);
create policy "Admins manage comms_audience_messages"
  on public.comms_audience_messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_media_mentions"
  on public.comms_media_mentions for select to authenticated using (true);
create policy "Admins manage comms_media_mentions"
  on public.comms_media_mentions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read comms_reach_kpis"
  on public.comms_reach_kpis for select to authenticated using (true);
create policy "Admins manage comms_reach_kpis"
  on public.comms_reach_kpis for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create trigger audit_comms_messages
  after insert or update or delete on public.comms_messages
  for each row execute function public.write_audit_log();

create trigger audit_comms_spokespersons
  after insert or update or delete on public.comms_spokespersons
  for each row execute function public.write_audit_log();

create trigger audit_comms_press_contacts
  after insert or update or delete on public.comms_press_contacts
  for each row execute function public.write_audit_log();

create trigger audit_comms_assets
  after insert or update or delete on public.comms_assets
  for each row execute function public.write_audit_log();

create trigger audit_comms_audiences
  after insert or update or delete on public.comms_audiences
  for each row execute function public.write_audit_log();

create trigger audit_comms_audience_messages
  after insert or update or delete on public.comms_audience_messages
  for each row execute function public.write_audit_log();

create trigger audit_comms_media_mentions
  after insert or update or delete on public.comms_media_mentions
  for each row execute function public.write_audit_log();

create trigger audit_comms_reach_kpis
  after insert or update or delete on public.comms_reach_kpis
  for each row execute function public.write_audit_log();
