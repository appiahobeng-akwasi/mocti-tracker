import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;
type Outcome = Tables<'outcomes'>;
type Risk = Tables<'risks'>;
type Decision = Tables<'decisions'>;
type Highlight = Tables<'weekly_highlights'>;

/*
  Minister's weekly board. Single page the Minister opens on Monday:

    - Top 5 wins / highlights      (curated by admins, time-boxed)
    - Top 5 risks needing attention (highest severity x likelihood, open)
    - Top 5 decisions needed        (status='pending', urgent first)
    - Outcomes strip per workstream (target vs current, this quarter)

  Everything is auto-derived from the underlying tables; admins curate by
  managing the rows in /admin/delivery?tab=highlights, /admin/delivery?tab=risks, /admin/delivery?tab=decisions,
  /admin/delivery?tab=outcomes.
*/
export function BoardPage() {
  return (
    <PageShell active="board">
      <div className="px-4 py-8 sm:px-8">
        <BoardContent />
      </div>
    </PageShell>
  );
}

const RISK_SEVERITY_WEIGHT: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const RISK_LIKELIHOOD_WEIGHT: Record<string, number> = {
  almost_certain: 4,
  likely: 3,
  possible: 2,
  rare: 1,
};

const URGENCY_WEIGHT: Record<string, number> = {
  urgent: 4,
  high: 3,
  normal: 2,
  low: 1,
};

function currentQuarter(d: Date = new Date()): string {
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}

