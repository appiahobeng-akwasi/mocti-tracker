import type { ScoreboardData } from '../../lib/home/loaders';

/*
  Empty-state scoreboard. Shown in place of HomeQueue when the user's
  inbox is zero. Team-wide numbers, last-7-day window, with a calming
  "you're clear" line + a link back to /workplan for the full picture.
*/
interface Props {
  data: ScoreboardData | null;
  loading: boolean;
}

export function EmptyScoreboard({ data, loading }: Props) {
  if (loading && !data) {
    return (
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  }
  const d = data ?? {
    outcomesHit: 0,
    committedUsd: 0,
    daysProduced: 0,
    activePartners: 0,
    decisionsResolved: 0,
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
        <Tile label="Outcomes hit" value={String(d.outcomesHit)} />
        <Tile label="Committed (7d)" value={formatUsd(d.committedUsd)} />
        <Tile label="Days produced" value={String(d.daysProduced)} />
        <Tile label="Active partners" value={String(d.activePartners)} />
        <Tile label="Decisions resolved" value={String(d.decisionsResolved)} />
      </div>
      <div className="mt-8 rounded-md border border-border bg-surface px-5 py-6 text-center">
        <p className="text-[15px] font-bold text-text">You're clear.</p>
        <p className="mt-1 text-[12.5px] text-text-2">
          Take a look at what shipped this week. Or open{' '}
          <a href="/workplan" className="text-accent underline">the full workplan</a> for the deep view.
        </p>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card px-4 py-4">
      <p className="kicker mb-1 text-text-2">{label}</p>
      <p className="text-[22px] font-extrabold tabular-nums text-text">{value}</p>
    </div>
  );
}

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}
