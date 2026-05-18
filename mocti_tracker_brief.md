# MOCTI Digital Delivery Tracker and Advocacy Calendar
## Project brief for Claude Code

This file is the full brief for a fresh project. Read it end to end before writing any code. The brief is written in plain English, uses British spelling, and avoids em dashes.

---

## 1. Context

I am Akwasi Appiah Obeng, Manager of Technology and Innovation at the Tony Blair Institute, seconded to the office of Sierra Leone's Minister of Communication, Technology and Innovation, Hon. Salima Bah. With my team (Mariama, Idris, and Hafsatu) I am running a Tech and Innovation programme for the Ministry. The programme is built around four pillars: Fundraising, Partner Coordination, Strategic Communications, and Advocacy.

I have a static HTML prototype of a delivery tracker. It works as a visual reference but it cannot be edited by the team. I am now building two things on the same Supabase project:

1. **A live Digital Delivery Tracker** that the team can edit, covering the pillar workplan, the fundraising pipeline, and a partner network graph.
2. **An Advocacy Calendar** that helps the Advocacy lead plan campaigns around recognised days in digital development, with a built-in alerting system.

The static prototype is in `/reference/digital_delivery_tracker.html` (I will paste it into the repo). Use it as the visual seed. Keep the same dark, sans-serif aesthetic. Do not redesign it.

---

## 2. What we are building

### 2.1 The Delivery Tracker (single page, three sections)

- **Pillar Workplan.** A four-column kanban (one column per pillar). Each card is a workstream with title, owner, status (on track / at risk / blocked / done), due date, and an optional note. Cards are editable inline by admins. Cards can be dragged between status states.
- **Fundraising Pipeline.** A flat table of funder engagements. Columns: funder, track, stage (Mapped, Engaged, Pitched, Committed, Active as a 5-step progress bar), status, lead, next action, updated date. Rows are editable by admins. Mark UNDP and UNIDO with a "TA" badge (technical assistance, not direct funding).
- **Partner Network.** A D3 force-directed graph showing partners, sub-tracks (AI, DPG, DPI), themes, and the four pillars, with the links between them. Clickable nodes open a side panel with details. Filter chips at the top let viewers isolate one node type. Admins can add or remove nodes and links from an edit view.

### 2.2 The Advocacy Calendar (separate page, launched from Pillar 4 in the tracker)

- **12-month rolling calendar view.** Default view: month grid showing recognised days as event markers. Filter to switch to list view, switch to year-at-a-glance, or toggle a layer for principal speech moments (IGF, ECOWAS, future VP and Chief Minister events).
- **Day detail page.** Click any recognised day to open its detail. Shows: date, day name, why it matters, suggested messaging angle, product formats to use (short video, info pack, info bubble, news card), lead time tier, production status, owner, and any related principal moments on or near that date.
- **Upcoming panel.** A "what is coming in the next 21 days" panel pinned to the top of the Advocacy page. Lists each upcoming day with its tier, owner, and production status.
- **Alerts.** In-page banner alerts and a weekly email digest. See section 8 for the alerts logic.

---

## 3. Stack

- **Frontend.** Astro with React islands for the interactive parts (kanban, network graph, calendar).
- **Backend.** Supabase (Postgres + Auth + Edge Functions).
- **Hosting.** Vercel.
- **Email.** Resend (for the weekly digest).
- **Graph library.** D3 v7 for the partner network. The existing prototype already uses D3 force layout. Port that code.
- **Calendar library.** Use FullCalendar or build a custom month grid with date-fns. Default to FullCalendar unless its bundle weight is a problem.
- **Drag and drop for kanban.** dnd-kit.
- **Styling.** Tailwind, with the design tokens from the prototype's CSS variables mapped into the Tailwind config.

This is the same stack I used for the Sovereignty Plane (thesovereigntyplane.report). It is a fresh project, not a fork.

---

## 4. Data model

### Tables

