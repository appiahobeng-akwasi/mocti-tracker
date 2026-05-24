import type { ReactNode } from 'react';

export interface StatusKpi {
  label: string;
  value: number | string | null | undefined;
  hint?: string;
  tone?: 'default' | 'positive' | 'warning' | 'blocked' | 'accent';
}

/*
  "Status at a glance" strip — first thing the team sees when they
  land on a workstream hub. 4–6 KPI tiles in a single row that wrap on
  narrow screens. Tones colour the value so the eye lands on it
  immediately.

  Designed to be filled by each pillar's hub with their own metric
  picks (e.g. P2 uses partner counts, P3 uses message + KPI counts).
*/
export function StatusStrip({ kpis }: { kpis: StatusKpi[] }) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {kpis.map((k, i) => (
        <KpiTile key={i} kpi={k} />
      ))}
    </div>
  );
}

function KpiTile({ kpi }: { kpi: StatusKpi }) {
  const tone = kpi.tone ?? 'default';
  const colour =
    tone === 'positive'
      ? 'text-status-on-track'
      : tone === 'warning'
        ? 'text-status-at-risk'
        : tone === 'blocked'
          ? 'text-status-blocked'
          : tone === 'accent'
            ? 'text-accent'
            : 'text-text';
  return (
    <div className="card flex flex-col px-4 py-3.5">
      <p className="kicker text-text-2">{kpi.label}</p>
      <p
        className={`mt-1 text-[24px] font-extrabold leading-none tracking-[-0.02em] tabular-nums ${colour}`}
      >
        {kpi.value === null || kpi.value === undefined ? '—' : kpi.value}
      </p>
      {kpi.hint && (
        <p className="mt-1 font-mono text-[10.5px] text-text-2">{kpi.hint}</p>
      )}
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  right,
}: {
  title: string;
  description?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-[20px] font-extrabold text-text">{title}</h2>
        {description && (
          <p className="mt-0.5 max-w-2xl text-[12.5px] leading-relaxed text-text-2">
            {description}
          </p>
        )}
      </div>
      {right && <div>{right}</div>}
    </div>
  );
}
