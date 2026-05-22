-- =============================================================================
-- Phase 3 delivery layer: outcomes / risks / decisions / weekly_highlights
-- =============================================================================
-- Lifts the app from "system of activities" to "system of outcomes". See the
-- README + comments inline for the per-table reasoning. RLS: read by any
-- authenticated user (the Minister's board reads from all four), write by
-- admins only. Audit triggers attached.
-- =============================================================================

create table public.outcomes (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references public.pillars(id) on delete set null,
  title text not null,
  description text,
  metric_unit text,
  target_value numeric,
  current_value numeric,
  quarter text not null,
  status text not null default 'on_track'
    check (status in ('on_track','at_risk','behind','achieved','paused')),
  owner_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index outcomes_pillar_idx  on public.outcomes (pillar_id);
create index outcomes_quarter_idx on public.outcomes (quarter);
create index outcomes_status_idx  on public.outcomes (status);

create trigger set_updated_at before update on public.outcomes
  for each row execute function public.handle_updated_at();

create table public.risks (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references public.pillars(id) on delete set null,
  title text not null,
  description text,
  category text not null default 'operational'
    check (category in ('political','financial','operational','reputational','technical','partnership')),
  severity text not null default 'medium'
    check (severity in ('low','medium','high','critical')),
  likelihood text not null default 'possible'
    check (likelihood in ('rare','possible','likely','almost_certain')),
  status text not null default 'open'
    check (status in ('open','mitigating','closed')),
  mitigation text,
  owner_id uuid references public.profiles(id) on delete set null,
  target_close_date date,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index risks_status_idx   on public.risks (status);
create index risks_severity_idx on public.risks (severity);
create index risks_pillar_idx   on public.risks (pillar_id);

create trigger set_updated_at before update on public.risks
  for each row execute function public.handle_updated_at();

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references public.pillars(id) on delete set null,
  title text not null,
  rationale text,
  status text not null default 'pending'
    check (status in ('pending','made','deferred','withdrawn')),
  decided_by text,
  decision_date date,
  urgency text not null default 'normal'
    check (urgency in ('low','normal','high','urgent')),
  linked_partner_id text references public.partners(id) on delete set null,
  linked_activity_id uuid references public.workstreams(id) on delete set null,
  tags text[],
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index decisions_status_idx  on public.decisions (status);
create index decisions_urgency_idx on public.decisions (urgency);
create index decisions_pillar_idx  on public.decisions (pillar_id);

create trigger set_updated_at before update on public.decisions
  for each row execute function public.handle_updated_at();

create table public.weekly_highlights (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references public.pillars(id) on delete set null,
  title text not null,
  body text,
  kind text not null default 'win'
    check (kind in ('win','milestone','external_event')),
  featured_from date not null default current_date,
  featured_until date not null default (current_date + interval '7 days')::date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index weekly_highlights_window_idx on public.weekly_highlights (featured_from, featured_until);

create trigger set_updated_at before update on public.weekly_highlights
  for each row execute function public.handle_updated_at();

alter table public.outcomes           enable row level security;
alter table public.risks              enable row level security;
alter table public.decisions          enable row level security;
alter table public.weekly_highlights  enable row level security;

create policy "Read outcomes"      on public.outcomes          for select to authenticated using (true);
create policy "Admins manage outcomes" on public.outcomes      for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Read risks"         on public.risks             for select to authenticated using (true);
create policy "Admins manage risks"    on public.risks         for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Read decisions"     on public.decisions         for select to authenticated using (true);
create policy "Admins manage decisions" on public.decisions    for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Read weekly_highlights" on public.weekly_highlights for select to authenticated using (true);
create policy "Admins manage weekly_highlights" on public.weekly_highlights for all to authenticated using (public.is_admin()) with check (public.is_admin());

create trigger audit_outcomes
  after insert or update or delete on public.outcomes
  for each row execute function public.write_audit_log();

create trigger audit_risks
  after insert or update or delete on public.risks
  for each row execute function public.write_audit_log();

create trigger audit_decisions
  after insert or update or delete on public.decisions
  for each row execute function public.write_audit_log();

create trigger audit_weekly_highlights
  after insert or update or delete on public.weekly_highlights
  for each row execute function public.write_audit_log();
