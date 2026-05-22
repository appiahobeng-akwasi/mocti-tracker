-- =============================================================================
-- Phase 5 — partner depth
-- =============================================================================
-- Lifts partner coordination from "directory of organisations" to a proper
-- relationship management layer. Five additions:
--
--   partners.districts (col)      Sierra Leone districts the partner works
--                                 in. Drives the coverage map.
--   partner_mous                  MoU lifecycle per partner — draft,
--                                 negotiating, signed, active, expired,
--                                 terminated — with signed / renewal dates
--                                 and a link to the document.
--   partner_stakeholders          Named contacts on the partner side with
--                                 role (champion, decision-maker, etc.) so
--                                 the team knows who actually moves things.
--   partner_meetings              Running engagement log — meetings, calls,
--                                 emails, workshops, site visits — with
--                                 outcomes and action items.
--   partner_deliverables          Bidirectional commitment tracker. Each
--                                 row is something owed by us or by them
--                                 with a due date, status, and completion.
--
-- All RLS-locked: read by authenticated, write by admin. Audit triggers
-- attached to all four new tables.
-- =============================================================================

alter table public.partners
  add column districts text[];

create table public.partner_mous (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners(id) on delete cascade,
  title text not null,
  status text not null default 'draft'
    check (status in ('draft','negotiating','signed','active','expired','terminated')),
  signed_date date,
  start_date date,
  end_date date,
  renewal_date date,
  amount_usd numeric,
  document_url text,
  key_clauses text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index partner_mous_partner_idx on public.partner_mous (partner_id);
create index partner_mous_status_idx  on public.partner_mous (status);
create index partner_mous_renewal_idx on public.partner_mous (renewal_date);

create trigger set_updated_at before update on public.partner_mous
  for each row execute function public.handle_updated_at();

create table public.partner_stakeholders (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners(id) on delete cascade,
  role text not null default 'operational'
    check (role in ('champion','decision_maker','operational','board_liaison','technical_lead','other')),
  name text not null,
  title text,
  email text,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index partner_stakeholders_partner_idx on public.partner_stakeholders (partner_id);
create index partner_stakeholders_role_idx    on public.partner_stakeholders (role);

create trigger set_updated_at before update on public.partner_stakeholders
  for each row execute function public.handle_updated_at();

create table public.partner_meetings (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  kind text not null default 'meeting'
    check (kind in ('meeting','call','email','workshop','site_visit','event','note')),
  attendees text,
  summary text not null,
  outcomes text,
  action_items text,
  logged_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index partner_meetings_partner_idx on public.partner_meetings (partner_id, occurred_at desc);
create index partner_meetings_kind_idx    on public.partner_meetings (kind);

create trigger set_updated_at before update on public.partner_meetings
  for each row execute function public.handle_updated_at();

create table public.partner_deliverables (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null references public.partners(id) on delete cascade,
  title text not null,
  description text,
  owed_by text not null default 'partner'
    check (owed_by in ('us','partner')),
  due_date date,
  status text not null default 'pending'
    check (status in ('pending','in_progress','completed','overdue','cancelled')),
  completed_at timestamptz,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index partner_deliverables_partner_idx on public.partner_deliverables (partner_id);
create index partner_deliverables_status_idx  on public.partner_deliverables (status);
create index partner_deliverables_due_idx     on public.partner_deliverables (due_date);

create trigger set_updated_at before update on public.partner_deliverables
  for each row execute function public.handle_updated_at();

alter table public.partner_mous          enable row level security;
alter table public.partner_stakeholders  enable row level security;
alter table public.partner_meetings      enable row level security;
alter table public.partner_deliverables  enable row level security;

create policy "Read partner_mous"
  on public.partner_mous for select to authenticated using (true);
create policy "Admins manage partner_mous"
  on public.partner_mous for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read partner_stakeholders"
  on public.partner_stakeholders for select to authenticated using (true);
create policy "Admins manage partner_stakeholders"
  on public.partner_stakeholders for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read partner_meetings"
  on public.partner_meetings for select to authenticated using (true);
create policy "Admins manage partner_meetings"
  on public.partner_meetings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read partner_deliverables"
  on public.partner_deliverables for select to authenticated using (true);
create policy "Admins manage partner_deliverables"
  on public.partner_deliverables for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create trigger audit_partner_mous
  after insert or update or delete on public.partner_mous
  for each row execute function public.write_audit_log();

create trigger audit_partner_stakeholders
  after insert or update or delete on public.partner_stakeholders
  for each row execute function public.write_audit_log();

create trigger audit_partner_meetings
  after insert or update or delete on public.partner_meetings
  for each row execute function public.write_audit_log();

create trigger audit_partner_deliverables
  after insert or update or delete on public.partner_deliverables
  for each row execute function public.write_audit_log();