```sql
-- Pillars (seed: 4 rows, do not allow new rows in normal use)
create table pillars (
  id text primary key, -- 'p1', 'p2', 'p3', 'p4'
  num text not null,   -- 'P1' display label
  name text not null,  -- 'Fundraising'
  description text
);

-- Sub-tracks (seed: 3 rows)
create table tracks (
  id text primary key,    -- 't1', 't2', 't3'
  name text not null,     -- 'AI', 'DPG', 'DPI'
  description text
);

-- Themes (the focus areas under tracks, e.g. Digital ID, EdTech)
create table themes (
  id text primary key,
  name text not null,
  description text
);

-- Partners
create table partners (
  id text primary key,
  name text not null,
  is_ta boolean default false,    -- true for UNDP, UNIDO
  status text not null,           -- 'Active', 'Exploratory', 'TA Live', 'TA Scoping', 'Paused'
  stage text,                     -- 'Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'
  lead text,                      -- 'Akwasi', 'TBC', etc
  focus_areas text[],             -- free text array
  note text,
  size_weight int default 24,     -- node size in the network graph
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Links for the network graph (partner ↔ track, partner ↔ theme, theme ↔ track, etc)
create table network_links (
  id uuid primary key default gen_random_uuid(),
  source_id text not null,
  source_type text not null,   -- 'partner' | 'pillar' | 'track' | 'theme'
  target_id text not null,
  target_type text not null,
  created_at timestamptz default now()
);

-- Workstreams (the kanban cards)
create table workstreams (
  id uuid primary key default gen_random_uuid(),
  pillar_id text references pillars(id) on delete restrict,
  title text not null,
  status text not null,        -- 'on_track' | 'at_risk' | 'blocked' | 'done'
  owner text,                  -- 'Akwasi', 'Hafsatu', 'TBC', etc
  due_date date,
  due_label text,              -- for non-date dues like 'ONGOING' or 'INTERNAL'
  note text,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Pipeline engagements (the fundraising table rows)
create table pipeline_engagements (
  id uuid primary key default gen_random_uuid(),
  partner_id text references partners(id) on delete cascade,
  track_or_theme text not null,    -- free text: 'AI', 'EdTech', etc
  stage text not null,             -- 'Mapped' | 'Engaged' | 'Pitched' | 'Committed' | 'Active'
  status text not null,            -- 'Active' | 'Exploratory' | 'TA Live' | 'TA Scoping'
  lead text,
  next_action text,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);

-- Recognised days for the advocacy calendar
create table recognised_days (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  name text not null,
  why_it_matters text,         -- the campaign angle
  messaging_angle text,        -- editable expansion by admins
  product_formats text[],      -- subset of: 'short_video', 'info_pack', 'info_bubble', 'news_card'
  lead_time_tier text not null default 'medium',  -- 'big' | 'medium' | 'small'
  priority text default 'medium',                  -- 'high' | 'medium' | 'low'
  production_status text default 'not_started',    -- 'not_started' | 'in_production' | 'ready' | 'published' | 'skipped'
  owner text,
  source text,                 -- 'UN', 'ITU', 'unofficial', etc
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Principal speech moments (overlay layer on the calendar)
create table principal_moments (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  end_date date,                -- for multi-day events
  principal text not null,      -- 'Minister' | 'VP' | 'Chief Minister' | 'Other'
  event_name text not null,
  location text,
  talking_points_status text default 'not_started',
  related_day_ids uuid[],       -- recognised days that overlap or align
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- User profiles (extends Supabase Auth)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'viewer',  -- 'admin' | 'viewer'
  created_at timestamptz default now()
);

-- Email alert preferences and log
create table alert_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  alert_type text not null,     -- 'weekly_digest' | 'lead_time_warning'
  payload jsonb,
  sent_at timestamptz default now()
);
```

### Row Level Security

- All tables: read access for any authenticated user.
- All tables except `profiles` and `alert_log`: write access only for users with role `admin`.
- `profiles`: a user can read their own row, only admins can write.
- `alert_log`: insert via edge function only, read by admins.

Write a Supabase migration file that creates all tables and the RLS policies above.

---

## 5. Routes

```
/                            → redirects to /tracker
/login                       → magic link login page
/tracker                     → single page with three sections (pillars, pipeline, network)
/advocacy                    → advocacy hub: upcoming panel + entry to calendar
/advocacy/calendar           → 12-month rolling calendar
/advocacy/day/[id]           → day detail page (recognised day)
/advocacy/moment/[id]        → principal moment detail page
/admin                       → admin dashboard (user management, seed data tools)
/api/cron/weekly-digest      → Vercel cron endpoint for the Monday email
```

