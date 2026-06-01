import type { Drafter, DraftCtx } from './types';
import { format, parseISO } from 'date-fns';

/*
  diary-conflicts Drafter (mode: assist-only — writes NOTHING). Scans the
  Minister's pending + approved meetings in a window and flags scheduling
  clashes: overlaps and zero-gap back-to-back slots. Grounded entirely in
  minister_bookings. With no Gemini key the deterministic fallback IS the
  live path, so it must be complete on its own. Manager-only.
*/

interface DiaryRow {
  id: string;
  start_at: string;
  end_at: string;
  purpose: string;
  engagement_type: string | null;
}

export interface ConflictGround {
  rows: DiaryRow[];
}

export interface ConflictResult {
  conflicts: Array<{ aId: string; bId: string; summary: string }>;
}

interface Input { startIso?: string; endIso?: string }

async function isCalendarManager(ctx: DraftCtx): Promise<boolean> {
  const { data } = await ctx.user
    .from('profiles')
    .select('manages_minister_calendar')
    .eq('id', ctx.userId)
    .maybeSingle();
  return data?.manages_minister_calendar === true;
}

function fmt(iso: string): string {
  return format(parseISO(iso), 'EEE d HH:mm');
}

/*
  Module-scope, `this`-free fallback builder so destructuring the drafter
  can't break the degrade path (matches proposals-review.ts). Walk the
  time-sorted rows and compare each adjacent-or-later pair: flag a true
  overlap, or a zero-gap back-to-back hand-off.
*/
function buildConflictsFallback(g: ConflictGround): ConflictResult {
  const rows = [...g.rows].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const conflicts: ConflictResult['conflicts'] = [];
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j];
      if (b.start_at >= a.end_at && b.start_at !== a.end_at) break; // sorted: no later row can overlap a
      const overlaps = a.end_at > b.start_at && b.start_at < a.end_at;
      const backToBack = a.end_at === b.start_at;
      if (!overlaps && !backToBack) continue;
      const aRange = `${fmt(a.start_at)}–${format(parseISO(a.end_at), 'HH:mm')}`;
      const bRange = `${fmt(b.start_at)}–${format(parseISO(b.end_at), 'HH:mm')}`;
      const verb = overlaps ? 'overlaps' : 'is back-to-back with';
      conflicts.push({
        aId: a.id,
        bId: b.id,
        summary: `${a.purpose} (${aRange}) ${verb} ${b.purpose} (${bRange})`,
      });
    }
  }
  return { conflicts };
}

export const diaryConflictsDrafter: Drafter<ConflictGround, ConflictResult> = {
  kind: 'diary-conflicts',
  mode: 'assist-only',

  async authorize(_input, ctx: DraftCtx) {
    return isCalendarManager(ctx);
  },

  async ground(input, ctx: DraftCtx): Promise<ConflictGround | null> {
    const { startIso, endIso } = (input as Input) ?? {};
    const now = new Date();
    const start = startIso ?? now.toISOString();
    const end = endIso ?? new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data } = await ctx.admin
      .from('minister_bookings')
      .select('id, start_at, end_at, purpose, engagement_type')
      .in('status', ['requested', 'approved'])
      .gte('start_at', start)
      .lte('start_at', end)
      .order('start_at', { ascending: true });
    return { rows: (data ?? []) as DiaryRow[] };
  },

  prompt(g) {
    return {
      system:
        'You list scheduling conflicts in the Minister\'s diary. Use ONLY the meetings provided — never invent meetings or times. ' +
        'A conflict is two meetings that overlap in time, or are back-to-back with zero gap. ' +
        'Return JSON: {"conflicts": [{"aId": string, "bId": string, "summary": string}]}. Empty array if none. Return ONLY the JSON object.',
      user: `Meetings (id, start_at, end_at, purpose, engagement_type):\n${JSON.stringify(g.rows)}`,
    };
  },

  fallback(g): ConflictResult {
    return buildConflictsFallback(g);
  },

  parse(text, g): ConflictResult {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildConflictsFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<ConflictResult>;
      if (!Array.isArray(parsed.conflicts)) return buildConflictsFallback(g);
      return {
        conflicts: parsed.conflicts
          .filter((c): c is { aId: string; bId: string; summary: string } =>
            !!c && typeof c.aId === 'string' && typeof c.bId === 'string' && typeof c.summary === 'string')
          .map((c) => ({ aId: c.aId, bId: c.bId, summary: c.summary })),
      };
    } catch {
      return buildConflictsFallback(g);
    }
  },
};
