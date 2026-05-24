/*
  Status pill and section-head primitives shared across the three tracker
  sections. Colours follow the prototype's status convention:
    on_track -> green,  at_risk -> amber,  blocked -> red,  done -> blue
*/

export type WorkstreamStatus = 'on_track' | 'at_risk' | 'blocked' | 'done';

const LABELS: Record<WorkstreamStatus, string> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  blocked: 'Blocked',
  done: 'Done',
};

const PILL_CLASSES: Record<WorkstreamStatus, string> = {
  on_track: 'text-status-on-track bg-status-on-track/10',
  at_risk: 'text-status-at-risk bg-status-at-risk/10',
  blocked: 'text-status-blocked bg-status-blocked/10',
  done: 'text-status-done bg-status-done/10',
};

export const BORDER_CLASSES: Record<WorkstreamStatus, string> = {
  on_track: 'border-l-status-on-track',
  at_risk: 'border-l-status-at-risk',
  blocked: 'border-l-status-blocked',
  done: 'border-l-status-done',
};

export function statusLabel(status: string): string {
  return LABELS[status as WorkstreamStatus] ?? status;
}

interface StatusPillProps {
  status: string;
  label?: string;
}

export function StatusPill({ status, label }: StatusPillProps) {
  const cls = PILL_CLASSES[status as WorkstreamStatus] ?? 'text-text-2 bg-surface-3';
  return (
    <span
      className={`inline-block rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${cls}`}
    >
      {label ?? statusLabel(status)}
    </span>
  );
}

/*
  Pipeline status pill uses different copy than workstream status: 'Active',
  'Exploratory', 'TA Live', 'TA Scoping'. Mapped onto the same colour scale.
*/
const PIPELINE_PILL_CLASSES: Record<string, string> = {
  Active: PILL_CLASSES.on_track,
  Exploratory: PILL_CLASSES.at_risk,
  'TA Live': PILL_CLASSES.done,
  'TA Scoping': PILL_CLASSES.done,
  Paused: 'text-muted bg-surface-3',
};

export function PipelineStatusPill({ status }: { status: string }) {
  const cls = PIPELINE_PILL_CLASSES[status] ?? 'text-text-2 bg-surface-3';
  return (
    <span
      className={`inline-block rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${cls}`}
    >
      {status}
    </span>
  );
}

/*
  Gradient progress bar for pipeline rows. Stages: Mapped -> Engaged ->
  Pitched -> Committed -> Active. Fill width = stageIndex / (n - 1), so
  Mapped shows a small lead-in, Active fills the whole track. The fill
  itself is a left-to-right green gradient — lighter on the left,
  deeper on the right — so longer bars read as "more progress" and the
  colour leans into the "active engagement" semantics.
*/
export const STAGES = ['Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'] as const;
export type Stage = (typeof STAGES)[number];

interface StageProgressProps {
  stage: string;
}

export function StageProgress({ stage }: StageProgressProps) {
  const idx = STAGES.indexOf(stage as Stage);
  // Map the 5 discrete stages to fill widths: Mapped=10%, Engaged=32%,
  // Pitched=55%, Committed=78%, Active=100%. Anything off the scale → 0.
  const fillPct = idx >= 0 ? 10 + (idx / (STAGES.length - 1)) * 90 : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-border-soft">
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-300"
          style={{
            width: `${fillPct}%`,
            background: 'linear-gradient(90deg, #86efac 0%, #22c55e 55%, #15803d 100%)',
          }}
        />
      </div>
      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
        {stage}
      </span>
    </div>
  );
}

interface SectionHeadProps {
  kicker: string;
  title: string;
  meta?: string;
  id?: string;
}

export function SectionHead({ kicker, title, meta, id }: SectionHeadProps) {
  return (
    <div className="mb-7 flex items-end justify-between" id={id}>
      <div>
        <p className="kicker mb-2 text-accent tracking-[0.14em]">{kicker}</p>
        <h2 className="text-2xl font-bold tracking-[-0.015em] text-text">{title}</h2>
      </div>
      {meta && (
        <p className="font-mono text-[11px] text-muted text-right">{meta}</p>
      )}
    </div>
  );
}
