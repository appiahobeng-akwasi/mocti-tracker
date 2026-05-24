import type { ReactNode } from 'react';

export interface StatusKpi {
  label: string;
  value: number | string | null | undefined;
  hint?: string;
  /*
    Tone is now a soft semantic hint, not a colour. The visual
    treatment is intentionally identical across tones — the number sits
    in primary ink, the label in muted. Status earns colour only via
    the StateBadge component, never on the KPI number itself.
  */
  tone?: 'default' | 'positive' | 'warning' | 'blocked' | 'accent';
}

/*
  "Status at a glance" strip — first thing the team sees when they
  land on a workstream hub. 4–6 KPI tiles in a single hairline-grid
  container. Ramp-style: all tiles look identical, typography carries
  the hierarchy, no colour is wasted on decoration.
*/
export function StatusStrip({ kpis }: { kpis: StatusKpi[] }) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-5">
      {kpis.map((k, i) => (
        <KpiTile key={i} kpi={k} />
      ))}
    </div>
  );
}

function KpiTile({ kpi }: { kpi: StatusKpi }) {
  return (
    <div className="bg-surface px-5 py-4">
      <p className="text-[12.5px] font-medium text-text-2">{kpi.label}</p>
      <p className="mt-2 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-text">
        {kpi.value === null || kpi.value === undefined ? '—' : kpi.value}
      </p>
      {kpi.hint && (
        <p className="mt-2 text-[11.5px] leading-snug text-muted">{kpi.hint}</p>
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
