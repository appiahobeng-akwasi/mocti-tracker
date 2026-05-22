-- =============================================================================
-- Phase 4 — fundraising rigour
-- =============================================================================
-- Lifts the fundraising workstream from "5-stage pipeline" to a proper
-- delivery-unit-grade fundraising operation. Five additions:
--
--   pipeline_engagements (cols)  probability_pct, expected_amount_usd,
--                                expected_close_date, drive_folder_url
--   funding_commitments          tranches of money per partner / engagement
--                                with status (expected/committed/received/spent)
--   funder_interactions          running contact log (calls, emails,
--                                meetings, decisions) per engagement/partner
--   grant_cycles                 funder application windows (open/close/
--                                decision dates) per partner
--   engagement_closures          win / loss / withdrawn debriefs once a
--                                pipeline row closes — captures lessons
--                                learned and amount-won
--
-- All RLS-locked: read by authenticated, write by admin. Audit triggers
-- attached to all four new tables.
-- =============================================================================

alter table public.pipeline_engagements
  add column probability_pct integer
    check (probability_pct is null or (probability_pct >= 0 and probability_pct <= 100)),
  add column expected_amount_usd numeric,
  add column expected_close_date date,
  add column drive_folder_url text;

create table public.funding_commitments (
  id uuid primary key default gen_random_uuid(),
  partner_id text references public.partners(id) on delete cascade,
  engagement_id uuid references public.pipeline_engagements(id) on delete set null,
  label text not null,
  amount_usd numeric not null,
  status text not null default 'expected'
    check (status in ('expected','committed','received','spent','cancelled')),
  committed_date date,
  received_date date,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index funding_commitments_partner_idx    on public.funding_commitments (partner_id);
create index funding_commitments_engagement_idx on public.funding_commitments (engagement_id);
create index funding_commitments_status_idx     on public.funding_commitments (status);

create trigger set_updated_at before update on public.funding_commitments
  for each row execute function public.handle_updated_at();

create table public.funder_interactions (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid references public.pipeline_engagements(id) on delete cascade,
  partner_id text references public.partners(id) on delete cascade,
  kind text not null default 'meeting'
    check (kind in ('meeting','email','call','event','submission','decision','note')),
  direction text not null default 'two_way'
    check (direction in ('inbound','outbound','two_way')),
  occurred_at timestamptz not null default now(),
  summary text not null,
  next_action text,
  next_action_date date,
  logged_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index funder_interactions_engagement_idx on public.funder_interactions (engagement_id, occurred_at desc);
create index funder_interactions_partner_idx    on public.funder_interactions (partner_id, occurred_at desc);

create trigger set_updated_at before update on public.funder_interactions
  for each row execute function public.handle_updated_at();

create table public.grant_cycles (
  id uuid primary key default gen_random_uuid(),
  partner_id text references public.partners(id) on delete cascade,
  name text not null,
  application_open date,
  application_close date not null,
  decision_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index grant_cycles_partner_idx on public.grant_cycles (partner_id);
create index grant_cycles_close_idx   on public.grant_cycles (application_close);

create trigger set_updated_at before update on public.grant_cycles
  for each row execute function public.handle_updated_at();

create table public.engagement_closures (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid not null unique references public.pipeline_engagements(id) on delete cascade,
  outcome text not null
    check (outcome in ('won','lost','withdrawn','paused')),
  amount_won_usd numeric,
  closed_at timestamptz not null default now(),
  debrief_summary text,
  lessons_learned text,
  would_pursue_again boolean,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index engagement_closures_outcome_idx on public.engagement_closures (outcome);
create index engagement_closures_closed_idx  on public.engagement_closures (closed_at desc);

create trigger set_updated_at before update on public.engagement_closures
  for each row execute function public.handle_updated_at();

alter table public.funding_commitments   enable row level security;
alter table public.funder_interactions   enable row level security;
alter table public.grant_cycles          enable row level security;
alter table public.engagement_closures   enable row level security;

create policy "Read funding_commitments"
  on public.funding_commitments for select to authenticated using (true);
create policy "Admins manage funding_commitments"
  on public.funding_commitments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read funder_interactions"
  on public.funder_interactions for select to authenticated using (true);
create policy "Admins manage funder_interactions"
  on public.funder_interactions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read grant_cycles"
  on public.grant_cycles for select to authenticated using (true);
create policy "Admins manage grant_cycles"
  on public.grant_cycles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read engagement_closures"
  on public.engagement_closures for select to authenticated using (true);
create policy "Admins manage engagement_closures"
  on public.engagement_closures for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create trigger audit_funding_commitments
  after insert or update or delete on public.funding_commitments
  for each row execute function public.write_audit_log();

create trigger audit_funder_interactions
  after insert or update or delete on public.funder_interactions
  for each row execute function public.write_audit_log();

create trigger audit_grant_cycles
  after insert or update or delete on public.grant_cycles
  for each row execute function public.write_audit_log();

create trigger audit_engagement_closures
  after insert or update or delete on public.engagement_closures
  for each row execute function public.write_audit_log();
