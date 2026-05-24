import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type Closure = Tables<'engagement_closures'>;
type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;

const OUTCOMES = ['all', 'won', 'lost', 'withdrawn', 'paused'] as const;

const OUTCOME_TONES: Record<string, string> = {
  won: 'bg-status-on-track/15 text-status-on-track',
  lost: 'bg-status-blocked/15 text-status-blocked',
  withdrawn: 'bg-surface-3 text-text-2',
  paused: 'bg-status-at-risk/15 text-status-at-risk',
};

/*
  Lessons-learned register. Every closed engagement (won, lost,
  withdrawn, paused) with its debrief summary, lessons learned, and
  would-pursue-again flag. The institutional memory we point new team
  members at when they ask "what happened with X funder?".
*/
export function ClosuresAggregator() {
  const [closures, setClosures] = useState<Closure[]>([]);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof OUTCOMES)[number]>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [c, e, p] = await Promise.all([
        supabase.from('engagement_closures').select('*').order('closed_at', { ascending: false }),
        supabase.from('pipeline_engagements').select('id, partner_id, track_or_theme'),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setClosures((c.data ?? []) as Closure[]);
      setEngagements((e.data ?? []) as Engagement[]);
      setPartners((p.data ?? []) as Partner[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const engagementMap = useMemo(
    () => new Map(engagements.map((e) => [e.id, e])),
    [engagements],
  );
  const partnerName = useMemo(
    () => new Map(partners.map((p) => [p.id, p.name])),
    [partners],
  );

  const totals = useMemo(() => {
    const t = { won: 0, lost: 0, withdrawn: 0, paused: 0 };
    let amountWon = 0;
    for (const c of closures) {
      const o = c.outcome as keyof typeof t;
      if (o in t) t[o]++;
      if (c.outcome === 'won') amountWon += Number(c.amount_won_usd ?? 0);
    }
    return { ...t, amountWon };
  }, [closures]);

  const filtered = useMemo(
    () => (filter === 'all' ? closures : closures.filter((c) => c.outcome === filter)),
    [closures, filter],
  );

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading closures…</p>;
  }

  return (
    <div className="space-y-6">
      <section>
        <p className="kicker mb-3 text-text-2">Outcome totals</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <TotalTile label="Won" value={totals.won} tone="text-status-on-track" />
          <TotalTile label="Lost" value={totals.lost} tone="text-status-blocked" />
          <TotalTile label="Withdrawn" value={totals.withdrawn} tone="text-text-2" />
          <TotalTile label="Paused" value={totals.paused} tone="text-status-at-risk" />
          <div className="card px-4 py-3.5">
            <p className="kicker text-text-2">Amount won</p>
            <p className="mt-1 text-[20px] font-extrabold tabular-nums text-status-on-track">
              {formatUsdShort(totals.amountWon)}
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="kicker text-text-2">Filter</p>
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setFilter(o)}
              className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
                filter === o
                  ? 'bg-accent text-white'
                  : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
              }`}
            >
              {o}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="card px-5 py-8 text-center text-[13px] text-muted">
            No closures match that filter.
          </p>
        ) : (
          <ol className="space-y-3">
            {filtered.map((c) => {
              const eng = engagementMap.get(c.engagement_id);
              const partner = eng?.partner_id ? partnerName.get(eng.partner_id) ?? '—' : '—';
              return (
                <li key={c.id} className="card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-extrabold text-text">{partner}</p>
                      {eng?.track_or_theme && (
                        <p className="font-mono text-[10.5px] text-muted">{eng.track_or_theme}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                          OUTCOME_TONES[c.outcome] ?? 'bg-surface-3 text-text-2'
                        }`}
                      >
                        {c.outcome}
                      </span>
                      {c.outcome === 'won' && c.amount_won_usd != null && (
                        <span className="font-mono text-[11.5px] tabular-nums text-status-on-track">
                          {formatUsdShort(Number(c.amount_won_usd))}
                        </span>
                      )}
                    </div>
                  </div>
                  {c.debrief_summary && (
                    <p className="mt-2 text-[12.5px] leading-relaxed text-text">{c.debrief_summary}</p>
                  )}
                  {c.lessons_learned && (
                    <p className="mt-1.5 font-mono text-[11px] text-text-2">
                      <span className="text-muted">Lessons: </span>
                      {c.lessons_learned}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted">
                    <span>Closed {format(parseISO(c.closed_at), 'd MMM yyyy')}</span>
                    {c.would_pursue_again != null && (
                      <span className={c.would_pursue_again ? 'text-status-on-track' : 'text-status-blocked'}>
                        {c.would_pursue_again ? '✓ Would pursue again' : '✗ Would not pursue again'}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

function TotalTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="kicker text-text-2">{label}</p>
      <p className={`mt-1 text-[20px] font-extrabold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function formatUsdShort(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}
