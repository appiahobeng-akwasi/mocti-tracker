import type { Drafter, DraftCtx } from './types';
import { format, parseISO, startOfDay, endOfDay, startOfWeek, endOfWeek } from 'date-fns';
import { engagementLabel } from '../minister/diary';

/*
  diary-brief Drafter (mode: assist-only — writes NOTHING). Produces a plain
  summary of the Minister's day or week: how many meetings, a bulleted
  rundown, and a note on the largest free gap. Grounded in
  minister_bookings; the deterministic fallback IS the live path (no Gemini
  key). Manager-only.
*/

interface DiaryRow {
  id: string;
  start_at: string;
  end_at: string;
  purpose: string;
  engagement_type: string | null;
}

export interface BriefGround {
  scope: 'day' | 'week';
  rows: DiaryRow[];
}

export interface BriefResult {
  summary: string;
}

interface Input { scope?: 'day' | 'week'; dateIso?: string }

async function isCalendarManager(ctx: DraftCtx): Promise<boolean> {
  const { data } = await ctx.user
    .from('profiles')
    .select('manages_minister_calendar')
    .eq('id', ctx.userId)
    .maybeSingle();
  return data?.manages_minister_calendar === true;
}

function bounds(scope: 'day' | 'week', dateIso?: string): { start: string; end: string } {
  const base = dateIso ? parseISO(dateIso) : new Date();
  if (scope === 'week') {
    return {
      start: startOfWeek(base, { weekStartsOn: 1 }).toISOString(),
      end: endOfWeek(base, { weekStartsOn: 1 }).toISOString(),
    };
  }
  return { start: startOfDay(base).toISOString(), end: endOfDay(base).toISOString() };
}

/*
  Module-scope, `this`-free fallback builder (matches proposals-review.ts).
  Count + a `• HH:mm <label> — <purpose>` bullet list, plus a one-line note
  on the largest gap between consecutive meetings (when computable).
*/
function buildBriefFallback(g: BriefGround): BriefResult {
  const rows = [...g.rows].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const noun = g.scope === 'week' ? 'this week' : 'today';
  if (rows.length === 0) {
    return { summary: `The Minister has no meetings scheduled ${noun}.` };
  }

  const bullets = rows
    .map((r) => `• ${format(parseISO(r.start_at), 'HH:mm')} ${engagementLabel(r.engagement_type)} — ${r.purpose}`)
    .join('\n');

  // Largest gap between the end of one meeting and the start of the next.
  let gapMs = 0;
  let gapAfter: DiaryRow | null = null;
  let gapBefore: DiaryRow | null = null;
  for (let i = 1; i < rows.length; i++) {
    const prevEnd = parseISO(rows[i - 1].end_at).getTime();
    const curStart = parseISO(rows[i].start_at).getTime();
    const diff = curStart - prevEnd;
    if (diff > gapMs) { gapMs = diff; gapAfter = rows[i - 1]; gapBefore = rows[i]; }
  }

  const header = `The Minister has ${rows.length} meeting${rows.length === 1 ? '' : 's'} ${noun}:`;
  let gapLine = '';
  if (gapAfter && gapBefore && gapMs >= 30 * 60 * 1000) {
    const hours = Math.floor(gapMs / (60 * 60 * 1000));
    const mins = Math.round((gapMs % (60 * 60 * 1000)) / (60 * 1000));
    const dur = hours > 0 ? `${hours}h${mins > 0 ? ` ${mins}m` : ''}` : `${mins}m`;
    gapLine = `\n\nLargest free gap: ${dur} from ${format(parseISO(gapAfter.end_at), 'EEE HH:mm')} to ${format(parseISO(gapBefore.start_at), 'EEE HH:mm')}.`;
  }

  return { summary: `${header}\n${bullets}${gapLine}` };
}

export const diaryBriefDrafter: Drafter<BriefGround, BriefResult> = {
  kind: 'diary-brief',
  mode: 'assist-only',

  async authorize(_input, ctx: DraftCtx) {
    return isCalendarManager(ctx);
  },

  async ground(input, ctx: DraftCtx): Promise<BriefGround | null> {
    const { scope: rawScope, dateIso } = (input as Input) ?? {};
    const scope: 'day' | 'week' = rawScope === 'week' ? 'week' : 'day';
    const { start, end } = bounds(scope, dateIso);
    const { data } = await ctx.admin
      .from('minister_bookings')
      .select('id, start_at, end_at, purpose, engagement_type')
      .eq('status', 'approved')
      .is('merged_into', null)
      .gte('start_at', start)
      .lte('start_at', end)
      .order('start_at', { ascending: true });
    return { scope, rows: (data ?? []) as DiaryRow[] };
  },

  prompt(g) {
    return {
      system:
        `You write a concise, plain-language brief of the Minister\'s ${g.scope}. Use ONLY the meetings provided — never invent meetings, times, or attendees. ` +
        'State how many meetings there are, list them briefly, and note any sizeable free gap. ' +
        'Return JSON: {"summary": string}. Return ONLY the JSON object.',
      user: `Scope: ${g.scope}\nMeetings (id, start_at, end_at, purpose, engagement_type):\n${JSON.stringify(g.rows)}`,
    };
  },

  fallback(g): BriefResult {
    return buildBriefFallback(g);
  },

  parse(text, g): BriefResult {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildBriefFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<BriefResult>;
      return {
        summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary : buildBriefFallback(g).summary,
      };
    } catch {
      return buildBriefFallback(g);
    }
  },
};