The tracker and advocacy pages render different controls based on the user's role. Admins see edit affordances (pencil icons, drag handles, "+ add" buttons). Viewers see read-only.

---

## 6. Auth and roles

- Supabase Auth with magic link only. No passwords.
- Two roles: `admin` and `viewer`.
- Initial users (seed these into `profiles` after the relevant auth.users rows exist):
  - Akwasi Appiah Obeng — admin
  - Hafsatu Cole — admin (I will confirm the surname)
  - Hon. Salima Bah — viewer
  - Mariama [surname TBC] — viewer
- New users self-register via magic link but default to `viewer`. Only an admin can elevate them.

For the first build, hard-code the four email addresses in a `seed.sql` placeholder so I can fill them in. Do not put the addresses in this brief.

---

## 7. Design system

Carry over from the prototype. Map these to Tailwind tokens:

```
bg          #0a0c10
surface     #13161c
surface-2   #1a1e26
surface-3   #20252e
border      #252a33
border-soft #1d2129
text        #ebe9e3
text-2      #b8bbc1
muted       #6e747e
dim         #464a52
accent      #f5b800     (electric amber)
green       #4ec97a     (status: on track)
amber       #f5b800     (status: at risk)
red         #e8645d     (status: blocked)
blue        #5db7e8     (status: done, also for tracks)
```

Typography:
- Display and body: **Manrope** (weights 300, 400, 500, 600, 700, 800)
- Mono and labels: **JetBrains Mono** (400, 500, 600)
- All-caps labels use JetBrains Mono with letter-spacing 0.10em and font-size 10.5px

Other rules:
- Status pills, kicker labels, and meta info use JetBrains Mono.
- Headlines use Manrope at -0.015em to -0.025em tracking.
- Coloured left border on cards (2px) matches their status.
- Borders are 1px solid `border`. Avoid drop shadows except on the network graph nodes (subtle accent glow on active node).

The static prototype HTML already encodes these decisions in CSS. Read it once and translate to Tailwind classes.

---

## 8. Alerts system

### In-page alerts

On `/advocacy` and `/tracker`, an "Upcoming" panel shows items in the next 21 days. Each item displays:
- Date and day name (or principal moment name)
- Days remaining
- Lead time tier
- Production status
- Owner
- A coloured indicator: green if status is `ready` or `published`, amber if `in_production`, red if `not_started` and within the lead time window for its tier.

### Email digest

A weekly email sent every Monday at 07:00 Africa/Freetown (07:00 UTC, since Freetown is UTC+0).

Content of the email:
- Subject: `MOCTI Advocacy Week of [date]`
- Body:
  1. List of recognised days falling in the next 14 days, with tier and recommended formats.
  2. Any principal moments in the next 21 days.
  3. Workstreams flagged at risk or blocked across the four pillars (read from `workstreams`).
  4. A link to the tracker and calendar.

Sent to all users with role `admin`. Viewers can opt in via a setting on `/admin` (out of scope for v1, default off).

### Lead time logic

```
big tier:    alert 21 days out, then 14, then 7, then 3, then on the day
medium tier: alert 14 days out, then 7, then 3, then on the day
small tier:  alert 7 days out, then 3, then on the day
```

The alert state is computed on the fly from `date - today` and `lead_time_tier`. No need to store alert states in the database. The `alert_log` table only records that an email was sent, for debugging.

Implementation: a Vercel cron job hits `/api/cron/weekly-digest` every Monday at 07:00 UTC. The endpoint queries Supabase for the relevant rows, composes the email through Resend, sends to each admin user, and writes a row to `alert_log`.

---

## 9. Seed data

### 9.1 Pillars

| id | num | name |
|----|-----|------|
| p1 | P1 | Fundraising |
| p2 | P2 | Partner Coordination |
| p3 | P3 | Strategic Comms |
| p4 | P4 | Advocacy |

### 9.2 Tracks

| id | name |
|----|------|
| t1 | AI |
| t2 | DPG |
| t3 | DPI |

