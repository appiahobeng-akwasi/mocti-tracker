-- =============================================================================
-- Partner extras: contact, engagement intensity, risk flag, logo URL.
-- =============================================================================
-- Four more optional columns that round out the partner profile:
--   - contact_person       free text (name, title, email)
--   - engagement_intensity high / medium / low (or null)
--   - risk_flag            free text; non-empty means "watch this one"
--   - logo_url             URL to the partner's logo (shown on dashboard
--                          cards in place of the typography stub)
-- =============================================================================

alter table public.partners
  add column contact_person text,
  add column engagement_intensity text,
  add column risk_flag text,
  add column logo_url text;

alter table public.partners add constraint partners_engagement_intensity_check
  check (
    engagement_intensity is null
    or engagement_intensity in ('high', 'medium', 'low')
  );
