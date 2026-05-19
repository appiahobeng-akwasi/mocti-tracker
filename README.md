# MOCTI Digital Delivery Tracker and Advocacy Calendar

A live delivery tracker and advocacy calendar for the Sierra Leone Ministry of Communication, Technology and Innovation (MoCTI) Tech and Innovation programme.

Built and maintained by Akwasi Appiah Obeng (Tony Blair Institute, seconded to the office of Hon. Salima Bah, Minister of Communication, Technology and Innovation).

## What's here

- **`app/`** — the Astro application (frontend, Supabase client, weekly digest endpoint).
- **`:reference/digital_delivery_tracker.html`** — the original static prototype. Visual seed for the tracker. Read-only history; do not edit.
- **`mocti_tracker_brief.md`** — the project brief.

## What this is

The application has two products on the same Supabase project:

1. **Delivery Tracker** (`/tracker`). A single page with three sections: a four-column pillar kanban, a fundraising pipeline table, and a partner network graph (D3 force layout). Editable inline by admins.
2. **Advocacy Calendar** (`/advocacy`). A 12-month rolling calendar of recognised days for digital development, with a 21-day upcoming panel, principal speech moments overlay, and a weekly Monday email digest to admins.

## Stack

- Astro 6 (output: server) with React 19 islands
- Supabase (Postgres, Auth, RLS)
- Vercel hosting + Vercel Cron
- Resend (weekly email digest)
- D3 v7, @dnd-kit, FullCalendar, date-fns
- Tailwind v4 with custom design tokens

## Local development

```sh
cd app
pnpm install
cp .env.example .env.local       # then fill it in
pnpm dev                          # http://localhost:4321
```

You need at minimum `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The full list is in [.env.example](app/.env.example).

To exercise the weekly digest endpoint locally:

```sh
curl http://localhost:4321/api/cron/weekly-digest
```

With no `RESEND_API_KEY` set, this returns a dry-run JSON containing the composed email. Set `RESEND_API_KEY` and at least one `profiles.role = 'admin'` row to actually send.

## Deployment runbook

This is the order to bring up a fresh deployment.

### 1. Resend

- Create an account at resend.com.
- For production, verify a domain (e.g. mocti.gov.sl) and pick an outbound address such as `tracker@mocti.gov.sl`.
- For first-pass sandbox use, the default `onboarding@resend.dev` works but can only send mail to the Resend account holder's inbox.
- Copy the API key. It goes into `RESEND_API_KEY`.

### 2. Vercel project

- Connect this GitHub repo to a new Vercel project. Vercel will auto-detect Astro.
- The project root is `app/`. Set the Root Directory to `app` in Vercel's project settings.
- `app/vercel.json` already registers the Monday 07:00 UTC cron.

### 3. Vercel environment variables

Set these on the Vercel project (Settings → Environment Variables):

| Variable | Value |
| --- | --- |
| `PUBLIC_SUPABASE_URL` | `https://oijfuzxtewsszbuehojo.supabase.co` |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_...` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side only |
| `PUBLIC_SITE_URL` | The Vercel deployment URL (used in email links) |
| `RESEND_API_KEY` | From step 1 |
| `RESEND_FROM_EMAIL` | Verified sender on Resend |
| `CRON_SECRET` | Generate one; Vercel will inject it as `Authorization: Bearer …` on cron calls |

### 4. Supabase Auth URLs

Add the Vercel URL to the Authentication → URL Configuration page:

- Site URL: `https://<your-vercel-url>`
- Redirect URLs (allow list): `https://<your-vercel-url>/auth/callback`

Without this, the magic link will bounce users to localhost.

### 5. Verify

After the first deploy:

- Visit the deployed URL. Public landing should render.
- Sign in with a magic link.
- Open `/tracker` and `/advocacy`.
- Trigger the cron manually:

  ```sh
  curl -H "Authorization: Bearer <CRON_SECRET>" \
    https://<your-vercel-url>/api/cron/weekly-digest
  ```

  Expected response is JSON with `ok: true` and a list of `sentTo` emails. Each admin profile should receive the digest.

## Conventions

- British spelling. Plain English. No em dashes.
- When a decision is not in the brief, the code makes the call and tags the line with `// DECISION:` so it can be found later.
- Magic link auth only. Two roles: `admin` and `viewer`.
- Edit affordances are gated behind `useAuth().role === 'admin'`. Viewers see the same shell, read-only.

## Status

All ten steps of the brief's section 10 build sequence are shipped. The app is ready to deploy.
