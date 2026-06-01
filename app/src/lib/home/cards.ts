import type { ProposableTable } from '../proposals';

/*
  One TypeScript shape every card on /tracker conforms to. Loaders in
  loaders.ts each emit `Card[]`; HomeQueue merges them, sorts by
  urgencyScore desc (newer breaks ties), and feeds the merged list to
  HomeCard for rendering.
*/

export type CardKind =
  | 'draft'          // proposal awaiting publisher review
  | 'booking'        // minister booking request
  | 'booking_update' // a Minister-booking I requested was acted on
  | 'decision'       // pending decision in a pillar I edit
  | 'risk'           // open high/critical risk in a pillar I edit
  | 'day'            // recognised day I own, lead-time amber/red
  | 'mention'        // @-mention in a channel I'm a member of
  | 'pipeline';     // pipeline next_action stale (>14 days), I'm the lead

export interface Card {
  kind: CardKind;
  recordId: string;
  title: string;
  subtitle?: string;
  pillarId: string | null;
  urgencyScore: number; // 0-100
  createdAt: string;    // ISO timestamp used for tie-breaking
  targetUrl: string;
  primaryCtaLabel: string;
  ctaContext?: {
    table?: ProposableTable;
    bookingId?: string;
  };
}

/*
  Per-kind base weight, before age and severity bonuses. Tuned so the
  default ordering, with no bonuses, runs: booking > decision > risk >
  draft > day > mention > pipeline. Adjust here, not in loaders.
*/
export const baseWeight: Record<CardKind, number> = {
  booking:        90,
  booking_update: 90, // mirrors booking — your own request was acted on
  decision: 80,
  risk:     75,
  draft:    60,
  day:      55,
  mention:  50,
  pipeline: 40,
};
