-- Snapshot: agent_runs_provenance migration, applied 2026-05-27 via Supabase MCP.
-- Provenance log for the grounded Drafter framework. See
-- docs/superpowers/specs/2026-05-27-grounded-drafter-design.md.
create table public.agent_runs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  record_id   uuid,
  actor_id    uuid references public.profiles(id) on delete set null,
  used_gemini boolean not null,
  source      text not null check (source in ('gemini','fallback')),
  created_at  timestamptz not null default now()
);

alter table public.agent_runs enable row level security;

create policy agent_runs_admin_read on public.agent_runs
  for select to authenticated
  using (public.is_admin());

create index agent_runs_record_idx on public.agent_runs (record_id);
create index agent_runs_created_idx on public.agent_runs (created_at desc);
