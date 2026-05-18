# MOCTI Digital Delivery Tracker and Advocacy Calendar

A live delivery tracker and advocacy calendar for the Sierra Leone Ministry of Communication, Technology and Innovation (MoCTI) Tech and Innovation programme.

Built and maintained by Akwasi Appiah Obeng (Tony Blair Institute, seconded to the office of Hon. Salima Bah, Minister of Communication, Technology and Innovation).

## What's here

- **`app/`** — the Astro application (frontend, Supabase client, edge functions, email digest).
- **`:reference/digital_delivery_tracker.html`** — the original static prototype. Visual seed for the tracker. Do not edit; it is read-only history.
- **`mocti_tracker_brief.md`** — the project brief.

## What this is

The application has two products on the same Supabase project:

1. **Delivery Tracker** (`/tracker`). A single page with three sections: a four-column pillar kanban, a fundraising pipeline table, and a partner network graph (D3 force layout). Editable inline by admins.
2. **Advocacy Calendar** (`/advocacy`). A 12-month rolling calendar of recognised days for digital development, with a 21-day upcoming panel, principal speech moments overlay, and a weekly Monday email digest to admins.

## Stack

- Astro with React islands
- Supabase (Postgres, Auth, Edge Functions)
- Vercel hosting
- Resend (weekly email digest)
- D3 v7, dnd-kit, FullCalendar, date-fns
- Tailwind, with design tokens carried over from the prototype

## Local development

Once Step 1 is complete:

```sh
cd app
pnpm install
pnpm dev
```

Environment variables live in `app/.env.local` (gitignored). A template lives at `app/.env.example`.

## Conventions

- British spelling. Plain English. No em dashes.
- When a decision is not in the brief, the code makes the call and tags the line with `// DECISION:` so it can be found later.
- Magic link auth only. Two roles: `admin` and `viewer`.

## Status

In active build. See `mocti_tracker_brief.md` section 10 for the build sequence.
