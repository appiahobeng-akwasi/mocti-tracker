-- =============================================================================
-- Tighten function security per the Supabase database linter.
-- =============================================================================
-- Three fixes:
-- 1. handle_updated_at: set a fixed search_path so it cannot be hijacked by a
--    role with control over the session search_path.
-- 2. handle_new_user: revoke EXECUTE from anon, authenticated, and public so
--    it is not callable via /rest/v1/rpc/handle_new_user. Triggers fire
--    through the trigger machinery and do not need an EXECUTE grant.
-- 3. is_admin: switch from SECURITY DEFINER to SECURITY INVOKER. The
--    profiles "self read" RLS policy already permits a user to read their
--    own row, which is all this function needs. The uid argument is
--    preserved for signature stability with the original migration but it is
--    ignored: we always check auth.uid() so callers cannot probe other
--    users' admin status via /rest/v1/rpc/is_admin.
-- =============================================================================

create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public;
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.handle_new_user() from authenticated;

create or replace function public.is_admin(uid uuid default auth.uid())
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    (select role = 'admin' from public.profiles where id = auth.uid()),
    false
  );
$$;
