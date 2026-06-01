# Minister's Diary Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat booking tile-grid at `/minister` with a unified, role-adaptive FullCalendar diary — at-a-glance overview for everyone, a manager rail (approve/decline/reschedule/change/cancel/merge/block) with assist-only AI suggestions, and a feedback loop that notifies requesters via chat, the `/tracker` inbox, and email.

**Architecture:** One Astro SSR route (`/minister`) renders a React island that adapts by capability (`manages_minister_calendar` OR `is_admin()`). Calendar reads come from `minister_calendar_public` (redacted) for non-managers and full `minister_bookings` for managers. Every manager action writes a `minister_booking_events` row that drives the activity log + a notify fan-out (chat DM + inbox card + email). AI is layered last as assist-only configs in the existing Drafter framework. Three phases; the full schema migration ships in Phase 1.

**Tech Stack:** Astro 6 (SSR, `prerender = false`), React 19, Supabase (Postgres + RLS + RPC), FullCalendar (`@fullcalendar/react`, `daygrid`, `timegrid`, `interaction`), Resend, the in-repo chat module + Drafter framework. **No test runner and no typecheck gate exist — every task is verified with `cd app && pnpm build` (must stay green) plus the noted manual smoke.** Spec: `docs/superpowers/specs/2026-06-01-minister-diary-design.md`.

**Branch:** create `feat/minister-diary` off `main` before Task 1; do not commit to `main`.

---

## File Structure

**Phase 1**
- Create `supabase` migration `minister_diary_phase1` (via Supabase MCP `apply_migration`) — columns, tables, trigger, view, RLS, RPC.
- Modify `app/src/lib/database.types.ts` — regenerated (MCP `generate_typescript_types`).
- Create `app/src/lib/minister/diary.ts` — client-safe constants/types/helpers (engagement types, labels, colours, status/event helpers). One responsibility: the diary domain vocabulary.
- Create `app/src/lib/minister/actions.ts` — booking mutations + event writes + notify triggers (client-side helpers used by the rail).
- Create `app/src/components/minister/DiaryCalendar.tsx` — FullCalendar wrapper (presentation only; events in, callbacks out).
- Create `app/src/components/minister/RequestMeetingModal.tsx` — the requester booking form (extracted from the old page + engagement type + confidential + location).
- Create `app/src/components/minister/ManagerRail.tsx` — selected-item detail, action buttons, activity log (AI panel slot added in Phase 3).
- Modify `app/src/components/minister/MinisterPage.tsx` — rewrite to compose calendar + rail + modal + "my requests", role-adaptive.
- Modify `app/src/pages/api/minister-bookings/notify.ts` — add `rescheduled`/`changed`/`merged` kinds + chat-DM fan-out.
- Create `app/src/pages/api/minister-bookings/cant-make-it.ts` — requester "Can't make it" → event + reverse notify.
- Modify `app/src/lib/home/loaders.ts` — add `loadMyMinisterUpdates`.
- Modify `app/src/lib/home/cards.ts` + `app/src/lib/home/urgency.ts` — add `booking_update` card kind.
- Modify `app/src/components/home/TrackerHome.tsx` (or wherever loaders are composed) — register the new loader.
- Modify `app/src/pages/admin/minister-bookings.astro` — redirect to `/minister`.

**Phase 2**
- Modify `app/src/lib/minister/actions.ts` — `mergeBooking`, `unmergeBooking`, `createBlock`, `addToBlock`, `unblock`.
- Modify `app/src/components/minister/ManagerRail.tsx` — Merge + Block UI.
- Modify `app/src/components/minister/DiaryCalendar.tsx` — render merged attendees + block containers.

**Phase 3**
- Create `app/src/lib/drafters/diary-conflicts.ts`, `diary-merge-suggest.ts`, `diary-block-suggest.ts`, `diary-requester-note.ts`, `diary-brief.ts`.
- Modify `app/src/lib/drafters/registry.ts` — register the five configs.
- Modify `app/src/components/minister/ManagerRail.tsx` — AI suggestions panel using `AiDraftButton`/results.

---

# PHASE 1 — Calendar overview + gatekeeper + feedback loop

### Task 1: Schema migration + regenerate types

**Files:**
- Create: migration `minister_diary_phase1` (Supabase MCP `apply_migration`)
- Modify: `app/src/lib/database.types.ts` (regenerate)

- [ ] **Step 1: Apply the migration** via Supabase MCP `apply_migration` (project `oijfuzxtewsszbuehojo`, name `minister_diary_phase1`) with this exact SQL:

