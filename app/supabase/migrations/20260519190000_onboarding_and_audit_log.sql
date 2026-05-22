-- =============================================================================
-- Onboarding marker + audit log
-- =============================================================================
-- profiles.onboarded_at  : set the first time the user clicks "Get started"
--                          on /welcome. AuthGate redirects to /welcome when
--                          null. Existing profiles get null → they go through
--                          onboarding next time they sign in (acceptable for
--                          a closed group).
--
-- audit_log              : append-only record of every UPDATE / DELETE on the
--                          sensitive tables, written by row-level triggers.
--                          Captures actor identity (auth.uid() and email),
--                          the old and new row payload, and a timestamp.
--                          Admin-read-only. INSERTs come from triggers running
--                          as SECURITY DEFINER, so they bypass RLS as needed.
-- =============================================================================

alter table public.profiles
  add column onboarded_at timestamptz;

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null,
  row_id text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id uuid,
  actor_email text,
  old_row jsonb,
  new_row jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_table_idx   on public.audit_log (table_name, created_at desc);
create index audit_log_actor_idx   on public.audit_log (actor_id, created_at desc);

alter table public.audit_log enable row level security;

create policy "Admins can read audit_log"
  on public.audit_log for select to authenticated
  using (public.is_admin());

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_uid uuid := auth.uid();
  actor_email_val text;
  row_id_val text;
  old_payload jsonb;
  new_payload jsonb;
begin
  if actor_uid is not null then
    select email into actor_email_val from public.profiles where id = actor_uid;
  end if;

  if TG_TABLE_NAME = 'profile_workstreams' then
    row_id_val := coalesce((new.profile_id)::text, (old.profile_id)::text)
      || ':' ||
      coalesce((new.pillar_id)::text, (old.pillar_id)::text);
  elsif TG_TABLE_NAME = 'user_email_prefs' then
    row_id_val := coalesce((new.profile_id)::text, (old.profile_id)::text);
  elsif TG_TABLE_NAME = 'allowed_emails' then
    row_id_val := coalesce((new.email)::text, (old.email)::text);
  else
    row_id_val := coalesce((new.id)::text, (old.id)::text);
  end if;

  if TG_OP = 'DELETE' then
    old_payload := to_jsonb(old);
    new_payload := null;
  elsif TG_OP = 'INSERT' then
    old_payload := null;
    new_payload := to_jsonb(new);
  else
    old_payload := to_jsonb(old);
    new_payload := to_jsonb(new);
  end if;

  insert into public.audit_log
    (table_name, row_id, operation, actor_id, actor_email, old_row, new_row)
  values
    (TG_TABLE_NAME, row_id_val, TG_OP, actor_uid, actor_email_val, old_payload, new_payload);

  return coalesce(new, old);
end;
$$;

create trigger audit_partners
  after insert or update or delete on public.partners
  for each row execute function public.write_audit_log();

create trigger audit_recognised_days
  after insert or update or delete on public.recognised_days
  for each row execute function public.write_audit_log();

create trigger audit_principal_moments
  after insert or update or delete on public.principal_moments
  for each row execute function public.write_audit_log();

create trigger audit_workstreams
  after insert or update or delete on public.workstreams
  for each row execute function public.write_audit_log();

create trigger audit_network_links
  after insert or update or delete on public.network_links
  for each row execute function public.write_audit_log();

create trigger audit_allowed_emails
  after insert or update or delete on public.allowed_emails
  for each row execute function public.write_audit_log();

create trigger audit_profiles
  after update or delete on public.profiles
  for each row execute function public.write_audit_log();

create trigger audit_profile_workstreams
  after insert or delete on public.profile_workstreams
  for each row execute function public.write_audit_log();

create trigger audit_pillars
  after update on public.pillars
  for each row execute function public.write_audit_log();

create trigger audit_themes
  after insert or update or delete on public.themes
  for each row execute function public.write_audit_log();
