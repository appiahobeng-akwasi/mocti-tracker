-- =============================================================================
-- Google Drive folder linkout (Tier 1)
-- =============================================================================
-- Free-text URL column on each of the four record types Akwasi wanted to link
-- documents from. The UI renders an "Open documents" button next to each
-- record when the column is non-null. We deliberately do not validate or
-- normalise the URL so it can hold any shareable Drive surface (folder,
-- shared drive, individual file, even non-Drive links).
-- =============================================================================

alter table public.partners        add column drive_folder_url text;
alter table public.recognised_days add column drive_folder_url text;
alter table public.pillars         add column drive_folder_url text;
alter table public.workstreams     add column drive_folder_url text;