```sql
-- 1. minister_bookings: new columns + status value
alter table public.minister_bookings
  add column if not exists engagement_type text,
  add column if not exists confidential boolean not null default false,
  add column if not exists location text,
  add column if not exists merged_into uuid references public.minister_bookings(id) on delete set null,
  add column if not exists block_id uuid;

alter table public.minister_bookings
  drop constraint if exists minister_bookings_engagement_type_check;
alter table public.minister_bookings
  add constraint minister_bookings_engagement_type_check
  check (engagement_type is null or engagement_type in
    ('one_on_one','progress_check_in','feedback','deep_dive','team_meeting','workshop','planning'));

-- extend the status check to include 'merged'
alter table public.minister_bookings
  drop constraint if exists minister_bookings_status_check;
alter table public.minister_bookings
  add constraint minister_bookings_status_check
  check (status in ('requested','approved','declined','cancelled','merged'));

-- 2. minister_blocks
create table if not exists public.minister_blocks (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.minister_bookings
  drop constraint if exists minister_bookings_block_id_fkey;
alter table public.minister_bookings
  add constraint minister_bookings_block_id_fkey
  foreign key (block_id) references public.minister_blocks(id) on delete set null;

-- 3. minister_booking_events
create table if not exists public.minister_booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.minister_bookings(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  action text not null check (action in
    ('requested','approved','declined','rescheduled','changed','cancelled','merged','blocked','noted')),
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists minister_booking_events_booking_idx
  on public.minister_booking_events(booking_id, created_at desc);

-- 4. trigger: auto-write the 'requested' event on booking insert
create or replace function public.minister_booking_requested_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.minister_booking_events (booking_id, actor_id, action, detail)
  values (new.id, new.requested_by, 'requested', new.purpose);
  return new;
end;
$$;
drop trigger if exists trg_minister_booking_requested on public.minister_bookings;
create trigger trg_minister_booking_requested
  after insert on public.minister_bookings
  for each row execute function public.minister_booking_requested_event();

-- 5. RLS: minister_blocks (managers write; all authenticated read)
alter table public.minister_blocks enable row level security;
drop policy if exists minister_blocks_read on public.minister_blocks;
create policy minister_blocks_read on public.minister_blocks
  for select to authenticated using (true);
drop policy if exists minister_blocks_write on public.minister_blocks;
create policy minister_blocks_write on public.minister_blocks
  for all to authenticated
  using (public.manages_minister_calendar() or public.is_admin())
  with check (public.manages_minister_calendar() or public.is_admin());

-- 6. RLS: minister_booking_events (managers insert/read all; requester reads own)
alter table public.minister_booking_events enable row level security;
drop policy if exists mbe_read on public.minister_booking_events;
create policy mbe_read on public.minister_booking_events
  for select to authenticated using (
    public.manages_minister_calendar() or public.is_admin()
    or exists (select 1 from public.minister_bookings b
               where b.id = booking_id and b.requested_by = auth.uid())
  );
drop policy if exists mbe_insert on public.minister_booking_events;
create policy mbe_insert on public.minister_booking_events
  for insert to authenticated
  with check (public.manages_minister_calendar() or public.is_admin());

-- 7. updated public view: approved, non-merged; redact confidential
-- NOTE: no security_invoker → the view runs with definer (owner) rights and
-- bypasses caller RLS on minister_bookings, so non-managers can read these
-- already-redacted columns. Do NOT add security_invoker=true here.
drop view if exists public.minister_calendar_public;
create view public.minister_calendar_public as
select
  b.id,
  b.start_at,
  b.end_at,
  b.block_id,
  b.confidential,
  case when b.confidential then null else b.engagement_type end as engagement_type
from public.minister_bookings b
where b.status = 'approved' and b.merged_into is null;
grant select on public.minister_calendar_public to authenticated, anon;
```

> Note: `manages_minister_calendar()` and `is_admin()` are existing SECURITY DEFINER helpers (RBAC Phase 1). If `manages_minister_calendar()` does not exist as a no-arg helper, use `public.manages_minister_calendar(auth.uid())` — verify the signature with `select pg_get_functiondef('public.manages_minister_calendar'::regproc)` before applying and adjust the policy text to match.

- [ ] **Step 2: Verify** with MCP `list_tables` (confirm `minister_blocks`, `minister_booking_events`, new columns) and `execute_sql`: `select id, confidential, engagement_type from minister_calendar_public limit 1;` (should run without error).

- [ ] **Step 3: Regenerate types** via MCP `generate_typescript_types`; overwrite `app/src/lib/database.types.ts` with the result.

- [ ] **Step 4: Build + commit**
```bash
cd app && pnpm build   # expect: Complete!
cd .. && git add app/src/lib/database.types.ts supabase/ && git commit -m "minister-diary: phase 1 schema (types, blocks, events, view, RLS)"
```

---

### Task 2: Diary domain module (`lib/minister/diary.ts`)

**Files:**
- Create: `app/src/lib/minister/diary.ts`

