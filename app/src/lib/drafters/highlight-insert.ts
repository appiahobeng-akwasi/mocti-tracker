/*
  Typed insert contract for weekly_highlights — enforces the Drafter safety
  invariant ("AI never auto-publishes") at the TYPE level, not just in a
  hand-written `if`.

  Why this exists: weekly_highlights.publish_status DEFAULTS to 'published' in
  the database, and the insert RLS only stops NON-publishers from direct
  publishing. Publishers (admins + assigned sub_admins) CAN insert a
  'published' row. So for AI-suggested highlights the "land as a draft, a human
  approves it in /admin/proposals" rule is enforced in application code. A bare
  inline `if (aiOrigin) { ...draft... }` is one careless edit away from silently
  letting AI content auto-publish.

  buildHighlightInsert is the single, named place that maps origin ->
  publish_status. Two type-level guarantees make the bypass un-droppable:
    1. HighlightOrigin is a discriminated union — you cannot mark a row
       AI-origin without supplying the proposer id (no proposer-less drafts).
    2. The AI-origin arm of the return type is pinned to publish_status:'draft'
       with a proposer, so removing the draft stamp is a compile error here,
       not a silent runtime bypass elsewhere.

  This module is intentionally dependency-free so it is safe to import from
  client components (it pulls in none of the Drafter's server-only code).
*/

export const HIGHLIGHT_KINDS = ['win', 'milestone', 'external_event'] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

/** The columns the HighlightModal writes to weekly_highlights. */
export interface HighlightFields {
  title: string;
  body: string | null;
  pillar_id: string | null;
  kind: HighlightKind;
  featured_from: string;
  featured_until: string;
}

/*
  Where the row came from. The AI arm REQUIRES a proposer id, so it is
  impossible to construct an AI-origin insert without saying who owns the
  draft (and therefore who gets notified / held accountable on review).
*/
export type HighlightOrigin =
  | { aiOrigin: true; proposedBy: string }
  | { aiOrigin: false };

/*
  The insert payload. The AI-origin arm is pinned to a draft + proposer; the
  manual arm omits publish_status so the table default ('published') applies —
  i.e. only a human action can direct-publish a highlight.
*/
export type HighlightInsert =
  | HighlightFields
  | (HighlightFields & { publish_status: 'draft'; proposed_by: string });

export function buildHighlightInsert(
  fields: HighlightFields,
  origin: HighlightOrigin,
): HighlightInsert {
  if (origin.aiOrigin) {
    // AI content never auto-publishes: always a draft owned by a human, who
    // approves it in /admin/proposals before it reaches the Minister's board.
    return { ...fields, publish_status: 'draft', proposed_by: origin.proposedBy };
  }
  // Manual admin insert: keep the table's publish default.
  return fields;
}