function BoardContent() {
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const today = format(new Date(), 'yyyy-MM-dd');
    const q = currentQuarter();
    const [pillarsR, hlR, risksR, decisionsR, outcomesR] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('weekly_highlights')
        .select('*')
        .lte('featured_from', today)
        .gte('featured_until', today)
        .order('created_at', { ascending: false })
        .limit(5),
      supabase
        .from('risks')
        .select('*')
        .neq('status', 'closed')
        .order('updated_at', { ascending: false }),
      supabase
        .from('decisions')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
      supabase.from('outcomes').select('*').eq('quarter', q),
    ]);

    const err =
      pillarsR.error ??
      hlR.error ??
      risksR.error ??
      decisionsR.error ??
      outcomesR.error;
    if (err) {
      setError(err.message);
      return;
    }
    setPillars(pillarsR.data ?? []);
    setHighlights(hlR.data ?? []);
    setRisks(risksR.data ?? []);
    setDecisions(decisionsR.data ?? []);
    setOutcomes(outcomesR.data ?? []);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pillarById = useMemo(() => new Map(pillars.map((p) => [p.id, p])), [pillars]);

  const topRisks = useMemo(
    () =>
      [...risks]
        .sort((a, b) => {
          const aw = (RISK_SEVERITY_WEIGHT[a.severity] ?? 0) * (RISK_LIKELIHOOD_WEIGHT[a.likelihood] ?? 0);
          const bw = (RISK_SEVERITY_WEIGHT[b.severity] ?? 0) * (RISK_LIKELIHOOD_WEIGHT[b.likelihood] ?? 0);
          return bw - aw;
        })
        .slice(0, 5),
    [risks],
  );

  const topDecisions = useMemo(
    () =>
      [...decisions]
        .sort((a, b) => (URGENCY_WEIGHT[b.urgency] ?? 0) - (URGENCY_WEIGHT[a.urgency] ?? 0))
        .slice(0, 5),
    [decisions],
  );

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load the board: {error}
      </p>
    );
  }

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-text-2">Delivery board</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            The week, at a glance
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            What's working, what's at risk, what's waiting on a decision, and
            how the four workstreams are tracking against their quarterly outcomes.
          </p>
        </div>
        <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
          {format(new Date(), 'EEEE · d MMMM yyyy')} · {currentQuarter()}
        </p>
      </div>

      {!loaded ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="card h-[320px] animate-pulse" />
          <div className="card h-[320px] animate-pulse" />
          <div className="card h-[320px] animate-pulse" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <WinsCard highlights={highlights} pillarById={pillarById} />
          <RisksCard risks={topRisks} pillarById={pillarById} />
          <DecisionsCard decisions={topDecisions} pillarById={pillarById} />
        </div>
      )}

      {loaded && (
        <OutcomesStrip pillars={pillars} outcomes={outcomes} />
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Wins / Highlights
// -----------------------------------------------------------------------------

function WinsCard({
  highlights,
  pillarById,
}: {
  highlights: Highlight[];
  pillarById: Map<string, Pillar>;
}) {
  return (
    <div className="card flex flex-col overflow-hidden">
      <CardHeader
        kicker="01"
        title="This week's wins"
        sub="Curated by the delivery team"
        accent="bg-status-on-track"
      />
      <ul className="flex-1 divide-y divide-border-soft">
        {highlights.length === 0 ? (
          <li className="p-5 text-[13px] text-muted">
            No highlights posted this week.{' '}
            <a href="/admin/delivery?tab=highlights" className="text-accent hover:underline">
              Add some
            </a>
            .
          </li>
        ) : (
          highlights.map((h) => {
            const pillar = h.pillar_id ? pillarById.get(h.pillar_id) : null;
            return (
              <li key={h.id} className="p-5">
                <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
                  <KindBadge kind={h.kind} />
                  {pillar && (
                    <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-text-2">
                      {pillar.num}
                    </span>
                  )}
                </p>
                <p className="mt-1.5 text-[15px] font-bold leading-snug text-text">
                  {h.title}
                </p>
                {h.body && (
                  <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">
                    {h.body}
                  </p>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function KindBadge({ kind }: { kind: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    win: { label: 'Win', cls: 'bg-status-on-track/15 text-status-on-track' },
    milestone: { label: 'Milestone', cls: 'bg-status-done/15 text-status-done' },
    external_event: { label: 'External', cls: 'bg-accent/15 text-accent' },
  };
  const m = map[kind] ?? { label: kind, cls: 'bg-surface-3 text-text-2' };
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.1em] ${m.cls}`}>
      {m.label}
    </span>
  );
}

// -----------------------------------------------------------------------------
// Risks
// -----------------------------------------------------------------------------

function RisksCard({
  risks,
  pillarById,
}: {
  risks: Risk[];
  pillarById: Map<string, Pillar>;
}) {
  return (
    <div className="card flex flex-col overflow-hidden">
      <CardHeader
        kicker="02"
        title="Top risks"
        sub="Severity × likelihood, open"
        accent="bg-status-at-risk"
      />
      <ul className="flex-1 divide-y divide-border-soft">
        {risks.length === 0 ? (
          <li className="p-5 text-[13px] text-muted">
            Nothing flagged.{' '}
            <a href="/admin/delivery?tab=risks" className="text-accent hover:underline">
              Manage register
            </a>
            .
          </li>
        ) : (
          risks.map((r) => {
            const pillar = r.pillar_id ? pillarById.get(r.pillar_id) : null;
            return (
              <li key={r.id} className="p-5">
                <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
                  <SeverityBadge severity={r.severity} />
                  <span className="text-text-2">·</span>
                  <span className="text-text-2">{r.likelihood.replace('_', ' ')}</span>
                  {pillar && (
                    <span className="ml-auto rounded-sm bg-surface-2 px-1.5 py-0.5 text-text-2">
                      {pillar.num}
                    </span>
                  )}
                </p>
                <p className="mt-1.5 text-[14.5px] font-bold leading-snug text-text">
                  {r.title}
                </p>
                {r.mitigation && (
                  <p className="mt-1 text-[12px] leading-relaxed text-text-2">
                    <span className="font-mono uppercase tracking-[0.06em] text-muted">
                      Mitigation:{' '}
                    </span>
                    {r.mitigation}
                  </p>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, string> = {
    critical: 'bg-status-blocked/20 text-status-blocked',
    high: 'bg-status-blocked/10 text-status-blocked',
    medium: 'bg-status-at-risk/15 text-status-at-risk',
    low: 'bg-surface-3 text-text-2',
  };
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.1em] ${map[severity] ?? 'bg-surface-3 text-text-2'}`}
    >
      {severity}
    </span>
  );
}

// -----------------------------------------------------------------------------
// Decisions needed
// -----------------------------------------------------------------------------

function DecisionsCard({
  decisions,
  pillarById,
}: {
  decisions: Decision[];
  pillarById: Map<string, Pillar>;
}) {
  return (
    <div className="card flex flex-col overflow-hidden">
      <CardHeader
        kicker="03"
        title="Decisions needed"
        sub="Pending, urgent first"
        accent="bg-accent"
      />
      <ul className="flex-1 divide-y divide-border-soft">
        {decisions.length === 0 ? (
          <li className="p-5 text-[13px] text-muted">
            No pending decisions.{' '}
            <a href="/admin/delivery?tab=decisions" className="text-accent hover:underline">
              Manage log
            </a>
            .
          </li>
        ) : (
          decisions.map((d) => {
            const pillar = d.pillar_id ? pillarById.get(d.pillar_id) : null;
            return (
              <li key={d.id} className="p-5">
                <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
                  <UrgencyBadge urgency={d.urgency} />
                  {pillar && (
                    <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 text-text-2">
                      {pillar.num}
                    </span>
                  )}
                  <span className="ml-auto text-muted">
                    Raised {format(parseISO(d.created_at), 'd MMM')}
                  </span>
                </p>
                <p className="mt-1.5 text-[14.5px] font-bold leading-snug text-text">
                  {d.title}
                </p>
                {d.rationale && (
                  <p className="mt-1 text-[12px] leading-relaxed text-text-2">
                    {d.rationale}
                  </p>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function UrgencyBadge({ urgency }: { urgency: string }) {
  const map: Record<string, string> = {
    urgent: 'bg-status-blocked/15 text-status-blocked',
    high: 'bg-status-at-risk/15 text-status-at-risk',
    normal: 'bg-accent/10 text-accent',
    low: 'bg-surface-3 text-text-2',
  };
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.1em] ${map[urgency] ?? 'bg-surface-3 text-text-2'}`}
    >
      {urgency}
    </span>
  );
}

// -----------------------------------------------------------------------------
// Outcomes strip
// -----------------------------------------------------------------------------

function OutcomesStrip({
  pillars,
  outcomes,
}: {
  pillars: Pillar[];
  outcomes: Outcome[];
}) {
  const byPillar = useMemo(() => {
    const map = new Map<string, Outcome[]>();
    for (const o of outcomes) {
      if (!o.pillar_id) continue;
      const list = map.get(o.pillar_id) ?? [];
      list.push(o);
      map.set(o.pillar_id, list);
    }
    return map;
  }, [outcomes]);

  return (
    <section className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="kicker">04 · Outcomes</p>
          <h2 className="mt-1 text-[22px] font-bold tracking-[-0.01em] text-text">
            Where each workstream stands this quarter
          </h2>
        </div>
        <a
          href="/admin/delivery?tab=outcomes"
          className="kicker text-accent transition-opacity hover:opacity-80"
        >
          Manage outcomes →
        </a>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {pillars.map((p) => {
          const list = byPillar.get(p.id) ?? [];
          return (
            <div key={p.id} className="card overflow-hidden">
              <div className="border-b border-border bg-surface-2 px-4 py-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-accent">
                  {p.num}
                </p>
                <p className="mt-0.5 text-[15px] font-bold text-text">{p.name}</p>
              </div>
              <ul className="p-3">
                {list.length === 0 ? (
                  <li className="px-2 py-3 text-[12px] text-muted">
                    No outcomes set.
                  </li>
                ) : (
                  list.map((o) => <OutcomeRow key={o.id} outcome={o} />)
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function OutcomeRow({ outcome }: { outcome: Outcome }) {
  const pct = useMemo(() => {
    if (
      outcome.target_value == null ||
      outcome.current_value == null ||
      outcome.target_value === 0
    ) {
      return null;
    }
    return Math.min(1, outcome.current_value / outcome.target_value);
  }, [outcome.target_value, outcome.current_value]);

  return (
    <li className="rounded-md px-2 py-2.5 transition-colors hover:bg-surface-2">
      <p className="flex items-start justify-between gap-2 text-[13px] font-bold leading-tight text-text">
        <span className="min-w-0">{outcome.title}</span>
        <OutcomeStatusBadge status={outcome.status} />
      </p>
      {pct !== null && outcome.target_value != null && outcome.current_value != null && (
        <div className="mt-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-soft">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${pct * 100}%` }}
            />
          </div>
          <p className="mt-1 font-mono text-[10.5px] text-text-2">
            {formatMetric(outcome.current_value, outcome.metric_unit)} of{' '}
            {formatMetric(outcome.target_value, outcome.metric_unit)}
          </p>
        </div>
      )}
    </li>
  );
}

function formatMetric(value: number, unit: string | null | undefined): string {
  if (unit === 'USD' || unit === '$') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(value);
  }
  if (unit === '%') return `${value}%`;
  const formatted = new Intl.NumberFormat('en-US').format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

function OutcomeStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    on_track: { label: 'on track', cls: 'bg-status-on-track/15 text-status-on-track' },
    at_risk: { label: 'at risk', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    behind: { label: 'behind', cls: 'bg-status-blocked/15 text-status-blocked' },
    achieved: { label: 'achieved', cls: 'bg-status-done/15 text-status-done' },
    paused: { label: 'paused', cls: 'bg-surface-3 text-text-2' },
  };
  const m = map[status] ?? { label: status, cls: 'bg-surface-3 text-text-2' };
  return (
    <span
      className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

// -----------------------------------------------------------------------------
// Shared card chrome
// -----------------------------------------------------------------------------

function CardHeader({
  kicker,
  title,
  sub,
  accent,
}: {
  kicker: string;
  title: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="border-b border-border px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className={`block h-2 w-2 rounded-full ${accent}`} aria-hidden />
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-2">
          {kicker}
        </p>
      </div>
      <h2 className="mt-1.5 text-[17px] font-bold tracking-[-0.005em] text-text">
        {title}
      </h2>
      <p className="mt-0.5 text-[11.5px] text-text-2">{sub}</p>
    </div>
  );
}