- [ ] **Step 1: Create the module** with the engagement vocabulary, colours, and helpers. This is client-safe (no server imports):

```ts
import type { Tables } from '../database.types';

export type Booking = Tables<'minister_bookings'>;
export type BookingEvent = Tables<'minister_booking_events'>;
export type DiaryBlock = Tables<'minister_blocks'>;

export const ENGAGEMENT_TYPES = [
  'one_on_one', 'progress_check_in', 'feedback',
  'deep_dive', 'team_meeting', 'workshop', 'planning',
] as const;
export type EngagementType = (typeof ENGAGEMENT_TYPES)[number];

export const ENGAGEMENT_LABEL: Record<EngagementType, string> = {
  one_on_one: 'One-on-one',
  progress_check_in: 'Progress check-in',
  feedback: 'Feedback',
  deep_dive: 'Deep dive',
  team_meeting: 'Team meeting',
  workshop: 'Workshop',
  planning: 'Planning',
};

// Calendar colour per engagement type (hex; readable on the light theme).
export const ENGAGEMENT_COLOUR: Record<EngagementType, string> = {
  one_on_one: '#3b82f6',
  progress_check_in: '#0ea5e9',
  feedback: '#f59e0b',
  deep_dive: '#16a34a',
  team_meeting: '#8b5cf6',
  workshop: '#ec4899',
  planning: '#64748b',
};

export function engagementLabel(t: string | null): string {
  return t && t in ENGAGEMENT_LABEL ? ENGAGEMENT_LABEL[t as EngagementType] : 'Meeting';
}
export function engagementColour(t: string | null): string {
  return t && t in ENGAGEMENT_COLOUR ? ENGAGEMENT_COLOUR[t as EngagementType] : '#64748b';
}

// Status → StateBadge state + label (mirrors the existing BookingStatusBadge).
export const BOOKING_STATE: Record<string, { state: string; label: string }> = {
  requested: { state: 'at_risk', label: 'pending' },
  approved: { state: 'on_track', label: 'approved' },
  declined: { state: 'blocked', label: 'declined' },
  cancelled: { state: 'dim', label: 'cancelled' },
  merged: { state: 'dim', label: 'merged' },
};

export const ACTION_VERB: Record<string, string> = {
  requested: 'requested', approved: 'approved', declined: 'declined',
  rescheduled: 'rescheduled', changed: 'changed', cancelled: 'cancelled',
  merged: 'merged', blocked: 'blocked', noted: 'noted',
};
```

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/lib/minister/diary.ts && git commit -m "minister-diary: domain vocabulary module"
```

---

### Task 3: Booking actions + event writes (`lib/minister/actions.ts`)

**Files:**
- Create: `app/src/lib/minister/actions.ts`

Centralises every booking mutation so the rail stays thin, and guarantees each manager action writes a `minister_booking_events` row + triggers notify. Mirrors the fire-and-forget `notifyMinisterBooking` pattern from `lib/proposals.ts`.

- [ ] **Step 1: Widen the notify union first.** In `lib/proposals.ts`, change `notifyMinisterBooking`'s `kind` parameter type to `'submitted' | 'decided' | 'rescheduled' | 'changed' | 'merged'` so the calls below are type-honest. (Task 4 then teaches the endpoint to handle the new kinds. There is no typecheck gate, so build passes regardless, but keep types correct.)

- [ ] **Step 2: Create the module:**

```ts
import { supabase } from '../supabase';
import { notifyMinisterBooking } from '../proposals';

type NotifyKind = 'submitted' | 'decided' | 'rescheduled' | 'changed' | 'merged';

async function logEvent(bookingId: string, actorId: string, action: string, detail: string | null) {
  // RLS allows managers to insert; non-managers never call these helpers.
  await supabase.from('minister_booking_events').insert({
    booking_id: bookingId, actor_id: actorId, action, detail,
  });
}

export async function approveBooking(id: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'approved', decided_by: actorId, decided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'approved', null);
  void notifyMinisterBooking(id, 'decided');
}

export async function declineBooking(id: string, actorId: string, note: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'declined', decided_by: actorId, decided_at: new Date().toISOString(), decision_note: note || null })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'declined', note || null);
  void notifyMinisterBooking(id, 'decided');
}

export async function cancelBooking(id: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'cancelled', decided_by: actorId, decided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'cancelled', null);
  void notifyMinisterBooking(id, 'decided');
}

export async function rescheduleBooking(id: string, actorId: string, startIso: string, endIso: string, oldLabel: string, newLabel: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ start_at: startIso, end_at: endIso })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'rescheduled', `${oldLabel} → ${newLabel}`);
  void notifyMinisterBooking(id, 'rescheduled');
}

