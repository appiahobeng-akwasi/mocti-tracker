-- =============================================================================
-- Calendar subscription token
-- =============================================================================
-- Adds a per-user UUID used as the only auth signal on the iCal feed endpoint
-- (GET /api/calendar.ics?token=…). The default generates a fresh UUID for
-- every existing and future profile so the subscription URL is available the
-- moment the profile exists — no "click to generate" step.
-- =============================================================================

alter table public.profiles
  add column calendar_token uuid not null default gen_random_uuid();

create unique index profiles_calendar_token_idx
  on public.profiles (calendar_token);