### 9.3 Themes

| id | name |
|----|------|
| th1 | Financial Inclusion |
| th2 | Digital ID |
| th3 | Data Exchange |
| th4 | Digital Skills |
| th5 | Youth Employment |
| th6 | Digital Access |
| th7 | EdTech |
| th8 | Digital Economy |
| th9 | Digital Justice |

### 9.4 Partners

| id | name | is_ta | status | stage | lead | focus_areas | size_weight |
|----|------|-------|--------|-------|------|-------------|-------------|
| pa1 | Gates Foundation | false | Active | Active | Akwasi | AI, Financial Inclusion, Digital ID, DPI, Data Exchange | 32 |
| pa2 | Mastercard Foundation | false | Active | Engaged | TBC | Digital Skills, Youth Employment, Digital Access and Connectivity, EdTech, Digital Economy and Innovation | 30 |
| pa3 | UNDP | true | TA Live | Active | Akwasi | Fundraising, Advocacy | 22 |
| pa4 | UNIDO | true | TA Scoping | Engaged | TBC | AI | 22 |
| pa5 | World Bank | false | Active | Active | TBC | DPI, DPG | 30 |
| pa6 | UNICEF | false | Active | Engaged | TBC | EdTech, Digital Skills | 24 |

### 9.5 Network links

Read these from the existing prototype source. They are already encoded in the D3 data block. Migrate them verbatim into the `network_links` table.

### 9.6 Workstreams

17 rows. Read these from the prototype's kanban section. Copy title, owner, status, and due exactly. For "INTERNAL" and "ONGOING" use `due_label` instead of `due_date`. Set `due_date` to the parsed ISO date for the rest.

Example mapping for one row:
```
title: 'IGF talking points (Minister, VP, CM)'
pillar_id: 'p4'
owner: 'Hafsatu'
status: 'on_track'
due_date: '2026-05-20'
due_label: null
```

### 9.7 Pipeline engagements

11 rows. Read these from the prototype's pipeline table. Same logic as workstreams.

### 9.8 Recognised days

These are the 34 days for the 12 months from 17 May 2026 to 3 May 2027. Note that 17 May 2026 is the day before today (18 May 2026) so the live window effectively starts at 21 May 2026.

Seed all of these into `recognised_days`. The "Best fit / campaign angle" column becomes `why_it_matters`. Set `messaging_angle` to null initially so admins can fill it in. Set defaults for `product_formats`, `lead_time_tier`, and `priority` per the table below. Sources are UN, ITU, or unofficial.