export async function changeBooking(
  id: string, actorId: string,
  fields: { purpose?: string; engagement_type?: string | null; confidential?: boolean; location?: string | null },
  detail: string,
) {
  const { error } = await supabase.from('minister_bookings').update(fields).eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'changed', detail);
  void notifyMinisterBooking(id, 'changed');
}
```

> `notifyMinisterBooking(id, kind)` is in `lib/proposals.ts` and currently posts to `/api/minister-bookings/notify`. Task 6 widens its `kind` union to include `'rescheduled'`/`'changed'`/`'merged'`. If TypeScript complains about those kinds in this task, you may land Task 6's signature change first or cast — but prefer ordering: do Task 6 before this if the union is strict.

- [ ] **Step 3: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/lib/minister/actions.ts app/src/lib/proposals.ts && git commit -m "minister-diary: booking action helpers + event logging + widen notify union"
```

---

### Task 4: Notify endpoint — new kinds + chat DM fan-out

**Files:**
- Modify: `app/src/pages/api/minister-bookings/notify.ts`

(The `notifyMinisterBooking` kind union was widened in Task 3.)

- [ ] **Step 1: Extend the endpoint.** In `notify.ts`: (a) accept the new `kind` values in the body validation (replace the `kind !== 'submitted' && kind !== 'decided'` guard with a set check against all five); (b) for any requester-facing kind (`decided`/`rescheduled`/`changed`/`merged`), after the existing email block, post a chat DM **as the acting manager** using the caller's JWT. Add this block (the endpoint already builds `supabaseUser` from the caller JWT and has `booking`, `requester`):

```ts
// Chat DM to the requester, authored by the acting manager.
// Only for requester-facing kinds and only if the caller isn't the requester.
if (kind !== 'submitted' && requester && userData.user.id !== requester.id) {
  try {
    const { data: channelId } = await supabaseUser.rpc('start_dm', { target_user_id: requester.id });
    if (channelId) {
      const line =
        kind === 'decided'     ? `Your meeting "${booking.purpose}" was ${booking.status}.`
      : kind === 'rescheduled' ? `Your meeting "${booking.purpose}" was rescheduled to ${when}.`
      : kind === 'changed'     ? `Your meeting "${booking.purpose}" was updated.`
      : /* merged */             `Your request "${booking.purpose}" was merged into another meeting.`;
      const note = booking.decision_note ? ` Note: ${booking.decision_note}` : '';
      await supabaseUser.from('chat_messages').insert({
        channel_id: channelId as string,
        sender_id: userData.user.id,
        body: `${line}${note}`,
        mentions: [],
      });
    }
  } catch { /* best-effort: chat failure must not block the action */ }
}
```

(The email subject/body switch already handles `decided`; add `rescheduled`/`changed`/`merged` arms that reuse the `when` range and `booking.purpose`, mirroring the existing `decided` arm.)

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/pages/api/minister-bookings/notify.ts && git commit -m "minister-diary: notify gains reschedule/change/merge + chat DM"
```

---

### Task 5: "Can't make it" endpoint

**Files:**
- Create: `app/src/pages/api/minister-bookings/cant-make-it.ts`

- [ ] **Step 1: Create the endpoint** — verifies the caller owns the booking, writes a `noted` event (service role, since the requester is not a manager), and DMs the manager who last decided it.

```ts
import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

export const prerender = false;
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });

export const POST: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'minister-cant-make-it', { windowSecs: 60, maxHits: 20 });
  if (limited) return limited;
  const jwt = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!jwt) return json({ ok: false, error: 'unauthorized' }, 401);
  const url = import.meta.env.PUBLIC_SUPABASE_URL, anon = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return json({ ok: false, error: 'server misconfigured' }, 500);
  const userClient = createClient<Database>(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: u } = await userClient.auth.getUser(jwt);
  if (!u.user) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { bookingId?: string };
  try { body = await request.json(); } catch { return json({ ok: false, error: 'bad body' }, 400); }
  if (!body.bookingId) return json({ ok: false, error: 'missing bookingId' }, 400);

  const { data: b } = await supabaseAdmin.from('minister_bookings')
    .select('id, purpose, requested_by, decided_by').eq('id', body.bookingId).maybeSingle();
  if (!b || b.requested_by !== u.user.id) return json({ ok: false, error: 'not found' }, 404);

  await supabaseAdmin.from('minister_booking_events').insert({
    booking_id: b.id, actor_id: u.user.id, action: 'noted',
    detail: 'Requester flagged they cannot make the new time.',
  });
  // DM the manager who last acted, authored by the requester.
  if (b.decided_by) {
    try {
      const { data: ch } = await userClient.rpc('start_dm', { target_user_id: b.decided_by });
      if (ch) await userClient.from('chat_messages').insert({
        channel_id: ch as string, sender_id: u.user.id, mentions: [],
        body: `I can't make the rescheduled time for "${b.purpose}".`,
      });
    } catch { /* best-effort */ }
  }
  return json({ ok: true });
};
```

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/pages/api/minister-bookings/cant-make-it.ts && git commit -m "minister-diary: 'can't make it' endpoint"
```

