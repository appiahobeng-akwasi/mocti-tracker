import type { APIRoute } from 'astro';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import { generateText } from '../../../lib/gemini';
import { REGISTRY } from '../../../lib/drafters/registry';
import { verifyCaller, json } from '../../../lib/drafters/route-helpers';
import type { DraftCtx } from '../../../lib/drafters/types';

export const prerender = false;

export const POST: APIRoute = async ({ request, params }) => {
  const kind = params.kind ?? '';
  const drafter = REGISTRY[kind];
  if (!drafter) return json({ ok: false, error: 'unknown kind' }, 400);

  const limited = await rateLimitOrReject(request, `drafts-${kind}`, { windowSecs: 60, maxHits: 10 });
  if (limited) return limited;

  const caller = await verifyCaller(request);
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { input?: unknown; dryRun?: boolean };
  try {
    body = (await request.json()) as { input?: unknown; dryRun?: boolean };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  const input = body.input ?? {};

  const ctx: DraftCtx = {
    userId: caller.userId,
    userEmail: caller.userEmail,
    admin: supabaseAdmin,
    user: caller.user,
  };

  const allowed = await drafter.authorize(input, ctx);
  if (!allowed) return json({ ok: false, error: 'forbidden' }, 403);

  const ground = await drafter.ground(input, ctx);
  if (ground === null) return json({ ok: false, error: 'record not found' }, 404);

  const { system, user } = drafter.prompt(ground);
  const raw = body.dryRun ? null : await generateText({ system, prompt: user });
  const draft = raw ? drafter.parse(raw, ground) : drafter.fallback(ground);
  const usedGemini = !!raw;
  const source = usedGemini ? 'gemini' : 'fallback';

  // Provenance — best-effort; never blocks the response. record_id is
  // stamped later by /api/drafts/attribute for write-draft kinds.
  let runId: string | null = null;
  try {
    const { data } = await supabaseAdmin
      .from('agent_runs')
      .insert({ kind, record_id: null, actor_id: caller.userId, used_gemini: usedGemini, source })
      .select('id')
      .maybeSingle();
    runId = data?.id ?? null;
  } catch {
    // swallow — provenance is best-effort
  }

  return json({ ok: true, draft, usedGemini, source, runId });
};
