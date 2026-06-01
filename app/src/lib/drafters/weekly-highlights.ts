import type { Drafter, DraftCtx } from './types';
import { isPublisherOfPillar } from './route-helpers';

/*
  weekly-highlights Drafter (mode: write-draft -> weekly_highlights).
  Surfaces delivery rows that moved in the trailing 7 days and drafts
  one-line wins for the Minister's Monday board. It restates real rows;
  it never invents a number. With no GEMINI_API_KEY the fallback emits a
  templated line per row, so the feature works today.
*/

const WINDOW_DAYS = 7;

interface MovedOutcome { id: string; title: string; current_value: number | null; target_value: number | null; metric_unit: string | null; pillar_id: string | null }
interface ClosedRisk { id: string; title: string; pillar_id: string | null }
interface MadeDecision { id: string; title: string; pillar_id: string | null }

export interface HighlightsGround {
  pillarId: string | null;
  movedOutcomes: MovedOutcome[];
  closedRisks: ClosedRisk[];
  madeDecisions: MadeDecision[];
}

export interface HighlightDraft {
  title: string;
  body: string;
  kind: 'win' | 'milestone';
  pillar_id: string | null;
  featured_from: string; // yyyy-mm-dd
  featured_until: string; // yyyy-mm-dd
}

interface Input { pillarId?: string }

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
function plusDaysIso(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/*
  Module-scope fallback builder. Kept off the Drafter object so it has no
  `this` dependency — both the `fallback` method and the `parse` degrade
  paths call it directly, and a future caller that destructures the
  drafter can't break it. Every Drafter in this framework follows the
  same pattern (see types.ts).
*/
function buildHighlightsFallback(g: HighlightsGround): HighlightDraft[] {
  const ff = todayIso();
  const fu = plusDaysIso(WINDOW_DAYS);
  const out: HighlightDraft[] = [];
  for (const o of g.movedOutcomes) {
    const metric = o.metric_unit ? ` ${o.metric_unit}` : '';
    const progress = o.current_value != null && o.target_value != null
      ? `reached ${o.current_value} of ${o.target_value}${metric}`
      : 'progressed this week';
    out.push({ title: o.title, body: `${o.title} ${progress} (outcome ${o.id})`, kind: 'milestone', pillar_id: o.pillar_id, featured_from: ff, featured_until: fu });
  }
  for (const r of g.closedRisks) {
    out.push({ title: `Risk closed: ${r.title}`, body: `Risk "${r.title}" was closed (risk ${r.id})`, kind: 'win', pillar_id: r.pillar_id, featured_from: ff, featured_until: fu });
  }
  for (const d of g.madeDecisions) {
    out.push({ title: `Decision made: ${d.title}`, body: `Decision "${d.title}" was taken (decision ${d.id})`, kind: 'milestone', pillar_id: d.pillar_id, featured_from: ff, featured_until: fu });
  }
  return out;
}

/*
  Pillar to tag a Gemini-drafted highlight with. A single-pillar run uses
  that pillar. An all-pillars run (pillarId null) uses the pillar shared
  by every moved row when there is exactly one; otherwise null and the
  human assigns it in the HighlightModal before saving. (The fallback
  path tags per-row directly, so this only matters once a key is set.)
*/
function resolvePillar(g: HighlightsGround): string | null {
  if (g.pillarId) return g.pillarId;
  const pillars = new Set<string>();
  for (const o of g.movedOutcomes) if (o.pillar_id) pillars.add(o.pillar_id);
  for (const r of g.closedRisks) if (r.pillar_id) pillars.add(r.pillar_id);
  for (const d of g.madeDecisions) if (d.pillar_id) pillars.add(d.pillar_id);
  return pillars.size === 1 ? [...pillars][0] : null;
}

export const weeklyHighlightsDrafter: Drafter<HighlightsGround, HighlightDraft[]> = {
  kind: 'weekly-highlights',
  mode: 'write-draft',
  proposalTarget: 'weekly_highlights',

  async authorize(input, ctx: DraftCtx) {
    const pillarId = (input as Input)?.pillarId;
    // Admins/super_admins publish any pillar; with a specific pillar we
    // also allow its assigned sub_admins. With no pillar, require admin.
    if (!pillarId) {
      const { data } = await ctx.user.from('profiles').select('role').eq('id', ctx.userId).maybeSingle();
      return data?.role === 'admin' || data?.role === 'super_admin';
    }
    return isPublisherOfPillar(ctx.admin, ctx.userId, pillarId);
  },

  async ground(input, ctx: DraftCtx): Promise<HighlightsGround | null> {
    const pillarId = (input as Input)?.pillarId ?? null;
    const windowStart = new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString();
    const windowStartDate = windowStart.slice(0, 10);

    let outcomesQ = ctx.admin
      .from('outcomes')
      .select('id, title, current_value, target_value, metric_unit, pillar_id, status, updated_at')
      .gte('updated_at', windowStart);
    let risksQ = ctx.admin
      .from('risks')
      .select('id, title, pillar_id, status, closed_at')
      .eq('status', 'closed')
      .gte('closed_at', windowStart);
    let decisionsQ = ctx.admin
      .from('decisions')
      .select('id, title, pillar_id, status, decision_date')
      .eq('status', 'made')
      .gte('decision_date', windowStartDate);

    if (pillarId) {
      outcomesQ = outcomesQ.eq('pillar_id', pillarId);
      risksQ = risksQ.eq('pillar_id', pillarId);
      decisionsQ = decisionsQ.eq('pillar_id', pillarId);
    }

    const [oR, rR, dR] = await Promise.all([outcomesQ, risksQ, decisionsQ]);

    const movedOutcomes: MovedOutcome[] = (oR.data ?? [])
      .filter((o) => o.status === 'achieved' || o.current_value != null)
      .map((o) => ({ id: o.id, title: o.title, current_value: o.current_value, target_value: o.target_value, metric_unit: o.metric_unit, pillar_id: o.pillar_id }));
    const closedRisks: ClosedRisk[] = (rR.data ?? []).map((r) => ({ id: r.id, title: r.title, pillar_id: r.pillar_id }));
    const madeDecisions: MadeDecision[] = (dR.data ?? []).map((d) => ({ id: d.id, title: d.title, pillar_id: d.pillar_id }));

    return { pillarId, movedOutcomes, closedRisks, madeDecisions };
  },

  prompt(g) {
    const rows = [
      ...g.movedOutcomes.map((o) => `OUTCOME ${o.id}: "${o.title}" — current ${o.current_value ?? '?'} of target ${o.target_value ?? '?'} ${o.metric_unit ?? ''}`.trim()),
      ...g.closedRisks.map((r) => `RISK-CLOSED ${r.id}: "${r.title}"`),
      ...g.madeDecisions.map((d) => `DECISION-MADE ${d.id}: "${d.title}"`),
    ].join('\n');
    return {
      system:
        'You write one-line wins for a government Minister\'s weekly board. ' +
        'Summarise ONLY the rows provided. Cite each source row id in the body in parentheses, e.g. (outcome <id>). ' +
        'Never invent a number, name, or outcome that is not in the rows. ' +
        'Return a JSON array of objects: {"title": string (<=70 chars), "body": string (<=160 chars), "kind": "win"|"milestone"}. Return ONLY the JSON array.',
      user: `Rows that moved in the last ${WINDOW_DAYS} days:\n${rows}`,
    };
  },

  fallback(g): HighlightDraft[] {
    return buildHighlightsFallback(g);
  },

  parse(text, g): HighlightDraft[] {
    const ff = todayIso();
    const fu = plusDaysIso(WINDOW_DAYS);
    // Best-effort JSON extraction; on any parse failure, degrade to fallback.
    try {
      const jsonStart = text.indexOf('[');
      const jsonEnd = text.lastIndexOf(']');
      if (jsonStart === -1 || jsonEnd === -1) return buildHighlightsFallback(g);
      const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as Array<{ title?: string; body?: string; kind?: string }>;
      const pillarForBody = resolvePillar(g);
      const drafts = parsed
        .filter((p) => p.title && p.body)
        .map((p): HighlightDraft => ({
          title: String(p.title).slice(0, 70),
          body: String(p.body).slice(0, 160),
          kind: p.kind === 'win' ? 'win' : 'milestone', // clamp to the two allowed values
          pillar_id: pillarForBody,
          featured_from: ff,
          featured_until: fu,
        }));
      return drafts.length > 0 ? drafts : buildHighlightsFallback(g);
    } catch {
      return buildHighlightsFallback(g);
    }
  },
};