---

### Task 6: Inbox card kind for booking updates

**Files:**
- Modify: `app/src/lib/home/cards.ts` (add `'booking_update'` to the kind union + any label/icon maps)
- Modify: `app/src/lib/home/urgency.ts` (handle `'booking_update'`)
- Modify: `app/src/lib/home/loaders.ts` (add `loadMyMinisterUpdates`)
- Modify: the loader-composition site (e.g. `app/src/components/home/TrackerHome.tsx`) to call it

- [ ] **Step 1: Add the kind.** In `cards.ts`, add `'booking_update'` to the `Card['kind']` union; add any per-kind label/icon entry mirroring `'booking'`. In `urgency.ts`, add a `case 'booking_update':` returning the same scoring as `'booking'` (read the existing function first and mirror it exactly).

- [ ] **Step 2: Add the loader** to `loaders.ts` — surfaces the current user's bookings that have a recent event authored by someone else (last 14 days):

```ts
export async function loadMyMinisterUpdates(userId: string): Promise<Card[]> {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  // Bookings I requested, with their latest non-mine event.
  const { data: mine } = await supabase
    .from('minister_bookings')
    .select('id, purpose, start_at, status')
    .eq('requested_by', userId);
  if (!mine || mine.length === 0) return [];
  const ids = mine.map((b) => b.id);
  const { data: events } = await supabase
    .from('minister_booking_events')
    .select('booking_id, action, detail, created_at, actor_id')
    .in('booking_id', ids)
    .neq('actor_id', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (!events || events.length === 0) return [];
  const seen = new Set<string>();
  const byId = new Map(mine.map((b) => [b.id, b]));
  const cards: Card[] = [];
  for (const e of events) {
    if (seen.has(e.booking_id)) continue;      // newest event per booking only
    seen.add(e.booking_id);
    const b = byId.get(e.booking_id);
    if (!b) continue;
    cards.push({
      kind: 'booking_update',
      recordId: e.booking_id,
      title: `Meeting ${e.action}: ${String(b.purpose ?? '').slice(0, 60)}`,
      subtitle: e.detail ? String(e.detail).slice(0, 80) : 'Minister’s diary',
      pillarId: null,
      urgencyScore: urgencyScore('booking_update', e.created_at as string, {}),
      createdAt: e.created_at as string,
      targetUrl: '/minister',
      primaryCtaLabel: 'View →',
      ctaContext: { bookingId: e.booking_id },
    });
  }
  return cards.slice(0, 25);
}
```

- [ ] **Step 3: Register** the loader at the composition site (mirror how `loadBookingCards` is called; pass the current `userId`). Read that file first to match its pattern (per-kind isolation / `Promise.allSettled`).

- [ ] **Step 4: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/lib/home/ app/src/components/home/ && git commit -m "minister-diary: booking-update inbox cards"
```

---

### Task 7: DiaryCalendar component

**Files:**
- Create: `app/src/components/minister/DiaryCalendar.tsx`

Mirror the FullCalendar import + plugin setup in `app/src/components/advocacy/CalendarView.tsx` (read it first for the exact import lines and any CSS import). Presentation only — events and callbacks are props.

- [ ] **Step 1: Create the component** with this contract and config:

```tsx
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';

export interface DiaryEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  colour: string;      // engagementColour(...) or grey for redacted
  editable: boolean;   // managers only
}

export function DiaryCalendar({
  events, onSelectEvent, onDatesSet,
}: {
  events: DiaryEvent[];
  onSelectEvent: (id: string) => void;
  onDatesSet: (startIso: string, endIso: string) => void;
}) {
  return (
    <FullCalendar
      plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
      initialView="timeGridWeek"
      headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek,dayGridMonth' }}
      buttonText={{ today: 'Today', day: 'Day', week: 'Week', month: 'Month' }}
      height="auto"
      nowIndicator
      slotMinTime="07:00:00"
      slotMaxTime="20:00:00"
      events={events.map((e) => ({
        id: e.id, title: e.title, start: e.start, end: e.end,
        backgroundColor: e.colour, borderColor: e.colour,
      }))}
      eventClick={(arg) => onSelectEvent(arg.event.id)}
      datesSet={(arg) => onDatesSet(arg.startStr, arg.endStr)}
    />
  );
}
```

> If `CalendarView.tsx` imports FullCalendar CSS or wraps it in a themed container, replicate that wrapper here so the diary matches the app's calendar styling.

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/components/minister/DiaryCalendar.tsx && git commit -m "minister-diary: FullCalendar wrapper"
```

---

### Task 8: RequestMeetingModal (engagement type + confidential + location)

