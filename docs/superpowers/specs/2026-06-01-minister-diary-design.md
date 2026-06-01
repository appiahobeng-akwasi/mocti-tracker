# Minister's Diary Redesign — Design

**Status:** Draft for user review
**Date:** 2026-06-01
**Project:** MOCTI Digital Delivery Tracker (Astro 6 SSR · React 19 · Supabase · Vercel)
**Supabase project ref:** `oijfuzxtewsszbuehojo`

## Goal

Replace the flat booking tile-grid at `/minister` with a **unified, role-adaptive calendar diary**: everyone sees an at-a-glance overview of the Minister's schedule (Day / Week / Month); the calendar office acts on it from a side rail (approve · decline · reschedule · change · cancel · merge · block) with AI-assisted, propose-then-approve suggestions; and every action closes the loop back to the requester via in-app chat, the `/tracker` inbox, and email.

## Background — current state

- **`/minister`** (`components/minister/MinisterPage.tsx`) renders a 60-day grid of "Free / Booked" day tiles plus a "My requests" list and a request modal (date · start · end · purpose · notes). It gives no calendar overview — the complaint that triggered this redesign.
- **`/admin/minister-bookings`** (`components/admin/MinisterBookingsPage.tsx`) is a plain table with Approve / Decline / Cancel via `window.confirm` / `window.prompt`. No calendar, no reschedule/change/merge/block.
- **`minister_bookings`** columns today: `id · created_at · start_at · end_at · purpose · notes · requested_by · status(requested|approved|declined|cancelled) · decided_by · decided_at · decision_note`. No engagement type, confidentiality, attendee, merge, or block concepts.
- **`minister_calendar_public`** view exposes only `id · start_at · end_at` (redacted) so non-managers can see *that* a slot is taken without details.
- **Privacy/RBAC** is enforced by RLS (Phase 2.3). The manager capability is the boolean `profiles.manages_minister_calendar`; admins/super-admins also qualify. `is_admin()` = role in (admin, super_admin).
- **Reusable building blocks already in the codebase:** FullCalendar (`@fullcalendar/*`, used in `components/advocacy/CalendarView.tsx`); the chat module (`lib/chat.ts` — `startDm`, `sendMessage`; tables `chat_channels`, `chat_channel_members`, `chat_messages`); the actionable-home inbox (`lib/home/loaders.ts` deriving `Card[]`, rendered by `HomeQueue`); the grounded Drafter framework (`lib/drafters/*`, `/api/drafts/[kind]`, assist-only mode); the booking notify endpoint (`/api/minister-bookings/notify`, kinds `submitted`/`decided`); Resend email.

## Decisions (from brainstorming)

1. **Surface:** one unified, role-adaptive page (not two separate pages).
2. **Engagement type:** a fixed list — `one_on_one · progress_check_in · feedback · deep_dive · team_meeting · workshop · planning` — plus a **separate `confidential` flag** that extra-redacts the slot for non-managers.
3. **Merge = A + B:** (A) combine related requests into **one shared meeting** with multiple (derived) attendees; **and** (B) **group** adjacent meetings under a labelled **block** while keeping them distinct.
4. **Reschedule/change authority:** manager is the **gatekeeper** — changes apply directly and the requester is **notified** (no confirm round-trip). A light optional **"Can't make it"** flag travels back on reschedule notices.
5. **AI panel (assist-only, propose→approve):** conflict/double-book alerts · merge candidates · block candidates · requester-note drafting · daily/weekly brief.
6. **Feedback loop:** every requester-facing action notifies via **chat DM + `/tracker` inbox card + email**, all driven from one `minister_booking_events` row.

## Section 1 — Surface & layout

A single route, `/minister`, becomes the diary for everyone. The legacy `/admin/minister-bookings` route is retired (redirect to `/minister`); its capability check moves into the rail.

- **Top toolbar:** date-range nav · **Day / Week / Month** view toggle (FullCalendar `timeGridDay` / `timeGridWeek` / `dayGridMonth`) · **+ Request meeting** (visible to all signed-in users).
- **Calendar (main area):** the Minister's schedule.
  - Non-managers read from `minister_calendar_public`: non-confidential approved meetings show time + engagement type (for colour/label) but **never** purpose, notes, or requester; confidential meetings show only **"Reserved"**; blocks render as a labelled container.
  - Managers read full `minister_bookings` and additionally see pending requests overlaid on the calendar.
- **Manager rail (right; only when `manages_minister_calendar` OR `is_admin()`):** three stacked panels —
  1. **Selected meeting / request** → detail + actions: Approve · Decline · Reschedule · Change · Cancel · Merge · Block.
  2. **✨ AI suggestions** (assist-only cards; see Section 4).
  3. **Activity log** (from `minister_booking_events`; see Section 5).
