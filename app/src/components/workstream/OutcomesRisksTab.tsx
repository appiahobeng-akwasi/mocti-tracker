import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../AuthGate';
import type { Tables } from '../../lib/database.types';
import { SectionHeader } from './StatusStrip';
import { StateBadge } from '../ui/StateBadge';
import { ProposeDeliveryModal, type DeliveryKind } from './ProposeDeliveryModal';

type Outcome = Tables<'outcomes'>;
type Risk = Tables<'risks'>;
type Decision = Tables<'decisions'>;
type Highlight = Tables<'weekly_highlights'>;

/*
  Per-pillar Outcomes & Risks panel — appears as the last tab in every
  workstream hub. Pulls the Phase-3 delivery layer (outcomes / risks /
  decisions / weekly highlights) filtered to this pillar so the team
  sees its targets, register, and pending calls all in one place.

  Read-only here; admins edit at /admin/delivery via the deep-link.
*/
export function OutcomesRisksTab({ pillarId }: { pillarId: string }) {
  const { session, can } = useAuth();
  // Outcomes/risks/decisions/highlights live in Family A — they carry pillar_id
  // directly. Edit access maps to can.editWorkstream(pillarId).
  const isAdmin = can.editWorkstream(pillarId);
  const canPropose = can.proposeInWorkstream(pillarId);
  // Proposers see propose buttons + Banner; admins see the deep-link to the
  // full editor instead.
  const proposeOnly = !isAdmin && canPropose;
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [proposeKind, setProposeKind] = useState<DeliveryKind | null>(null);

  const load = async () => {
    const [o, r, d, h] = await Promise.all([
      supabase
        .from('outcomes')
        .select('*')
        .eq('pillar_id', pillarId)
        .order('quarter', { ascending: false }),
      supabase
        .from('risks')
        .select('*')
        .eq('pillar_id', pillarId)
        .neq('status', 'closed')
        .order('severity', { ascending: false }),
      supabase
        .from('decisions')
        .select('*')
        .eq('pillar_id', pillarId)
        .order('urgency', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('weekly_highlights')
        .select('*')
        .eq('pillar_id', pillarId)
        .gte('featured_until', new Date().toISOString().slice(0, 10))
        .order('featured_from', { ascending: false }),
    ]);
    setOutcomes((o.data ?? []) as Outcome[]);
    setRisks((r.data ?? []) as Risk[]);
    setDecisions((d.data ?? []) as Decision[]);
    setHighlights((h.data ?? []) as Highlight[]);
    setLoaded(true);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) {
        setLoaded(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pillarId]);

  if (!loaded) {
    return <div className="card h-[260px] animate-pulse" />;
  }

  const isEmpty =
    outcomes.length === 0 &&
    risks.length === 0 &&
    decisions.length === 0 &&
    highlights.length === 0;

  if (isEmpty) {
    return (
      <>
        <div className="card flex flex-col items-center justify-center px-8 py-12 text-center">
          <p className="kicker mb-2 text-text-2">Not yet populated</p>
          <h3 className="text-[18px] font-bold text-text">
            No outcomes, risks, decisions, or highlights for this workstream.
          </h3>
          <p className="mt-2 max-w-md text-[13px] text-text-2">
            {isAdmin
              ? 'Open /admin/delivery to add the first ones — they’ll surface here and on the Minister’s board.'
              : proposeOnly
                ? 'Propose the first ones below — a publisher will review and approve.'
                : 'Ask an admin to populate the delivery layer at /admin/delivery — they’ll show up here automatically.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {isAdmin && (
              <a
                href="/admin/delivery"
                className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2.5 text-[13.5px] font-medium text-surface transition-colors hover:bg-text/85"
              >
                Open delivery editor
              </a>
            )}
            {proposeOnly && (
              <>
                <ProposeButton kind="outcome" onClick={() => setProposeKind('outcome')} />
                <ProposeButton kind="risk" onClick={() => setProposeKind('risk')} />
                <ProposeButton kind="decision" onClick={() => setProposeKind('decision')} />
                <ProposeButton kind="highlight" onClick={() => setProposeKind('highlight')} />
              </>
            )}
          </div>
        </div>
        {proposeKind && (
          <ProposeDeliveryModal
            open
            kind={proposeKind}
            pillarId={pillarId}
            currentUserId={session.user.id}
            onClose={() => setProposeKind(null)}
            onSaved={() => {
              setProposeKind(null);
              void load();
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        {isAdmin && (
          <a
            href={`/admin/delivery?tab=outcomes`}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
          >
            Edit at /admin/delivery →
          </a>
        )}
        {proposeOnly && (
          <>
            <ProposeButton kind="outcome" onClick={() => setProposeKind('outcome')} />
            <ProposeButton kind="risk" onClick={() => setProposeKind('risk')} />
            <ProposeButton kind="decision" onClick={() => setProposeKind('decision')} />
            <ProposeButton kind="highlight" onClick={() => setProposeKind('highlight')} />
          </>
        )}
      </div>

      <OutcomesSection rows={outcomes} />
      <RisksSection rows={risks} />
      <DecisionsSection rows={decisions} />
      <HighlightsSection rows={highlights} />

      {proposeKind && (
        <ProposeDeliveryModal
          open
          kind={proposeKind}
          pillarId={pillarId}
          currentUserId={session.user.id}
          onClose={() => setProposeKind(null)}
          onSaved={() => {
            setProposeKind(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function ProposeButton({
  kind,
  onClick,
}: {
  kind: DeliveryKind;
  onClick: () => void;
}) {
  const labels: Record<DeliveryKind, string> = {
    outcome: 'Propose outcome',
    risk: 'Propose risk',
    decision: 'Propose decision',
    highlight: 'Propose highlight',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:bg-surface-2 hover:text-accent"
    >
      <span aria-hidden>+</span> {labels[kind]}
    </button>
  );
}

function OutcomesSection({ rows }: { rows: Outcome[] }) {
  return (
    <section>
      <SectionHeader
        title={`Outcomes (${rows.length})`}
        description="Quarterly measurable targets. Progress bars show value vs target."
      />
      {rows.length === 0 ? (
        <p className="card px-5 py-6 text-center font-mono text-[11.5px] text-muted">No outcomes set yet.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((o) => {
            const pct =
              o.target_value != null && o.current_value != null && o.target_value > 0
                ? Math.min(1, o.current_value / o.target_value)
                : null;
            return (
              <div key={o.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-text">{o.title}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                      {o.quarter}
                      {o.metric_unit ? ` · ${o.metric_unit}` : ''}
                    </p>
                  </div>
                  <StateBadge state={o.status} />
                </div>
                {o.description && (
                  <p className="mt-2 text-[12.5px] leading-relaxed text-text-2">{o.description}</p>
                )}
                {pct !== null && (
                  <>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-border-soft">
                      <div className="h-full rounded-full bg-text" style={{ width: `${pct * 100}%` }} />
                    </div>
                    <p className="mt-1 font-mono text-[10.5px] tabular-nums text-text-2">
                      {formatMetric(o.current_value!, o.metric_unit)} /{' '}
                      {formatMetric(o.target_value!, o.metric_unit)}
                      {' · '}
                      {Math.round(pct * 100)}%
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function RisksSection({ rows }: { rows: Risk[] }) {
  return (
    <section>
      <SectionHeader
        title={`Open risks (${rows.length})`}
        description="Severity × likelihood with owner and target close date. Critical/high at the top."
      />
      {rows.length === 0 ? (
        <p className="card px-5 py-6 text-center font-mono text-[11.5px] text-muted">No open risks.</p>
      ) : (
        <div className="card divide-y divide-border-soft">
          {rows.map((r) => (
            <div key={r.id} className="px-5 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <p className="text-[13.5px] font-bold text-text">{r.title}</p>
                <div className="flex items-center gap-2">
                  <StateBadge state={r.severity} />
                  <span className="font-mono text-[10.5px] text-text-2">
                    likelihood: {r.likelihood}
                  </span>
                </div>
              </div>
              {r.description && (
                <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">{r.description}</p>
              )}
              <p className="mt-1 font-mono text-[10.5px] text-muted">
                {r.category}
                {r.target_close_date && ` · target close ${format(parseISO(r.target_close_date), 'd MMM yyyy')}`}
              </p>
              {r.mitigation && (
                <p className="mt-1 font-mono text-[10.5px] text-text-2">
                  <span className="text-muted">Mitigation: </span>
                  {r.mitigation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DecisionsSection({ rows }: { rows: Decision[] }) {
  const pending = rows.filter((d) => d.status === 'pending');
  const made = rows.filter((d) => d.status === 'made');

  return (
    <section>
      <SectionHeader
        title={`Decisions (${pending.length} pending · ${made.length} made)`}
        description="Calls the team owes the Minister or has already taken. Pending sorted by urgency."
      />
      {rows.length === 0 ? (
        <p className="card px-5 py-6 text-center font-mono text-[11.5px] text-muted">No decisions logged.</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <DecisionColumn heading="Pending" rows={pending} />
          <DecisionColumn heading="Made / deferred" rows={made.concat(rows.filter((d) => d.status === 'deferred' || d.status === 'withdrawn'))} />
        </div>
      )}
    </section>
  );
}

function DecisionColumn({ heading, rows }: { heading: string; rows: Decision[] }) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-border bg-surface-2 px-4 py-2.5">
        <p className="text-[13px] font-extrabold text-text">{heading}</p>
        <p className="font-mono text-[10.5px] text-text-2">{rows.length} {rows.length === 1 ? 'item' : 'items'}</p>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center font-mono text-[10.5px] text-muted">—</p>
      ) : (
        <ul className="divide-y divide-border-soft">
          {rows.map((d) => (
            <li key={d.id} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[13px] font-bold text-text">{d.title}</p>
                <StateBadge state={d.urgency} />
              </div>
              {d.rationale && (
                <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">{d.rationale}</p>
              )}
              {d.decided_by && (
                <p className="mt-1 font-mono text-[10.5px] text-muted">
                  Decided by: {d.decided_by}
                  {d.decision_date && ` · ${format(parseISO(d.decision_date), 'd MMM yyyy')}`}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HighlightsSection({ rows }: { rows: Highlight[] }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <SectionHeader
        title={`This week's highlights (${rows.length})`}
        description="Curated wins and milestones surfaced on the Minister's board."
      />
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((h) => (
          <div key={h.id} className="card p-4">
            <p className="kicker mb-1 text-text-2">{h.kind}</p>
            <p className="text-[13.5px] font-semibold text-text">{h.title}</p>
            {h.body && (
              <p className="mt-1 text-[12.5px] leading-relaxed text-text-2">{h.body}</p>
            )}
          </div>
        ))}
      </div>
    </section>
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
