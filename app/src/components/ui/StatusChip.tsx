import { StateBadge } from './StateBadge';

/*
  Small chip for the draft/published/rejected lifecycle on the 27
  proposable tables. Wraps StateBadge so the visual stays in the same
  family as the rest of the app. Published records render NOTHING
  (callers should `{record.publish_status !== 'published' && <StatusChip … />}`)
  so the chip only shows on non-default states.
*/
type Status = 'draft' | 'published' | 'rejected';

const STATE_MAP: Record<Status, { state: string; label: string }> = {
  draft:     { state: 'at_risk', label: 'draft' },
  published: { state: 'done',    label: 'published' },
  rejected:  { state: 'blocked', label: 'rejected' },
};

export function StatusChip({ status }: { status: string }) {
  const key = (STATE_MAP[status as Status] ? (status as Status) : 'published');
  const { state, label } = STATE_MAP[key];
  return <StateBadge state={state} label={label} />;
}
