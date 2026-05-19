-- =============================================================================
-- Partner profile fields for the minister-facing dashboard.
-- =============================================================================
-- Adds optional columns so admins can record, per partner:
--   - description       free-text summary of what they are doing
--   - funding_size_usd  numeric (optional)
--   - funding_size_label optional free-text where the number is confidential
--                       or doesn't fit a clean dollar figure
--   - project_start_date / project_end_date  bounds for the engagement
--   - location          free-text place (city, region)
--   - country           free-text country (helps minister filter by geography)
--   - website           URL
--   - organization_type one of NGO, Government, Private, Multilateral,
--                       Academic, Foundation, Other (or null)
--
-- All nullable so the 65 ingested partners keep their state until an admin
-- fills them in.
-- =============================================================================

alter table public.partners
  add column description text,
  add column funding_size_usd numeric,
  add column funding_size_label text,
  add column project_start_date date,
  add column project_end_date date,
  add column location text,
  add column country text,
  add column website text,
  add column organization_type text;

alter table public.partners add constraint partners_organization_type_check
  check (
    organization_type is null
    or organization_type in (
      'NGO',
      'Government',
      'Private',
      'Multilateral',
      'Academic',
      'Foundation',
      'Other'
    )
  );
