import { supabaseAdmin } from './supabase-admin';

/*
  Thin wrapper around the consume_rate_limit() Postgres function. Each
  API route calls this at the top with a route-specific key (typically
  "<route>:<ip>") plus the budget. The function returns false when the
  caller exceeds the budget for the current window — the route should
  then respond with 429.

  Using Postgres for the counter avoids adding Upstash/Vercel KV as a
  new vendor. Volume is tiny (chat / DM-notify / cron) so the cost is
  negligible. Janitor (gc_rate_limits) runs from the weekly digest
  cron to keep the table small.
*/

export interface RateLimitOptions {
  /* Stable key — usually "<route>:<ip>" or "<route>:<userId>" */
  key: string;
  /* Rolling window in seconds. Default: 60 (one-minute bucket). */
  windowSecs?: number;
  /* Max hits allowed within the window. Default: 60. */
  maxHits?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /* Retry-After hint (seconds). Caller should put it in the 429 response. */
  retryAfter: number;
}

export async function consumeRateLimit({
  key,
  windowSecs = 60,
  maxHits = 60,
}: RateLimitOptions): Promise<RateLimitResult> {
  const { data, error } = await supabaseAdmin.rpc('consume_rate_limit', {
    p_key: key,
    p_window_secs: windowSecs,
    p_max_hits: maxHits,
  });

  if (error) {
    // Fail open: if the rate-limit infra is broken, don't take the API down
    // with it. Log loudly and let the request through.
    console.error('[rate-limit] consume_rate_limit failed', error);
    return { allowed: true, retryAfter: 0 };
  }

  return {
    allowed: data === true,
    retryAfter: windowSecs,
  };
}

/*
  Derive a stable IP from the request, preferring Vercel's
  x-forwarded-for over x-real-ip. Falls back to a constant so the
  bucket still works (just less per-attacker granular) when no header
  is present.
*/
export function ipFromRequest(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    // x-forwarded-for can be a comma-separated list; the client is the first.
    return xff.split(',')[0]?.trim() || 'unknown';
  }
  const xri = request.headers.get('x-real-ip');
  if (xri) return xri.trim();
  return 'unknown';
}

/*
  Convenience wrapper for API routes. Returns a 429 Response if the
  caller is over budget; null otherwise (call the route).
*/
export async function rateLimitOrReject(
  request: Request,
  route: string,
  options: { windowSecs?: number; maxHits?: number } = {},
): Promise<Response | null> {
  const ip = ipFromRequest(request);
  const { allowed, retryAfter } = await consumeRateLimit({
    key: `${route}:${ip}`,
    ...options,
  });
  if (allowed) return null;

  return new Response(
    JSON.stringify({
      ok: false,
      error: 'rate_limited',
      retry_after_seconds: retryAfter,
    }),
    {
      status: 429,
      headers: {
        'content-type': 'application/json',
        'retry-after': String(retryAfter),
      },
    },
  );
}