**Files:**
- Create: `app/src/components/minister/RequestMeetingModal.tsx`

Extract the existing inline modal from the old `MinisterPage.tsx` (date · start · end · purpose · notes) and add: an **engagement type** `<select>` (required) sourced from `ENGAGEMENT_TYPES`/`ENGAGEMENT_LABEL`, a **Confidential** checkbox, and an optional **Location** text input. The insert gains `engagement_type`, `confidential`, `location`.

- [ ] **Step 1: Create the component.** Reuse the old modal markup/classes verbatim, then add inside the form (after the time row, before Purpose):

```tsx
<div>
  <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">Engagement type *</label>
  <select required value={engagementType} onChange={(e) => setEngagementType(e.target.value)}
    className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none">
    <option value="" disabled>Choose…</option>
    {ENGAGEMENT_TYPES.map((t) => <option key={t} value={t}>{ENGAGEMENT_LABEL[t]}</option>)}
  </select>
</div>
<div>
  <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">Location</label>
  <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Room / venue (optional)"
    className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none" />
</div>
<label className="flex items-center gap-2 text-[12.5px] text-text-2">
  <input type="checkbox" checked={confidential} onChange={(e) => setConfidential(e.target.checked)} />
  Confidential — hide the purpose from everyone but the calendar office
</label>
```

The insert (in `submit`) becomes:
```tsx
.insert({
  start_at: startIso, end_at: endIso, purpose: purpose.trim(),
  notes: notes.trim() || null, requested_by: userId,
  engagement_type: engagementType, confidential, location: location.trim() || null,
})
```
Validation: require `engagementType` alongside date + purpose. Keep the existing `notifyMinisterBooking(id, 'submitted')` fire-and-forget on success.

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/components/minister/RequestMeetingModal.tsx && git commit -m "minister-diary: request modal with engagement type + confidential + location"
```

---

### Task 9: ManagerRail (selected detail + actions + activity log)

**Files:**
- Create: `app/src/components/minister/ManagerRail.tsx`

- [ ] **Step 1: Create the component.** Props: `selected: Booking | null`, `events: BookingEvent[]` (activity for the selected booking + recent diary-wide), `actorId: string`, `profilesById: Map<string, {full_name, email}>`, `onChanged: () => void` (reload). Renders three stacked panels:

1. **Selected** — when `selected`, show requester (from `profilesById`), `engagementLabel(selected.engagement_type)`, time, purpose/notes, `decision_note`; then action buttons gated by status:
   - status `requested` → **Approve**, **Decline** (prompt for note), and **Reschedule** / **Change** disabled until approved (or allow on requested too — allow).
   - status `approved` → **Reschedule**, **Change**, **Cancel**. (**Merge**, **Block** arrive in Phase 2 — leave commented stubs.)
   - Wire buttons to `lib/minister/actions.ts` (`approveBooking`, `declineBooking`, `cancelBooking`, `rescheduleBooking`, `changeBooking`), each followed by `onChanged()`. Use `window.prompt` for the decline note and a small inline form (or `window.prompt`) for reschedule time, consistent with the current `MinisterBookingsPage` UX. Disable buttons while a mutation is in flight (`busy` state).
2. **Activity log** — list `events` newest-first: `• {actorName} {ACTION_VERB[action]} {detail ?? ''} · {relative time}`.
3. (Phase 3 adds the AI panel here.)

Reuse `StateBadge` (`../ui/StateBadge`) with `BOOKING_STATE`. Reuse the button classes from `MinisterBookingsPage.tsx`.

- [ ] **Step 2: Build + commit**
```bash
cd app && pnpm build && cd .. && git add app/src/components/minister/ManagerRail.tsx && git commit -m "minister-diary: manager rail (actions + activity log)"
```

---

### Task 10: Compose the unified MinisterPage + retire the old console

**Files:**
- Modify: `app/src/components/minister/MinisterPage.tsx` (rewrite)
- Modify: `app/src/pages/admin/minister-bookings.astro` (redirect)

- [ ] **Step 1: Rewrite `MinisterPage`** to compose the new pieces, role-adaptive via `useAuth().can` (`managesMinisterCalendar || isSuperAdmin || isAdmin`):
  - Load: for managers, full `minister_bookings` (+ `profiles`, recent `minister_booking_events`); for everyone, `minister_calendar_public` for the visible window. Map to `DiaryEvent[]` — colour from `engagementColour` (grey `#64748b` + title "Reserved" when `confidential` and viewer isn't a manager); `editable = isManager`.
  - Layout: header (title + "+ Request meeting"); a two-column flex — `DiaryCalendar` (flex ~1.7) + (managers only) `ManagerRail` (flex 1). On mobile stack the rail under the calendar.
  - `onSelectEvent(id)` sets the selected booking (managers); `onDatesSet` refetches the window.
  - Keep the **"My requests"** section (the existing queue + Cancel) below the calendar for all users; reschedule notices there expose a **"Can't make it"** button calling `/api/minister-bookings/cant-make-it`.
  - Render `RequestMeetingModal`.
  - Realtime: subscribe to `minister_bookings` + `minister_booking_events` changes to refresh (mirror `components/home/realtime.ts`).