- **Requester experience (no capability):** the same calendar (redacted) + the **Request meeting** form (date/time · engagement type · Confidential toggle · purpose · notes) + a **"My requests"** list with live status, decision notes, and Cancel. No rail.
- **Mobile:** the rail collapses below the calendar (stacked), consistent with the existing responsive drawer pattern.

## Section 2 — Data model

One reversible migration (applied via Supabase MCP `apply_migration`), then regenerate `lib/database.types.ts`.

### `minister_bookings` — added columns
| column | type | notes |
|---|---|---|
| `engagement_type` | `text` | `CHECK (engagement_type IN ('one_on_one','progress_check_in','feedback','deep_dive','team_meeting','workshop','planning'))`, nullable (existing rows = unspecified); required on new requests at the app layer. |
| `confidential` | `boolean NOT NULL DEFAULT false` | true ⇒ shared calendar shows only "Reserved". |
| `merged_into` | `uuid NULL REFERENCES minister_bookings(id) ON DELETE SET NULL` | Merge (A): set on the absorbed request, points at the canonical meeting. |
| `block_id` | `uuid NULL REFERENCES minister_blocks(id) ON DELETE SET NULL` | Block (B): groups distinct meetings under one label. |
| `location` | `text NULL` | Optional room / venue; editable via the Change action. |

- **status** `CHECK` constraint extended to `('requested','approved','declined','cancelled','merged')`.

### Merge (A) — no join table
To merge request *Y* into meeting *X*: `UPDATE Y SET merged_into = X.id, status = 'merged'`. A meeting's **attendees are derived** = its own `requested_by` ∪ `requested_by` of every booking whose `merged_into = X.id`. Both requesters are notified; *Y*'s queue shows "merged into *X*". Trade-off: attendees can only be people who actually requested — acceptable for a diary; a `booking_attendees` join table is a future addition only if hand-adding attendees becomes a need.

### `minister_blocks` (new table)
`id uuid pk · label text not null · start_at timestamptz not null · end_at timestamptz not null · created_by uuid not null · created_at timestamptz default now()`. A meeting joins via `minister_bookings.block_id`; it keeps its own time/type/attendees/status. Un-blocking clears `block_id`.

### `minister_booking_events` (new table) — activity log + notification source
`id uuid pk · booking_id uuid not null references minister_bookings(id) on delete cascade · actor_id uuid not null · action text not null · detail text · created_at timestamptz default now()`, with `action IN ('requested','approved','declined','rescheduled','changed','cancelled','merged','blocked','noted')`. One row per action, written by the app (human-readable `detail`). Powers (1) the rail's activity log, (2) the requester's per-request history, (3) the feedback-loop fan-out. A dedicated table (not the super-admin-only `audit_log`) keeps it user-facing and RLS-scoped.

### `minister_calendar_public` view — updated
Selects **approved, non-`merged`** bookings only (merged children are folded away). Columns: `id · start_at · end_at · block_id · confidential` and — **only when `confidential = false`** — `engagement_type`. Never exposes `purpose`, `notes`, or `requested_by`.

### RLS
- New columns inherit existing `minister_bookings` policies (Phase 2.3).
- `minister_blocks`: managers (`manages_minister_calendar` OR `is_admin()`) insert/update/delete; **all authenticated users may select** (labels aren't sensitive).
- `minister_booking_events`: **client inserts are managers-only**; managers select all; a requester may **select events for bookings they own** (`booking_id` in their bookings); no update/delete. The `requested` event is written by a `SECURITY DEFINER` trigger on `minister_bookings` insert (so requesters never insert directly), and the `noted` "Can't make it" event is written server-side via the notify path (service role).

## Section 3 — Reviewer actions (gatekeeper)

Each action runs a `minister_bookings` mutation, writes a `minister_booking_events` row, and (when requester-facing) fires the feedback fan-out (Section 5). Stamps `decided_by`/`decided_at` where applicable.

- **Approve** → `status='approved'`; event `approved`; notify.
- **Decline** → `status='declined'` + `decision_note` (AI can draft); event `declined`; notify.
- **Reschedule** → edit `start_at`/`end_at`; event `rescheduled` (`detail` = old → new); notify (with "Can't make it").
- **Change** → edit `purpose` / `engagement_type` / `confidential` / `location`; event `changed`; notify when it affects the requester.
- **Cancel** → `status='cancelled'` (pulls an approved meeting off the public calendar); event `cancelled`; notify.
- **Merge (A)** → pick the canonical meeting; set the absorbed request `merged_into` + `status='merged'`; event `merged` on both; notify the absorbed requester ("merged into …"); the canonical meeting now lists both attendees.
- **Block (B)** → select 2+ meetings → insert a `minister_blocks` row (label + span) and set their `block_id`; event `blocked`; no requester notify (purely organisational). Unblock clears `block_id`.

## Section 4 — AI panel (assist-only Drafters)

Five new configs in the **existing Drafter framework** (`lib/drafters/*` + the generic `/api/drafts/[kind]` route), all `mode: 'assist-only'` — they return suggestions only; the manager performs the real action, which then flows through Section 3 (mutation → event → notify). This preserves the propose→approve safety model: **AI never mutates the calendar**. Each Drafter is grounded in real rows (never invents) and degrades to a deterministic fallback when `GEMINI_API_KEY` is unset. `authorize` requires the manager capability.

- **`diary-conflicts`** — grounds on the visible window's bookings; returns overlaps / zero-gap back-to-backs with a suggested move.
- **`diary-merge-suggest`** — grounds on pending + approved; returns candidate pairs (same partner/topic or same slot) to combine.
- **`diary-block-suggest`** — returns clusters of adjacent meetings to group, with a proposed label.
- **`diary-requester-note`** — drafts the decline/reschedule message to the requester (the `proposals-review` "Brief me" pattern; manager edits + sends).
- **`diary-brief`** — read-only plain-language summary of the Minister's day/week (what's on, gaps, prep).