| Date | Name | Why it matters | Tier | Priority | Default formats |
|------|------|----------------|------|----------|-----------------|
| 2026-05-17 | World Telecommunication and Information Society Day | Internet access, connectivity, resilient digital infrastructure, digital inclusion | big | high | short_video, info_pack, info_bubble, news_card |
| 2026-05-21 | Global Accessibility Awareness Day | Digital accessibility, inclusive design, disability justice online | big | high | short_video, info_pack, news_card |
| 2026-06-18 | International Day for Countering Hate Speech | Online hate, platform accountability, discrimination, digital civic safety | big | high | info_pack, info_bubble, news_card |
| 2026-07-15 | World Youth Skills Day | Youth digital skills, AI skills, fair access to future work | medium | high | short_video, info_bubble |
| 2026-07-18 | Nelson Mandela International Day | Social justice, human rights, anti-racism, civic action | medium | medium | news_card |
| 2026-08-12 | International Youth Day | Youth participation, digital citizenship, youth-led governance | medium | medium | short_video, news_card |
| 2026-09-08 | International Literacy Day | Digital literacy, media literacy, information inequality | medium | medium | info_pack, news_card |
| 2026-09-15 | International Day of Democracy | Digital democracy, civic tech, online participation, disinformation | big | high | info_pack, info_bubble, short_video |
| 2026-09-16 | International Day of Science, Technology and Innovation for the South | Technology equity, Global South innovation, fair access to knowledge | medium | medium | info_pack, news_card |
| 2026-09-28 | International Day for Universal Access to Information | Access to information, transparency, open government, digital public records | big | high | info_pack, short_video |
| 2026-10-11 | International Day of the Girl | Gender digital divide, girls in tech, safe and meaningful access to technology | medium | medium | short_video, info_bubble |
| 2026-10-14 | World Standards Day | Digital standards, interoperability, AI and tech governance, trusted systems | big | high | info_pack |
| 2026-10-21 | Global Encryption Day | Privacy, encryption, secure communications, human rights online | big | high | info_pack, info_bubble |
| 2026-10-24 | World Development Information Day | ICT for development, public information, youth awareness, development justice | small | medium | news_card |
| 2026-10-29 | International Internet Day | Internet history, access, digital rights, widely observed not a UN day | small | low | news_card |
| 2026-11-10 | World Science Day for Peace and Development | Responsible technology, public debate on emerging science, science justice | medium | medium | info_pack, news_card |
| 2026-11-25 | International Day for the Elimination of Violence against Women | Online gender-based violence, digital abuse, platform accountability | big | high | info_pack, short_video |
| 2026-11-30 | Computer Security Day | Cybersecurity awareness, data protection habits, safer digital communities | small | medium | info_bubble, news_card |
| 2026-12-03 | International Day of Persons with Disabilities | Digital accessibility, assistive technology, inclusive public services | medium | medium | short_video, info_pack |
| 2026-12-10 | Human Rights Day | Digital rights, privacy, freedom of expression, online civic space | big | high | info_pack, short_video |
| 2027-01-24 | International Day of Education | Digital education, equitable EdTech, connectivity for learners | medium | medium | info_pack, news_card |
| 2027-01-28 | Data Protection Day | Privacy, data governance, AI governance, personal data rights | big | high | info_pack, info_bubble |
| 2027-02-09 | Safer Internet Day | Online safety, cyberbullying, children's rights online, digital identity | big | high | short_video, info_pack |
| 2027-02-11 | International Day of Women and Girls in Science | Gender equality in STEM, women in technology, inclusive innovation | medium | medium | short_video, news_card |
| 2027-02-13 | World Radio Day | Access to information, community media, public-interest communication, AI and media | small | medium | news_card |
| 2027-02-20 | World Day of Social Justice | Inequality, labour rights, fair digital economy, platform work justice | medium | high | info_pack |
| 2027-03-04 | World Engineering Day for Sustainable Development | Responsible engineering, inclusive infrastructure, technology for public good | small | low | news_card |
| 2027-03-08 | International Women's Day | Gender justice, online safety, women's digital leadership | big | high | short_video, info_pack |
| 2027-03-12 | World Day Against Cyber Censorship | Internet freedom, anti-censorship, circumvention, digital repression | big | high | info_pack, info_bubble |
| 2027-03-21 | International Day for the Elimination of Racial Discrimination | Online racism, algorithmic discrimination, hate speech, digital civil rights | medium | medium | info_pack, news_card |
| 2027-04-02 | International Fact-Checking Day | Misinformation, disinformation, media literacy, information integrity | medium | medium | short_video, info_bubble |
| 2027-04-21 | World Creativity and Innovation Day | Responsible innovation, inclusive tech, technology for sustainable development | small | low | news_card |
| 2027-04-22 | International Girls in ICT Day | Girls in tech, gender digital divide, ICT careers | medium | medium | short_video, info_bubble |
| 2027-05-03 | World Press Freedom Day | Digital journalism, online attacks on journalists, censorship, freedom of expression | big | high | info_pack, short_video |

Mark these as "anchor days for digital governance and digital justice" with `priority = 'high'`: 17 May, 21 May, 18 June, 28 September, 14 October, 21 October, 25 November, 28 January, 9 February, 12 March, 3 May. (Already reflected above.)

### 9.9 Principal moments (initial)

| Date | End | Principal | Event | Location | Notes |
|------|-----|-----------|-------|----------|-------|
| 2026-05-21 | 2026-05-22 | Minister | Internet Governance Forum | Freetown | Minister Salima Bah speech. Talking points draft due 20 May. Overlaps with Global Accessibility Awareness Day. |
| 2026-05-21 | 2026-05-22 | VP | Internet Governance Forum | Freetown | Vice President speech. Talking points draft due 20 May. |
| 2026-05-21 | 2026-05-22 | Chief Minister | Internet Governance Forum | Freetown | Chief Minister speech. Talking points draft due 20 May. |
| TBC | TBC | Other | ECOWAS Convening | TBC | Target moment for the Digital Justice proposal. Joint with Hon. Chernor Bah (Ministry of Information). |

