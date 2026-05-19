import type { AlertState, LeadTimeTier } from './leadTime';

const STATE_CLASSES: Record<AlertState, string> = {
  green: 'bg-status-on-track',
  amber: 'bg-status-at-risk',
  red: 'bg-status-blocked',
  muted: 'bg-dim',
};

const TIER_LABELS: Record<LeadTimeTier, string> = {
  big: 'Big',
  medium: 'Medium',
  small: 'Small',
};

const STATE_LABELS: Record<AlertState, string> = {
  green: 'Ready',
  amber: 'In production',
  red: 'Action needed',
  muted: 'Watching',
};

export function AlertDot({ state }: { state: AlertState }) {
  return (
    <span
      aria-label={STATE_LABELS[state]}
      title={STATE_LABELS[state]}
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${STATE_CLASSES[state]}`}
    />
  );
}

export function TierPill({ tier }: { tier: LeadTimeTier }) {
  return (
    <span className="inline-block rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-2">
      {TIER_LABELS[tier]}
    </span>
  );
}
