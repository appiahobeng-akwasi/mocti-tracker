import { differenceInDays } from 'date-fns';
import { baseWeight, type CardKind } from './cards';

/*
  Age in days from `createdAt` → bonus capped at +20. Fresh cards get 0;
  the bonus grows linearly until +20 at 14 days, then plateaus. Keeps
  forgotten items from drifting below noise.
*/
export function ageBonus(createdAt: string): number {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return 0;
  const days = differenceInDays(new Date(), parsed);
  if (days <= 0) return 0;
  if (days >= 14) return 20;
  return Math.round((days / 14) * 20);
}

/*
  Per-kind severity bump. Kept as a single function so the dial lives in
  one place — adjust here when a kind needs to weigh heavier or lighter.
*/
export function severityBonus(
  kind: CardKind,
  row: { severity?: string | null; urgency?: string | null; lead_time_tier?: string | null },
): number {
  if (kind === 'risk') {
    if (row.severity === 'critical') return 15;
    if (row.severity === 'high') return 8;
    return 0;
  }
  if (kind === 'decision') {
    if (row.urgency === 'critical') return 15;
    if (row.urgency === 'high') return 8;
    return 0;
  }
  if (kind === 'day') {
    // Lead-time tier 'big' deserves more heat than 'medium'.
    if (row.lead_time_tier === 'big') return 12;
    if (row.lead_time_tier === 'medium') return 6;
    return 0;
  }
  return 0;
}

export function urgencyScore(
  kind: CardKind,
  createdAt: string,
  row: { severity?: string | null; urgency?: string | null; lead_time_tier?: string | null },
): number {
  return Math.min(100, baseWeight[kind] + ageBonus(createdAt) + severityBonus(kind, row));
}
