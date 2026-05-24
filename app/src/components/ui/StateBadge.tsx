import type { ReactNode } from 'react';

/*
  Shared monochrome state badge. One neutral chip surface across the
  whole app, with a small shape glyph leading the label. Used for:

    Status:    draft / approved / retired / on_track / at_risk / behind /
               achieved / paused / blocked / done
    Sentiment: positive / neutral / negative / mixed / friendly / critical
    Severity:  low / medium / high / critical
    Urgency:   low / normal / high / urgent
    MoU lifecycle, deliverable status, …

  The chip is always neutral surface + hairline border + text-2 ink.
  Differentiation happens via the glyph (○ △ ■ ✓ etc.) and, where
  the state is "loud" enough to deserve it, a slight ink-darkening to
  text-text. No colour anywhere.

  Use this instead of bespoke coloured pills throughout the app — that
  way the monochrome story holds together as we add new entity types.
*/

const HEAVY: Record<string, true> = {
  // States that earn the slight extra weight (text-text instead of
  // text-2). Everything else stays calm.
  blocked: true,
  behind: true,
  high: true,
  critical: true,
  urgent: true,
  expired: true,
  terminated: true,
  overdue: true,
};

const LABELS: Record<string, string> = {
  on_track: 'on track',
  at_risk: 'at risk',
  behind: 'behind',
  achieved: 'achieved',
  paused: 'paused',
  blocked: 'blocked',
  done: 'done',
  not_briefed: 'not briefed',
  needs_refresh: 'needs refresh',
  in_progress: 'in progress',
  not_started: 'not started',
};

function labelFor(state: string): string {
  if (LABELS[state]) return LABELS[state];
  return state.replace(/_/g, ' ');
}

/*
  Glyph picker. Maps every state to one of seven base shapes:

    ○ outline circle — open / in-flight / draft / unknown / neutral
    △ outline triangle — warning / at risk
    ■ filled square — stopped / blocked / critical
    ✓ check — done / approved / achieved / verified
    +  plus stroke — positive / friendly / win
    −  minus stroke — negative / lost / critical (used for sentiment)
    ⊘ slash circle — retired / paused / withdrawn

  These map intuitively even for users who haven't seen the legend.
*/
function GlyphFor({ state }: { state: string }) {
  // Convert to lowercase for matching; allow callers to pass mixed case.
  const s = state.toLowerCase();

  // ✓ Done family
  if (
    s === 'done' ||
    s === 'achieved' ||
    s === 'approved' ||
    s === 'briefed' ||
    s === 'completed' ||
    s === 'signed' ||
    s === 'active' ||
    s === 'won' ||
    s === 'made' ||
    s === 'ready' ||
    s === 'published'
  ) {
    return <Check />;
  }
  // ■ Blocked / critical family
  if (
    s === 'blocked' ||
    s === 'critical' ||
    s === 'negative' ||
    s === 'lost' ||
    s === 'expired' ||
    s === 'terminated' ||
    s === 'overdue'
  ) {
    return <Square />;
  }
  // △ Warning family
  if (
    s === 'at_risk' ||
    s === 'behind' ||
    s === 'medium' ||
    s === 'high' ||
    s === 'urgent' ||
    s === 'needs_refresh' ||
    s === 'mixed' ||
    s === 'friendly'
  ) {
    return <Triangle />;
  }
  // ⊘ Retired / paused / withdrawn
  if (
    s === 'retired' ||
    s === 'paused' ||
    s === 'cancelled' ||
    s === 'withdrawn' ||
    s === 'deferred' ||
    s === 'skipped'
  ) {
    return <SlashCircle />;
  }
  // + Positive sentiment
  if (s === 'positive') {
    return <Plus />;
  }
  // ○ Default: outline circle (draft, neutral, pending, in_progress, low, etc.)
  return <Circle />;
}

export function StateBadge({
  state,
  label,
  children,
}: {
  state: string;
  label?: string;
  /* Optional extra content rendered after the label (e.g. a count). */
  children?: ReactNode;
}) {
  const ink = HEAVY[state.toLowerCase()] ? 'text-text' : 'text-text-2';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-border-soft bg-surface-2 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${ink}`}
    >
      <GlyphFor state={state} />
      {label ?? labelFor(state)}
      {children}
    </span>
  );
}

/* ----- Glyph SVGs — 10x10, currentColor stroke or fill ------------- */

function Circle() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function Triangle() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <path
        d="M5 1.5L9 8.5H1L5 1.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Square() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <rect x="1.5" y="1.5" width="7" height="7" rx="1" fill="currentColor" />
    </svg>
  );
}

function Check() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <path
        d="M1.5 5.5L4 8L8.5 2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Plus() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <path
        d="M5 2L5 8M2 5L8 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SlashCircle() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
      <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M2.5 7.5 L7.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
