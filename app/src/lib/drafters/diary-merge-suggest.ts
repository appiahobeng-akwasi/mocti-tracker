import type { Drafter, DraftCtx } from './types';
import { engagementLabel } from '../minister/diary';

/*
  diary-merge-suggest Drafter (mode: assist-only — writes NOTHING). Proposes
  pairs of the Minister's meetings that could be combined: same engagement
  type, and either overlapping/adjacent in time or sharing a significant
  word in their purpose. Grounded in minister_bookings; the deterministic
  fallback IS the live path (no Gemini key). Manager-only.
*/

interface DiaryRow {
  id: string;
  start_at: string;
  end_at: string;
  purpose: string;
  engagement_type: string | null;
}

export interface MergeSuggestGround {
  rows: DiaryRow[];
}

export interface MergeSuggestResult {
  pairs: Array<{ aId: string; bId: string; why: string }>;
}

interface Input { startIso?: string; endIso?: string }

const STOPWORDS = new Set([
  'with', 'meeting', 'about', 'review', 'discuss', 'discussion', 'session',
  'minister', 'team', 'update', 'catch', 'call', 'sync', 'this', 'that',
  'from', 'their', 'them', 'will', 'have', 'into', 'over', 'plan',
]);

async function isCalendarManager(ctx: DraftCtx): Promise<boolean> {
  const { data } = await ctx.user
    .from('profiles')
    .select('manages_minister_calendar')
    .eq('id', ctx.userId)
    .maybeSingle();
  return data?.manages_minister_calendar === true;
}

function keywords(purpose: string): Set<string> {
  return new Set(
    purpose
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOPWORDS.has(w)),
  );
}

function adjacentOrOverlapping(a: DiaryRow, b: DiaryRow): boolean {
  // Overlap, or one ends exactly when the other begins (zero gap).
  return a.start_at < b.end_at && b.start_at < a.end_at
    || a.end_at === b.start_at || b.end_at === a.start_at;
}

/*
  Module-scope, `this`-free fallback builder (matches proposals-review.ts).
  Pair rows that share an engagement type AND are time-adjacent OR share a
  significant purpose keyword. Pairs are deduped by ordered id-pair.
*/
function buildMergeFallback(g: MergeSuggestGround): MergeSuggestResult {
  const rows = g.rows;
  const pairs: MergeSuggestResult['pairs'] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (!a.engagement_type || a.engagement_type !== b.engagement_type) continue;

      const timeClose = adjacentOrOverlapping(a, b);
      const aWords = keywords(a.purpose);
      const shared = [...keywords(b.purpose)].filter((w) => aWords.has(w));
      if (!timeClose && shared.length === 0) continue;

      const key = `${a.id}|${b.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const label = engagementLabel(a.engagement_type);
      const why = timeClose
        ? `Both are ${label} meetings scheduled close together — could be combined into one slot.`
        : `Both are ${label} meetings about "${shared.join(', ')}" — could be combined.`;
      pairs.push({ aId: a.id, bId: b.id, why });
    }
  }
  return { pairs };
}

export const diaryMergeSuggestDrafter: Drafter<MergeSuggestGround, MergeSuggestResult> = {
  kind: 'diary-merge-suggest',
  mode: 'assist-only',

  async authorize(_input, ctx: DraftCtx) {
    return isCalendarManager(ctx);
  },

  async ground(input, ctx: DraftCtx): Promise<MergeSuggestGround | null> {
    const { startIso, endIso } = (input as Input) ?? {};
    const now = new Date();
    const start = startIso ?? now.toISOString();
    const end = endIso ?? new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = await ctx.admin
      .from('minister_bookings')
      .select('id, start_at, end_at, purpose, engagement_type')
      .in('status', ['requested', 'approved'])
      .is('merged_into', null)
      .gte('start_at', start)
      .lte('start_at', end)
      .order('start_at', { ascending: true });
    return { rows: (data ?? []) as DiaryRow[] };
  },

  prompt(g) {
    return {
      system:
        'You suggest pairs of the Minister\'s meetings that could be merged into one. Use ONLY the meetings provided — never invent them. ' +
        'A good candidate pair shares the same engagement type and is either close in time or about the same subject. ' +
        'Return JSON: {"pairs": [{"aId": string, "bId": string, "why": string}]}. Empty array if none. Return ONLY the JSON object.',
      user: `Meetings (id, start_at, end_at, purpose, engagement_type):\n${JSON.stringify(g.rows)}`,
    };
  },

  fallback(g): MergeSuggestResult {
    return buildMergeFallback(g);
  },

  parse(text, g): MergeSuggestResult {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildMergeFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<MergeSuggestResult>;
      if (!Array.isArray(parsed.pairs)) return buildMergeFallback(g);
      return {
        pairs: parsed.pairs
          .filter((p): p is { aId: string; bId: string; why: string } =>
            !!p && typeof p.aId === 'string' && typeof p.bId === 'string' &&
            p.aId !== p.bId && typeof p.why === 'string')
          .map((p) => ({ aId: p.aId, bId: p.bId, why: p.why })),
      };
    } catch {
      return buildMergeFallback(g);
    }
  },
};
