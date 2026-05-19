-- =============================================================================
-- Add track_or_theme to workstreams.
-- =============================================================================
-- Mirrors the existing pipeline_engagements.track_or_theme pattern: a
-- nullable text column populated from the seeded tracks (AI, DPG, DPI) or
-- themes (EdTech, Digital Skills, etc.). Used by the workplan views on
-- /tracker to group and badge each workstream by which sub-track or theme
-- it belongs to.
-- =============================================================================

alter table public.workstreams
  add column track_or_theme text;
