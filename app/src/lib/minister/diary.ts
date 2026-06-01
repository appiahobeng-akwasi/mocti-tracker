import type { Tables } from '../database.types';

export type Booking = Tables<'minister_bookings'>;
export type BookingEvent = Tables<'minister_booking_events'>;
export type DiaryBlock = Tables<'minister_blocks'>;

export const ENGAGEMENT_TYPES = [
  'one_on_one', 'progress_check_in', 'feedback',
  'deep_dive', 'team_meeting', 'workshop', 'planning',
] as const;
export type EngagementType = (typeof ENGAGEMENT_TYPES)[number];

export const ENGAGEMENT_LABEL: Record<EngagementType, string> = {
  one_on_one: 'One-on-one',
  progress_check_in: 'Progress check-in',
  feedback: 'Feedback',
  deep_dive: 'Deep dive',
  team_meeting: 'Team meeting',
  workshop: 'Workshop',
  planning: 'Planning',
};

// Calendar colour per engagement type (hex; readable on the light theme).
export const ENGAGEMENT_COLOUR: Record<EngagementType, string> = {
  one_on_one: '#3b82f6',
  progress_check_in: '#0ea5e9',
  feedback: '#f59e0b',
  deep_dive: '#16a34a',
  team_meeting: '#8b5cf6',
  workshop: '#ec4899',
  planning: '#64748b',
};

export function engagementLabel(t: string | null): string {
  return t && t in ENGAGEMENT_LABEL ? ENGAGEMENT_LABEL[t as EngagementType] : 'Meeting';
}
export function engagementColour(t: string | null): string {
  return t && t in ENGAGEMENT_COLOUR ? ENGAGEMENT_COLOUR[t as EngagementType] : '#64748b';
}

// Status → StateBadge state + label (mirrors the existing BookingStatusBadge).
export const BOOKING_STATE: Record<string, { state: string; label: string }> = {
  requested: { state: 'at_risk', label: 'pending' },
  approved: { state: 'on_track', label: 'approved' },
  declined: { state: 'blocked', label: 'declined' },
  cancelled: { state: 'dim', label: 'cancelled' },
  merged: { state: 'dim', label: 'merged' },
};

export const ACTION_VERB: Record<string, string> = {
  requested: 'requested', approved: 'approved', declined: 'declined',
  rescheduled: 'rescheduled', changed: 'changed', cancelled: 'cancelled',
  merged: 'merged', blocked: 'blocked', noted: 'noted',
};