Suggestion cards render in the rail; "Apply" focuses the relevant action (e.g. opens Merge prefilled) — it does not act autonomously.

## Section 5 — Feedback loop & activity log

Driven entirely off `minister_booking_events`. On each requester-facing action:

1. **Email** — extend `/api/minister-bookings/notify` with `kind` values `rescheduled` / `changed` / `merged` (existing `submitted` / `decided` retained), templated from the event.
2. **Chat DM** — the notify endpoint (service-role) finds-or-creates the DM channel between the **acting manager** and the requester (replicating `startDm` logic with `supabaseAdmin`) and inserts a `chat_messages` row authored by the manager (e.g. "Your meeting 'TBI catch-up' was rescheduled to Thu 4 Jun 11:00. Reason: …"). Existing realtime + unread badge deliver it.
3. **Inbox card** — a new derived loader in `lib/home/loaders.ts` (e.g. `loadMyMinisterUpdates`) surfaces the current user's bookings with recent events *not* authored by them as `Card`s (targetUrl `/minister`), rendered by the existing `HomeQueue`. No notifications table — derived from `minister_booking_events`, consistent with the actionable-home pattern.

**"Can't make it"** (optional, on reschedule notices): calls a small server action (service role) that writes a `minister_booking_events` row (`action='noted'`, detail "requester can't make the new time") and notifies the **manager** in reverse (chat DM + inbox card). Light-touch; no new state; keeps event inserts off the client for non-managers.

**Activity log:** the rail lists recent `minister_booking_events` (all, for managers); a requester sees their own booking's event history inline in "My requests".

## Phasing

One spec, one phased plan (as with RBAC). The **full schema migration ships in Phase 1** (idle columns until their phase) to avoid re-migrating.

- **Phase 1 — Calendar overview + gatekeeper + feedback loop.** Migration + type regen; unified FullCalendar diary (Day/Week/Month), role-adaptive; booking form gains engagement type + Confidential; manager actions Approve/Decline/Reschedule/Change/Cancel + activity log; feedback loop (events + chat DM + inbox card + email + "Can't make it"); retire `/admin/minister-bookings` (redirect). *Delivers the original ask on its own.*
- **Phase 2 — Merge + Block.** Merge and Block actions + their calendar rendering (merged attendees, block containers) + merge notifications.
- **Phase 3 — AI panel.** The five assist-only Drafters wired into the rail.

Each phase is independently shippable; pause for review between phases.

## Security & privacy

- Confidential meetings never leak type/purpose/requester to non-managers (enforced in the `minister_calendar_public` view *and* RLS, not just the UI).
- AI Drafters are assist-only and `authorize`-gated to managers; they read via service role but only after the capability check, and never write calendar rows.
- Chat DMs are authored by the acting manager (accountable sender), not an anonymous system identity.
- `minister_booking_events` is RLS-scoped (managers all; requesters own-rows); `audit_log` remains the separate forensic record.

## Verification

- `cd app && pnpm build` stays green at each step (note: no typecheck gate exists — types are editor-only; see the AI-highlight hardening note).
- Migration verified via Supabase MCP (`list_tables`, a snapshot of the new objects + view).
- RLS smoke: a non-manager cannot read purpose/notes or a confidential slot's details; a requester reads only their own booking events.
- Manual smoke on the deployed preview: request → approve → reschedule → confirm DM + inbox card + email; merge two requests; block three; trigger each AI suggestion in fallback mode.

## Out of scope (future)

- Hand-adding attendees who never requested (would need a `booking_attendees` join table).
- Two-way external calendar sync (the iCal subscription feed already exists separately).
- Recurring meetings.
- A standalone notifications table (the derived-inbox pattern is sufficient).
