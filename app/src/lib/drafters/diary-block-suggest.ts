import type { Drafter, DraftCtx } from './types';
import { parseISO } from 'date-fns';
import { engagementLabel } from '../minister/diary';

/*
  diary-block-suggest Drafter (mode: assist-only — writes NOTHING). Looks at
  a single day's approved, un-blocked meetings and proposes grouping dense
  clusters (>=3 meetings inside a 3-hour span) into a named block. Grounded
  in minister_bookings; the deterministic fallback IS the live path (no
  Gemini key). Manager-only.
*/

interface DiaryRow {
  id: string;
  start_at: string;
  end_at: string;
  purpose: string;
  engagement_type: string | null;
}

export interface BlockSuggestGround {
  rows: DiaryRow[];
}

export interface BlockSuggestResult {
  blocks: Array<{ label: string; bookingIds: string[] }>;
}

interface Input { dateIso?: string }

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;

async function isCalendarManager(ctx: DraftCtx): Promise<boolean> {
  const { data } = await ctx.user
    .from('profiles')
    .select('manages_minister_calendar')
    .eq('id', ctx.userId)
    .maybeSingle();
  return data?.manages_minister_calendar === true;
}

function dayBounds(dateIso?: string): { start: string; end: string } {
  const base = dateIso ? parseISO(dateIso) : new Date();
  const start = new Date(base);
  start.setHours(0, 0, 0, 0);
  const end = new Date(base);
  end.setHours(23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

function partOfDay(iso: string): string {
  const h = parseISO(iso).getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

/*
  Module-scope, `this`-free fallback builder (matches proposals-review.ts).
  Greedy clustering over time-sorted rows: extend a cluster while each new
  meeting starts within 3h of the cluster's first. Emit a block per cluster
  of >=3 meetings, labelled by the dominant engagement type + part of day.
*/
function buildBlockFallback(g: BlockSuggestGround): BlockSuggestResult {
  const rows = [...g.rows].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const blocks: BlockSuggestResult['blocks'] = [];
  let i = 0;
  while (i < rows.length) {
    const anchor = parseISO(rows[i].start_at).getTime();
    let j = i;
    while (j < rows.length && parseISO(rows[j].start_at).getTime() - anchor <= THREE_HOURS_MS) j++;
    const cluster = rows.slice(i, j);
    if (cluster.length >= 3) {
      // Dominant engagement type within the cluster.
      const counts = new Map<string, number>();
      for (const r of cluster) {
        const k = r.engagement_type ?? '';
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      let dominant = '';
      let best = 0;
      for (const [k, n] of counts) {
        if (n > best) { best = n; dominant = k; }
      }
      const typeLabel = engagementLabel(dominant || null);
      const label = `${typeLabel} block — ${partOfDay(cluster[0].start_at)}`;
      blocks.push({ label, bookingIds: cluster.map((r) => r.id) });
    }
    i = j > i ? j : i + 1;
  }
  return { blocks };
}

export const diaryBlockSuggestDrafter: Drafter<BlockSuggestGround, BlockSuggestResult> = {
  kind: 'diary-block-suggest',
  mode: 'assist-only',

  async authorize(_input, ctx: DraftCtx) {
    return isCalendarManager(ctx);
  },

  async ground(input, ctx: DraftCtx): Promise<BlockSuggestGround | null> {
    const { dateIso } = (input as Input) ?? {};
    const { start, end } = dayBounds(dateIso);
    const { data } = await ctx.admin
      .from('minister_bookings')
      .select('id, start_at, end_at, purpose, engagement_type')
      .eq('status', 'approved')
      .is('merged_into', null)
      .is('block_id', null)
      .gte('start_at', start)
      .lte('start_at', end)
      .order('start_at', { ascending: true });
    return { rows: (data ?? []) as DiaryRow[] };
  },

  prompt(g) {
    return {
      system:
        'You suggest grouping the Minister\'s meetings into focus blocks for a single day. Use ONLY the meetings provided — never invent them. ' +
        'A block is 3 or more meetings clustered within a roughly 3-hour span; label it by their shared theme or engagement type and time of day. ' +
        'Return JSON: {"blocks": [{"label": string, "bookingIds": string[]}]}. Empty array if none. Return ONLY the JSON object.',
      user: `Meetings (id, start_at, end_at, purpose, engagement_type):\n${JSON.stringify(g.rows)}`,
    };
  },

  fallback(g): BlockSuggestResult {
    return buildBlockFallback(g);
  },

  parse(text, g): BlockSuggestResult {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildBlockFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<BlockSuggestResult>;
      if (!Array.isArray(parsed.blocks)) return buildBlockFallback(g);
      return {
        blocks: parsed.blocks
          .filter((b): b is { label: string; bookingIds: string[] } =>
            !!b && typeof b.label === 'string' && Array.isArray(b.bookingIds))
          .map((b) => ({ label: b.label, bookingIds: b.bookingIds.map(String) })),
      };
    } catch {
      return buildBlockFallback(g);
    }
  },
};