---

## 10. Build sequence

Work in this order. Each step is a working slice, not a layer.

**Step 1. Repo and stack.** Set up Astro, Tailwind, Supabase client, Vercel project. Push the design tokens into the Tailwind config. Add Manrope and JetBrains Mono. Confirm the dev server runs and a blank `/tracker` page loads with the right background colour and fonts.

**Step 2. Schema and seed.** Write the migration file with all 11 tables and RLS policies. Write a seed script that loads pillars, tracks, themes, partners, workstreams, pipeline engagements, network links, recognised days, and principal moments. Verify the data is in Supabase.

**Step 3. Auth.** Implement magic link login. Build the `/login` page. Build a small layout component that gates the app and reads the user's role. Hard-code the four admin and viewer emails into the seed for now.

**Step 4. Tracker read-only.** Port the prototype's three sections to live data. Kanban renders from `workstreams`. Pipeline renders from `pipeline_engagements`. Network renders from `partners`, `tracks`, `themes`, `pillars`, and `network_links`. No editing yet. Match the prototype's look exactly.

**Step 5. Tracker editing.** Add inline edit modals for admins. Kanban cards: click pencil to open edit modal, drag to reorder and change status. Pipeline rows: click to edit. Network: a separate `/admin/network` view to add nodes and links (the graph itself stays read-only on `/tracker`).

**Step 6. Advocacy calendar read-only.** Build `/advocacy/calendar` with FullCalendar or a custom grid. Render recognised days as events. Add the principal moments overlay as a toggleable layer. Build `/advocacy/day/[id]` for the day detail page.

**Step 7. Advocacy editing.** Admins can edit `messaging_angle`, `product_formats`, `lead_time_tier`, `production_status`, and `owner` on each day. They can add new days, add principal moments, and link days to moments.

**Step 8. Upcoming panel and in-page alerts.** Build the panel that lists upcoming items in the next 21 days. Compute the alert state on the fly.

**Step 9. Email digest.** Build the Vercel cron endpoint, the email template, and the Resend integration. Set the schedule to Monday 07:00 UTC. Test by triggering manually first.

**Step 10. Polish.** Loading states, empty states, mobile breakpoints, basic error handling. The mobile breakpoint behaviour is already encoded in the prototype's media queries. Port it.

---

## 11. Decisions still open

These are the things I have not closed on. Make a sensible default and flag it clearly in code comments so I can find them later.

- Mariama and Hafsatu's full email addresses.
- Whether the Minister gets the weekly digest by default.
- The precise ECOWAS convening date.
- The full thematic list under Digital Justice (currently a single theme; will become a set).
- A working name and slug for the project. My placeholder is `mocti-delivery`. Suggest a better one if you have it.
- Custom domain. Default to a Vercel subdomain for v1.

---

## 12. Out of scope for v1

Do not build any of these until I explicitly ask.

- Slack or WhatsApp integration.
- A public-facing version of the tracker or calendar.
- Comments and discussion threads on workstreams.
- A dedicated audit log UI (Supabase has this server-side).
- Notification preferences UI for viewers.
- Mobile app.
- The actual content products (Three-Year Look-Back, Forward Plan, UNDP/ECOWAS proposal). These remain Word and HTML deliverables outside this app.
- The Innovation and Entrepreneurship Advisory Council assessment.

---

## 13. How to interact with me

I will be reviewing your work in chunks. Default to writing well-named, focused commits and pushing after each step in section 10. After step 4 (tracker read-only), pause and ask me to review before moving to editing. Same after step 6 (advocacy read-only) before editing.

When you hit a decision that is not covered by this brief, make the call, leave a comment that starts with `// DECISION:` explaining what you chose and why, and keep moving. Do not block on me unless the decision changes the data model or the auth model.

Keep all responses in plain English. No em dashes. British spelling. No buzzwords.

---

End of brief.
