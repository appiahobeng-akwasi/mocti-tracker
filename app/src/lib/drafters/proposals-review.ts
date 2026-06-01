import type { Drafter, DraftCtx } from './types';
import { isPublisherOfPillar } from './route-helpers';
import type { ProposableTable } from '../proposals';

/*
  proposals-review Drafter (mode: assist-only — writes NOTHING). Briefs a
  reviewer on one draft row so they don't have to open the source table:
  a plain summary, a mechanical readiness checklist, and a suggested
  decision. Grounded entirely in the loaded row. With no key the fallback
  returns a structured field dump (still removes the context switch).
*/

// Title field + fixed pillar per proposable table (mirrors proposals/notify.ts).
const TITLE_FIELD: Record<ProposableTable, string> = {
  workstreams: 'title',
  pipeline_engagements: 'track_or_theme',
  partners: 'name',
  recognised_days: 'name',
  principal_moments: 'event_name',
  comms_messages: 'title',
  outcomes: 'title',
  risks: 'title',
  decisions: 'title',
  weekly_highlights: 'body',
};
const FIXED_PILLAR: Partial<Record<ProposableTable, string>> = {
  pipeline_engagements: 'p1',
  partners: 'p2',
  recognised_days: 'p4',
  principal_moments: 'p4',
};

export interface ReviewGround {
  table: ProposableTable;
  row: Record<string, unknown>;
  proposerName: string | null;
  siblingTitles: string[];
}

export interface ReviewDraft {
  summary: string;
  checklist: string[];
  suggestion: string;
}

interface Input { table?: ProposableTable; recordId?: string }

function isProposable(t: string | undefined): t is ProposableTable {
  return !!t && t in TITLE_FIELD;
}

function pillarOf(table: ProposableTable, row: Record<string, unknown>): string | null {
  return FIXED_PILLAR[table] ?? ((row.pillar_id as string | null) ?? null);
}

/*
  Module-scope fallback builder — `this`-free so destructuring the drafter
  can't break the degrade path (matches weekly-highlights / the framework
  convention in types.ts). Structured field dump, no prose; still removes
  the reviewer's need to open the source table.
*/
function buildReviewFallback(g: ReviewGround): ReviewDraft {
  const skip = new Set(['id', 'created_at', 'updated_at', 'publish_status', 'proposed_by', 'published_by', 'published_at', 'rejection_reason']);
  const lines = Object.entries(g.row)
    .filter(([k, v]) => !skip.has(k) && v != null && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
  return {
    summary: `Draft in ${g.table} from ${g.proposerName ?? 'unknown'}. AI prose unavailable — showing the record's fields.`,
    checklist: lines,
    suggestion: 'Review the fields above and approve or reject.',
  };
}

export const proposalsReviewDrafter: Drafter<ReviewGround, ReviewDraft> = {
  kind: 'proposals-review',
  mode: 'assist-only',

  async authorize(input, ctx: DraftCtx) {
    const { table, recordId } = (input as Input) ?? {};
    if (!isProposable(table) || !recordId) return false;
    // Load just the row to authorize. Admins pass; sub_admins must own the pillar.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (ctx.admin.from(table) as any).select('*').eq('id', recordId).maybeSingle();
    if (!data) return false;
    const pillar = pillarOf(table, data as Record<string, unknown>);
    if (!pillar) {
      const { data: prof } = await ctx.user.from('profiles').select('role').eq('id', ctx.userId).maybeSingle();
      return prof?.role === 'admin' || prof?.role === 'super_admin';
    }
    return isPublisherOfPillar(ctx.admin, ctx.userId, pillar);
  },

  async ground(input, ctx: DraftCtx): Promise<ReviewGround | null> {
    const { table, recordId } = input as Input;
    if (!isProposable(table) || !recordId) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: row } = await (ctx.admin.from(table) as any).select('*').eq('id', recordId).maybeSingle();
    if (!row) return null;

    let proposerName: string | null = null;
    const proposerId = (row as Record<string, unknown>).proposed_by as string | null;
    if (proposerId) {
      const { data: p } = await ctx.admin.from('profiles').select('full_name, email').eq('id', proposerId).maybeSingle();
      proposerName = p?.full_name ?? p?.email ?? null;
    }

    const titleField = TITLE_FIELD[table];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: siblings } = await (ctx.admin.from(table) as any)
      .select(titleField)
      .eq('publish_status', 'published')
      .limit(50);
    const siblingTitles = (siblings ?? [])
      .map((s: Record<string, unknown>) => String(s[titleField] ?? ''))
      .filter(Boolean);

    return { table, row: row as Record<string, unknown>, proposerName, siblingTitles };
  },

  prompt(g) {
    return {
      system:
        'You brief a reviewer on a single draft record before they approve or reject it. ' +
        'Use ONLY the fields in the record. If a fact is not present, say "cannot tell from the record". ' +
        'Return JSON: {"summary": string (2-3 sentences), "checklist": string[] (mechanical gaps you can SEE — empty body, missing date, duplicate of a published sibling title; [] if none), "suggestion": string (one line: approve, or hold for a fix, with the reason)}. Return ONLY the JSON object.',
      user:
        `Table: ${g.table}\nProposer: ${g.proposerName ?? 'unknown'}\n` +
        `Record: ${JSON.stringify(g.row)}\n` +
        `Existing published titles in this table: ${g.siblingTitles.slice(0, 30).join(' | ') || '(none)'}`,
    };
  },

  fallback(g): ReviewDraft {
    return buildReviewFallback(g);
  },

  parse(text, g): ReviewDraft {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildReviewFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<ReviewDraft>;
      return {
        summary: typeof parsed.summary === 'string' ? parsed.summary : buildReviewFallback(g).summary,
        checklist: Array.isArray(parsed.checklist) ? parsed.checklist.map(String) : [],
        suggestion: typeof parsed.suggestion === 'string' ? parsed.suggestion : '',
      };
    } catch {
      return buildReviewFallback(g);
    }
  },
};
