import type { APIRoute } from 'astro';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import { verifyCaller, json } from '../../../lib/drafters/route-helpers';

export const prerender = false;

/*
  PATCH /api/drafts/attribute  { runId, recordId }
  Stamps the agent_runs row (created at draft time with record_id=null)
  with the id of the row the human just submitted, so the proposals
  queue can show the ✨ AI-drafted chip. Authorization: the run's
  actor_id must equal the caller (you can only attribute your own runs).
*/
export const PATCH: APIRoute = async ({ request }) => {
  const limited = await rateLimitOrReject(request, 'drafts-attribute', { windowSecs: 60, maxHits: 30 });
  if (limited) return limited;

  const caller = await verifyCaller(request);
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { runId?: string; recordId?: string };
  try {
    body = (await request.json()) as { runId?: string; recordId?: string };
  } catch {
    return json({ ok: false, error: 'invalid body' }, 400);
  }
  if (!body.runId || !body.recordId) return json({ ok: false, error: 'missing runId or recordId' }, 400);

  const { error } = await supabaseAdmin
    .from('agent_runs')
    .update({ record_id: body.recordId })
    .eq('id', body.runId)
    .eq('actor_id', caller.userId); // can only attribute your own run
  if (error) return json({ ok: false, error: error.message }, 500);
  return json({ ok: true });
};
