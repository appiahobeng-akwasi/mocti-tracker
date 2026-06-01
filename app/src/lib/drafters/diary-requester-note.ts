import type { Drafter, DraftCtx } from './types';
import type { Booking } from '../minister/diary';

/*
  diary-requester-note Drafter (mode: assist-only — writes NOTHING). Drafts a
  short, polite message back to whoever requested a meeting, explaining a
  decision (declined / rescheduled / changed). Grounded in the one booking;
  the deterministic template IS the live path (no Gemini key). Manager-only,
  and the booking must exist.
*/

export interface RequesterNoteGround {
  booking: Booking;
  requesterName: string;
  action: string;
}

export interface RequesterNoteResult {
  note: string;
}

interface Input { bookingId?: string; action?: string }

async function isCalendarManager(ctx: DraftCtx): Promise<boolean> {
  const { data } = await ctx.user
    .from('profiles')
    .select('manages_minister_calendar')
    .eq('id', ctx.userId)
    .maybeSingle();
  return data?.manages_minister_calendar === true;
}

/*
  Module-scope, `this`-free fallback builder (matches proposals-review.ts).
  A polite, professional note keyed to the action, referencing the meeting
  purpose. No invented facts.
*/
function buildNoteFallback(g: RequesterNoteGround): RequesterNoteResult {
  const name = g.requesterName || 'colleague';
  const purpose = g.booking.purpose;
  const opening = `Dear ${name}, thank you for your request to meet the Minister regarding "${purpose}".`;
  let body: string;
  switch (g.action) {
    case 'declined':
      body = ` Unfortunately we\'re unable to confirm this meeting at the requested time, and the Minister will not be able to attend. We appreciate your understanding and welcome you to get in touch if the matter remains pressing.`;
      break;
    case 'rescheduled':
      body = ` We\'ve had to move this meeting to a new time to fit the Minister\'s schedule. Please check the updated slot in the diary, and let us know if the revised time does not work for you.`;
      break;
    case 'changed':
      body = ` Please note that some details of this meeting have been updated. Kindly review the latest information in the diary and let us know if you have any questions.`;
      break;
    default:
      body = ` We\'re writing to update you on the status of this request (${g.action}). Please review the diary for the latest details and let us know if you have any questions.`;
  }
  return { note: `${opening}${body} Kind regards, the Minister\'s office.` };
}

export const diaryRequesterNoteDrafter: Drafter<RequesterNoteGround, RequesterNoteResult> = {
  kind: 'diary-requester-note',
  mode: 'assist-only',

  async authorize(input, ctx: DraftCtx) {
    const { bookingId } = (input as Input) ?? {};
    if (!bookingId) return false;
    if (!(await isCalendarManager(ctx))) return false;
    const { data } = await ctx.admin
      .from('minister_bookings')
      .select('id')
      .eq('id', bookingId)
      .maybeSingle();
    return !!data;
  },

  async ground(input, ctx: DraftCtx): Promise<RequesterNoteGround | null> {
    const { bookingId, action } = (input as Input) ?? {};
    if (!bookingId) return null;
    const { data: booking } = await ctx.admin
      .from('minister_bookings')
      .select('*')
      .eq('id', bookingId)
      .maybeSingle();
    if (!booking) return null;

    let requesterName = '';
    if (booking.requested_by) {
      const { data: p } = await ctx.admin
        .from('profiles')
        .select('full_name, email')
        .eq('id', booking.requested_by)
        .maybeSingle();
      requesterName = p?.full_name ?? p?.email ?? '';
    }

    return { booking: booking as Booking, requesterName, action: action ?? 'changed' };
  },

  prompt(g) {
    return {
      system:
        'You draft a short, polite, professional note from the Minister\'s office to the person who requested a meeting. ' +
        'Use ONLY the facts provided (requester name, meeting purpose, the action taken). Do not invent times or reasons. Keep it to 2-4 sentences. ' +
        'Return JSON: {"note": string}. Return ONLY the JSON object.',
      user:
        `Requester: ${g.requesterName || 'unknown'}\n` +
        `Meeting purpose: ${g.booking.purpose}\n` +
        `Action taken: ${g.action}`,
    };
  },

  fallback(g): RequesterNoteResult {
    return buildNoteFallback(g);
  },

  parse(text, g): RequesterNoteResult {
    try {
      const s = text.indexOf('{');
      const e = text.lastIndexOf('}');
      if (s === -1 || e === -1) return buildNoteFallback(g);
      const parsed = JSON.parse(text.slice(s, e + 1)) as Partial<RequesterNoteResult>;
      return {
        note: typeof parsed.note === 'string' && parsed.note.trim() ? parsed.note : buildNoteFallback(g).note,
      };
    } catch {
      return buildNoteFallback(g);
    }
  },
};