- [ ] **Step 2: Retire the old console.** Replace `app/src/pages/admin/minister-bookings.astro` body with a redirect to `/minister`:
```astro
---
return Astro.redirect('/minister');
---
```
(Leave `MinisterBookingsPage.tsx` in place but unreferenced, or delete it — deleting is cleaner; if deleting, also remove its import from any admin landing/sidebar and point those links to `/minister`.)

- [ ] **Step 3: Build + smoke + commit**
```bash
cd app && pnpm build   # expect: Complete!
```
Manual smoke (dev server, `pnpm dev`): as a manager, the diary shows events + rail; approve/decline/reschedule/cancel update the calendar and write activity log lines; as a plain user, no rail, confidential slots read "Reserved", request flow works.
```bash
cd .. && git add app/src/components/minister/MinisterPage.tsx app/src/pages/admin/minister-bookings.astro && git commit -m "minister-diary: unified role-adaptive diary; retire old console"
```

---

### Task 11: Phase 1 — build, push, deploy-smoke

- [ ] **Step 1:** `cd app && pnpm build` (green).
- [ ] **Step 2:** `git push -u origin feat/minister-diary`.
- [ ] **Step 3:** Probe on the branch preview (or after merge): request → approve → reschedule, and confirm the requester gets a chat DM, a `/tracker` inbox card, and an email. Verify a non-manager cannot see a confidential meeting's purpose (`minister_calendar_public` redaction).
- [ ] **Step 4:** Offer the user the merge-to-main decision (production deploy). **Do not merge without explicit approval.**

---

# PHASE 2 — Merge + Block

### Task 12: Merge + Block actions

**Files:**
- Modify: `app/src/lib/minister/actions.ts`

- [ ] **Step 1: Add helpers:**
```ts
export async function mergeBooking(absorbedId: string, canonicalId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ merged_into: canonicalId, status: 'merged' }).eq('id', absorbedId);
  if (error) throw error;
  await logEvent(absorbedId, actorId, 'merged', `Merged into ${canonicalId}`);
  await logEvent(canonicalId, actorId, 'merged', `Absorbed ${absorbedId}`);
  void notifyMinisterBooking(absorbedId, 'merged');
}
export async function unmergeBooking(absorbedId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ merged_into: null, status: 'approved' }).eq('id', absorbedId);
  if (error) throw error;
  await logEvent(absorbedId, actorId, 'changed', 'Un-merged');
}
export async function createBlock(label: string, startIso: string, endIso: string, bookingIds: string[], actorId: string) {
  const { data, error } = await supabase.from('minister_blocks')
    .insert({ label, start_at: startIso, end_at: endIso, created_by: actorId }).select('id').single();
  if (error) throw error;
  const blockId = data.id as string;
  await supabase.from('minister_bookings').update({ block_id: blockId }).in('id', bookingIds);
  for (const id of bookingIds) await logEvent(id, actorId, 'blocked', `Added to block "${label}"`);
  return blockId;
}
export async function unblock(bookingId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings').update({ block_id: null }).eq('id', bookingId);
  if (error) throw error;
  await logEvent(bookingId, actorId, 'changed', 'Removed from block');
}
```
- [ ] **Step 2:** `cd app && pnpm build && cd .. && git add -A && git commit -m "minister-diary: merge + block action helpers"`

### Task 13: Merge + Block UI in the rail + calendar rendering

**Files:**
- Modify: `app/src/components/minister/ManagerRail.tsx`, `app/src/components/minister/DiaryCalendar.tsx`, `app/src/components/minister/MinisterPage.tsx`

