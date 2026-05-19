import { differenceInCalendarDays, parseISO } from 'date-fns';

/*
  Lead-time logic for advocacy days. Brief, section 8.

  Tiers and their alert windows (the day starts firing alerts when there
  are this many days or fewer left):

    big    -> 21 days
    medium -> 14 days
    small  -> 7  days

  The on-screen state is:

    green  -> production_status is 'ready' or 'published'
    amber  -> production_status is 'in_production'
    red    -> 'not_started' AND inside the tier's window (urgent)
    muted  -> 'not_started' but outside the window, or 'skipped'

  The alert state is computed at render time; no state is persisted.
*/

export type LeadTimeTier = 'big' | 'medium' | 'small';
export type ProductionStatus =
  | 'not_started'
  | 'in_production'
  | 'ready'
  | 'published'
  | 'skipped';

export type AlertState = 'green' | 'amber' | 'red' | 'muted';

export const TIER_WINDOW_DAYS: Record<LeadTimeTier, number> = {
  big: 21,
  medium: 14,
  small: 7,
};

export function daysRemaining(date: string, today: Date = new Date()): number {
  return differenceInCalendarDays(parseISO(date), today);
}

export function alertState({
  date,
  tier,
  status,
  today = new Date(),
}: {
  date: string;
  tier: LeadTimeTier;
  status: ProductionStatus;
  today?: Date;
}): AlertState {
  if (status === 'ready' || status === 'published') return 'green';
  if (status === 'in_production') return 'amber';
  if (status === 'skipped') return 'muted';

  const remaining = daysRemaining(date, today);
  if (remaining < 0) return 'muted';
  if (remaining <= TIER_WINDOW_DAYS[tier]) return 'red';
  return 'muted';
}

export function tierLabel(tier: LeadTimeTier): string {
  return tier.toUpperCase();
}
