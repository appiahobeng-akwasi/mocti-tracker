import type { Drafter } from './types';
import { weeklyHighlightsDrafter } from './weekly-highlights';
import { proposalsReviewDrafter } from './proposals-review';
import { diaryConflictsDrafter } from './diary-conflicts';
import { diaryMergeSuggestDrafter } from './diary-merge-suggest';
import { diaryBlockSuggestDrafter } from './diary-block-suggest';
import { diaryRequesterNoteDrafter } from './diary-requester-note';
import { diaryBriefDrafter } from './diary-brief';

/*
  The Drafter registry. Adding a workflow's AI assist = add its config
  here. The generic /api/drafts/[kind] route looks up by `kind`.
*/
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const REGISTRY: Record<string, Drafter<any, any>> = {
  [weeklyHighlightsDrafter.kind]: weeklyHighlightsDrafter,
  [proposalsReviewDrafter.kind]: proposalsReviewDrafter,
  [diaryConflictsDrafter.kind]: diaryConflictsDrafter,
  [diaryMergeSuggestDrafter.kind]: diaryMergeSuggestDrafter,
  [diaryBlockSuggestDrafter.kind]: diaryBlockSuggestDrafter,
  [diaryRequesterNoteDrafter.kind]: diaryRequesterNoteDrafter,
  [diaryBriefDrafter.kind]: diaryBriefDrafter,
};