- [ ] **Step 1:** Rail: when a booking is selected, add **Merge** (opens a picker of other approved/requested bookings → `mergeBooking(selected, target)`) and **Block** (multi-select 2+ bookings + a label → `createBlock`). Show derived attendees on a merged canonical meeting (query bookings where `merged_into = selected.id`, show their requesters). Add **Un-merge**/**Un-block** affordances.
- [ ] **Step 2:** Calendar/page: when mapping events, **omit `status='merged'` bookings** (they're folded away); for the canonical meeting, append "· N attendees" to the title; render `block_id` groups with a shared colour + the block label prefix (FullCalendar has no native nesting — prefix titles with "▸ {blockLabel}" and tint blocked events with one colour).
- [ ] **Step 3:** `cd app && pnpm build`; smoke: merge two requests (both notified; absorbed shows "merged"; canonical shows 2 attendees); block three (labelled, grouped). `git commit -m "minister-diary: merge + block UI + rendering"`.

### Task 14: Phase 2 — build, push, offer merge

- [ ] `cd app && pnpm build` (green) → `git push` → smoke on preview → offer merge-to-main (no merge without approval).

---

# PHASE 3 — AI panel (assist-only Drafters)

All five reuse the Drafter framework (`lib/drafters/types.ts` `Drafter<TGround,TDraft>`; `mode: 'assist-only'`), are grounded in real rows, degrade to a deterministic fallback with no `GEMINI_API_KEY`, and `authorize` requires `manages_minister_calendar()`/admin. They **only return suggestions** — the manager clicks the real action (Phase 1/2). Read `lib/drafters/proposals-review.ts` as the assist-only template and `lib/drafters/registry.ts` for wiring.

### Task 15: `diary-conflicts` Drafter

**Files:** Create `app/src/lib/drafters/diary-conflicts.ts`; Modify `registry.ts`.
- [ ] **Step 1:** Config keyed `'diary-conflicts'`. `ground`: load the window's `minister_bookings` (status approved/requested, service role); compute overlaps + zero-gap back-to-backs in code. `fallback`: return the computed conflicts as `{ conflicts: Array<{ aId, bId, summary }> }` (deterministic — Gemini only rephrases). `parse`: tolerate JSON or fall back. `prompt`: "List scheduling conflicts; never invent meetings." Register in `registry.ts`.
- [ ] **Step 2:** `cd app && pnpm build && cd .. && git commit -am "minister-diary: diary-conflicts drafter"`

### Task 16: `diary-merge-suggest` Drafter
**Files:** Create `app/src/lib/drafters/diary-merge-suggest.ts`; Modify `registry.ts`.
- [ ] **Step 1:** Ground on pending+approved; pair candidates by same `engagement_type` + overlapping/adjacent time or shared keyword in purpose. Output `{ pairs: Array<{ aId, bId, why }> }`; deterministic fallback. Register.
- [ ] **Step 2:** `pnpm build` + commit.

### Task 17: `diary-block-suggest` Drafter
**Files:** Create `app/src/lib/drafters/diary-block-suggest.ts`; Modify `registry.ts`.
- [ ] **Step 1:** Ground on a day's approved bookings; cluster ≥3 within a 3-hour span; output `{ blocks: Array<{ label, bookingIds }> }` with a suggested label (e.g. derived from common engagement type); deterministic fallback. Register.
- [ ] **Step 2:** `pnpm build` + commit.

### Task 18: `diary-requester-note` Drafter
**Files:** Create `app/src/lib/drafters/diary-requester-note.ts`; Modify `registry.ts`.
- [ ] **Step 1:** Mirror `proposals-review.ts`. Input `{ bookingId, action }`; ground the booking row; output `{ note: string }` — a polite decline/reschedule message to the requester. Deterministic fallback (template using purpose + action). Register.
- [ ] **Step 2:** `pnpm build` + commit.

### Task 19: `diary-brief` Drafter
**Files:** Create `app/src/lib/drafters/diary-brief.ts`; Modify `registry.ts`.
- [ ] **Step 1:** Input `{ scope: 'day' | 'week', dateIso }`; ground the window's approved bookings; output `{ summary: string }` (plain prose: what's on, gaps, prep). Deterministic fallback (bulleted list of meetings). Register.
- [ ] **Step 2:** `pnpm build` + commit.

### Task 20: Wire the AI panel into the rail
**Files:** Modify `app/src/components/minister/ManagerRail.tsx`.
- [ ] **Step 1:** Add an "✨ AI suggestions" panel. Use `AiDraftButton` (from `components/ui/AiDraftButton.tsx`) per drafter kind; render returned suggestions as cards with an **Apply** affordance that focuses the matching real action (e.g. a merge suggestion's Apply opens the Merge picker prefilled with `aId`/`bId`; a requester-note suggestion fills the decline/change note field). Show `AiDraftNotice` so the "verify" framing matches the rest of the app. Nothing auto-applies.
- [ ] **Step 2:** `cd app && pnpm build`; smoke each suggestion in fallback mode (no Gemini key). `git commit -am "minister-diary: AI suggestions panel"`.

### Task 21: Phase 3 — build, push, offer merge
- [ ] `cd app && pnpm build` (green) → `git push` → smoke → offer merge-to-main (no merge without approval).

---

## Final review (after all phases)
- [ ] Dispatch a final code-reviewer over the whole `feat/minister-diary` branch: verify the safety/privacy invariants (confidential redaction enforced in the view + RLS; AI never mutates the calendar; events RLS scoping; chat DM authored by a real user), build green, and no scope creep.
- [ ] Use superpowers:finishing-a-development-branch.
