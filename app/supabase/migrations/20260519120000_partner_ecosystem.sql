-- =============================================================================
-- Partner ecosystem expansion (from MoCTI Partner Map.xlsx, 65 partners).
-- =============================================================================
-- Two changes:
--   1. Add Youth and Jobs (t4) and Infrastructure (t5) as new tracks. These
--      are the missing fundraising working categories from the partner map.
--   2. Relax partners.status check to include 'Needs validation' and
--      'Potential' so partners outside the active pipeline can sit on the
--      directory with a clear marker.
-- =============================================================================

insert into public.tracks (id, name) values
  ('t4', 'Youth and Jobs'),
  ('t5', 'Infrastructure')
on conflict (id) do nothing;

alter table public.partners drop constraint if exists partners_status_check;
alter table public.partners add constraint partners_status_check
  check (status in (
    'Active',
    'Exploratory',
    'TA Live',
    'TA Scoping',
    'Paused',
    'Needs validation',
    'Potential'
  ));
