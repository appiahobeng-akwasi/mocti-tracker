import type { Drafter } from './types';
import { weeklyHighlightsDrafter } from './weekly-highlights';
import { proposalsReviewDrafter } from './proposals-review';

/*
  The Drafter registry. Adding a workflow's AI assist = add its config
  here. The generic /api/drafts/[kind] route looks up by `kind`.
*/
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const REGISTRY: Record<string, Drafter<any, any>> = {
  [weeklyHighlightsDrafter.kind]: weeklyHighlightsDrafter,
  [proposalsReviewDrafter.kind]: proposalsReviewDrafter,
};
