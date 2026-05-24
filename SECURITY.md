# Security

This document is the project's threat model + incident response runbook.
If you're reading it because something's gone wrong, jump straight to
[**Incident response**](#incident-response).

**Security contact:** appiahk4@gmail.com.

If you've found a vulnerability, please report it privately to the
address above instead of opening a public GitHub issue.

---

## What this app holds

The MOCTI Digital Delivery Tracker stores:

- **Public sector programme data** — workstreams, activities, partners,
  funding pipeline, advocacy calendar, comms messaging. Sensitive in
  context (financial commitments, partner relationships) but not
  regulated data.
- **Personal data** — staff names, ministry emails, role assignments,
  workstream memberships, audit-log entries. Not financial accounts,
  not health, not credentials beyond Supabase's own auth tokens.
- **Chat history** — DMs and channel messages between allowlisted
  staff. Treated as confidential but not classified.

There is **no payment data, no PII for end-citizens, no health data,
and no classified material**. Threat tier: medium.

---

## Trust boundaries

```
  +----------------+      magic link / TOTP / OAuth      +-------------------+
  |   Browser      | <----------------------------------> |  Supabase Auth    |
  |  (allowlisted) |                                      +-------------------+
  +--------+-------+
           |
           |   PostgREST + Realtime (RLS-gated, JWT)
           v
  +----------------+      service-role only (no client) +-------------------+
  |  Supabase DB   | <------------------------------------|  Vercel /api/*   |
  |  (Postgres +   |                                      |  (server routes) |
  |   RLS)         |                                      +---------+---------+
  +----------------+                                                |
                                                                    |
                          +------------------+                      |
                          |  Resend          |  (SMTP API key)     |
                          |  (email)         | <--------------------+
                          +------------------+                      |
                                                                    |
                          +------------------+                      |
                          |  Gemini          |  (API key)          |
                          |  (LLM drafting)  | <--------------------+
                          +------------------+                      |
                                                                    |
                          +------------------+                      |
                          |  Google Drive    |  (per-user OAuth)   |
                          |  (folders/docs)  | <--------------------+
                          +------------------+
```

### Identity & roles
- **Allowlist gate:** `public.allowed_emails` controls who can hold a
  profile. Anyone signing in without a matching row gets denied and
  signed out by AuthGate.
- **Roles:** `viewer` (default) and `admin`. Role checks live in both
  AuthGate (UI gates) and in each `/api/*` route (server-side).
- **Auth methods:** magic link (10-min TTL) and Google OAuth.
- **Step-up MFA:** any user with a verified TOTP factor is forced to
  AAL2 before reaching any protected page. Admins additionally MUST
  have a TOTP factor — without one, AuthGate redirects to `/account`
  with a banner asking them to enrol.

### Data access
- **RLS-first.** Every public table has Row-Level Security enabled.
  Default-deny; explicit policies grant viewers and admins what they
  need.
- **Service-role usage is server-only.** `lib/supabase-admin.ts` reads
  `SUPABASE_SERVICE_ROLE_KEY` from `import.meta.env` (a non-public env
  var) and is only ever imported from `src/pages/api/*` files. The
  browser bundle never sees the key.
- **Definer functions are deliberately limited.**
  - Trigger functions (`chat_add_profile_to_all_hands`,
    `chat_sync_workstream_membership_ins/del`, `write_audit_log`) are
    `SECURITY DEFINER` so they can bypass RLS to maintain invariants,
    but their `EXECUTE` privilege has been revoked from `anon` and
    `authenticated` so they're not callable through `/rest/v1/rpc/*`.
  - Helper definers (`is_chat_channel_member`,
    `is_channel_member_for_message`, `mark_channel_read`, `start_dm`)
    remain `EXECUTE`-able by `authenticated` because the chat client
    calls them. They are deliberately narrow: each one either checks
    `auth.uid()` first or only modifies the caller's own row.

### API surface
- 4 active POST routes: `/api/chat/notify`, `/api/notify-assignee`,
  `/api/drive/create-folder`, `/api/cron/weekly-digest`. 1 active GET
  route: `/api/calendar.ics`.
- **All authenticated routes require a Bearer JWT** and re-verify the
  caller with `supabase.auth.getUser()` before touching anything.
- **The cron route requires a `CRON_SECRET` header**, set by Vercel's
  scheduler. Without it the route returns 401.
- **Rate limiting** lives in `lib/rate-limit.ts` and is enforced at
  the top of every API route via a per-IP token bucket stored in
  `public.api_rate_limits`. Default budgets:
    - `chat-notify`        — 60 / min
    - `notify-assignee`    — 20 / min
    - `drive-create-folder`— 10 / min
    - `calendar-ics`       — 30 / min
    - `cron/weekly-digest` — gate is `CRON_SECRET`, no IP limit needed

### Transport
- HTTPS-only (Vercel + Let's Encrypt). HSTS enforced at the edge.
- Strict Content-Security-Policy on every HTML response:
  `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src
  'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self'
  https://fonts.gstatic.com; img-src 'self' data: https:; connect-src
  'self' https://*.supabase.co wss://*.supabase.co; frame-ancestors
  'none'; base-uri 'self'; form-action 'self'; object-src 'none'`.

### Audit & observability
- `public.audit_log` captures changes to sensitive tables via
  triggers. Visible to admins at `/admin/audit`.
- `public.alert_log` records when the notify endpoints fire.
- No centralised SIEM / alerting today. Anomaly detection is manual
  via the audit viewer.

---

## Threats and how we address them

| Threat | Likelihood | Mitigation |
|---|---|---|
| Stolen / phished magic link | Medium | 10-min link TTL; TOTP step-up required for admins; one-time-use enforced by Supabase |
| Leaked session token in browser | Medium | Tokens scoped to publishable key + per-user JWT; sign-out from any tab revokes; `/admin/audit` shows recent admin actions |
| Compromised service role key | Low | Server-only, never in client bundle, rotatable via Supabase dashboard. If suspected: rotate → invalidate all sessions → review `audit_log` for the past 14 days |
| Compromised admin account | Low-Med | MFA required for admins; audit-log triggers on sensitive tables; rate limits cap blast radius |
| RLS bypass via direct PostgREST | Low | Every table has RLS enabled; advisor runs weekly; `service_role` REST endpoint is disabled in Supabase dashboard |
| SECURITY DEFINER abuse | Low | Trigger functions: `REVOKE EXECUTE` from all PUBLIC roles. Helpers: narrow scope + `auth.uid()` checks. `search_path` pinned on all definers |
| Mass enumeration of users / chat | Low-Med | Rate limiter; allowlist gating means there's no public sign-up; emails not exposed in REST responses |
| Email spoofing of the @trackerdelivery.delivery domain | Medium | DMARC + SPF + DKIM published. DMARC policy currently `p=none` — moving to `p=quarantine` is on the roadmap |
| Phishing of users via fake magic link | Medium | Magic link emails sent from a verified Resend domain (DKIM-signed). Users trained via `/welcome` flow to expect emails only from `@trackerdelivery.delivery` |
| Supply-chain compromise (npm) | Medium | Dependabot weekly scans; `pnpm-lock.yaml` pinned; no dev deps shipped to the runtime bundle |
| Compromised Resend / Gemini / Google API keys | Low | Server-only env vars on Vercel; rotation runbook below; minimum-scope keys (Drive: per-user OAuth, not service account) |
| DoS via API flood | Medium | Per-IP rate limiter on every route; Vercel's edge auto-mitigates volumetric attacks |
| XSS via chat messages | Low | All message bodies rendered as text (no `dangerouslySetInnerHTML`); mention markers parsed into typed segments |
| CSRF on API routes | Low | All routes require a Bearer JWT in the `Authorization` header — cross-origin browser forms can't set that |

### Accepted risks (tracked but not mitigated today)
- No formal pentest yet.
- No SIEM / log aggregation.
- DMARC at `p=none` (won't reject spoofed mail at receiving servers).
- MFA enrolment is enforced on admins only, not viewers.
- No automated dependency vuln scanning in CI (Dependabot opens PRs,
  but there's no CI gate that fails the build on a critical CVE yet).

---

## Incident response

If you suspect anything below, work the runbook in order. Each step is
isolated — running the wrong one won't make things worse.

### Triage

1. **Capture evidence first.** Take a screenshot of whatever tipped
   you off. Open `/admin/audit` and screenshot the last 50 entries —
   the trigger captures every change to sensitive tables.
2. **Decide the blast radius.** Use the table below to pick a runbook.

| If you suspect... | Run... |
|---|---|
| One user's account is compromised | [A. Revoke a user's sessions](#a-revoke-a-users-sessions) |
| The service role key has leaked | [B. Rotate the service role key](#b-rotate-the-service-role-key) |
| An API key (Resend / Gemini) has leaked | [C. Rotate a third-party API key](#c-rotate-a-third-party-api-key) |
| Something was deleted that shouldn't have been | [D. Recover from `audit_log`](#d-recover-from-audit_log) |
| The whole DB has been tampered with | [E. Restore from Supabase backup](#e-restore-from-supabase-backup) |

### A. Revoke a user's sessions

1. Supabase Dashboard → Authentication → Users → find the user → "Sign
   out user" (revokes refresh tokens).
2. If they had a TOTP factor that may have leaked: Authentication →
   Users → user → MFA tab → "Unenrol" the factor. They'll be forced to
   re-enrol next sign-in.
3. If the account looks fully compromised, remove their row from
   `public.allowed_emails` to lock them out entirely until you've
   confirmed they're back in control of the email inbox.
4. Review `audit_log` for actions taken in the past 24 h by that
   `actor_id` and reverse anything malicious.

### B. Rotate the service role key

The service role key bypasses RLS, so a leak is the worst case. Steps:

1. Supabase Dashboard → Project Settings → API → "Service Role Secret"
   → "Reset". Copy the new value.
2. Vercel Dashboard → Project → Settings → Environment Variables →
   `SUPABASE_SERVICE_ROLE_KEY` → remove and re-add with the new value.
3. Trigger a redeploy (Vercel → Deployments → latest → "Redeploy") so
   the new key takes effect.
4. Audit log review: any row in `audit_log` between the suspected
   leak time and now where `actor_id` is null may have come through
   the service role. Cross-check against expected admin actions.

### C. Rotate a third-party API key

1. **Resend** — Resend Dashboard → API Keys → revoke the leaked key,
   issue a new one. Update Vercel env `RESEND_API_KEY`. Redeploy.
2. **Gemini** — Google AI Studio → API Keys → revoke + new. Update
   Vercel env `GEMINI_API_KEY`. Redeploy.
3. **Google OAuth Client Secret** — Google Cloud Console → APIs &
   Services → Credentials → OAuth 2.0 Client → "Reset secret". Update
   the secret in Supabase Dashboard → Authentication → Providers →
   Google → Client Secret. No Vercel redeploy needed.
4. **Supabase publishable key** — `PUBLIC_SUPABASE_PUBLISHABLE_KEY` is
   safe to expose by design, but if you've rotated for hygiene: update
   Vercel env and redeploy. Note: rotating this invalidates all
   in-flight client sessions; users will be redirected to sign-in.

### D. Recover from `audit_log`

Every change to sensitive tables logs `(actor_id, action, table_name,
record_id, old_data, new_data, occurred_at)`. To revert a destructive
change:

1. Find the offending row in `audit_log` (filter by `action='DELETE'`
   or `action='UPDATE'`, narrow by `table_name` and time).
2. `old_data` is the pre-change snapshot. Re-insert / re-update from
   that JSON using a one-off SQL query via the Supabase SQL editor.
3. Document what you reverted in a follow-up note appended to the
   audit log via the `note` column (or, if absent, a new entry).

### E. Restore from Supabase backup

Supabase keeps automatic daily backups (7-day rolling). To roll back:

1. Supabase Dashboard → Database → Backups → pick a timestamp.
2. "Restore" creates a new project URL. Update Vercel env
   `PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` +
   `PUBLIC_SUPABASE_PUBLISHABLE_KEY` to match.
3. Redeploy.
4. Update the auth redirect allowlist in the new project to include
   `https://trackerdelivery.delivery`.
5. Run the most recent migration against the restored DB if any
   schema changes have landed since the backup snapshot.

> Backup-as-recovery is destructive to anything that landed after the
> snapshot. Use only when targeted recovery (D) won't work.

### Post-incident

Within 48 h:

1. Write a short post-mortem in a new file under `docs/incidents/`.
2. Identify one preventive control to add (better rate limit, alert,
   extra audit field, etc.) and open a follow-up issue.
3. If user data was exposed, notify the affected users via email
   with what happened, what was exposed, and what you're doing about
   it. Keep it concrete and direct.

---

## Hardening roadmap

Sorted by leverage, highest first.

1. **CI dep-vuln gate** — fail the build on `pnpm audit --prod --audit-level=high`.
2. **DMARC `p=quarantine`** — move from `p=none` once we've watched
   the DMARC reports for 30 days with no false positives.
3. **Centralised alerting** — daily Slack/email digest of:
   - failed sign-ins for an allowlisted email
   - audit-log entries where `actor_id` is null
   - rate-limit hits over a threshold
4. **Third-party pentest** — once dep-vuln gate and alerting are in.
5. **SOC 2 readiness** — only relevant if the ministry adopts SaaS
   procurement standards that require it.

---

## Reporting a vulnerability

Email **appiahk4@gmail.com** with:
- a short title
- reproduction steps
- impact you observed
- the timestamp

Please don't open a public GitHub issue for security reports. We aim
to acknowledge within 48 h and ship a fix within 14 days, faster if
the impact is high.
