import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type GrantCycle = Tables<'grant_cycles'>;
type Partner = Tables<'partners'>;

/*
  Cross-partner grant cycle calendar. Lists every cycle sorted by
  application-close-date asc so soonest-closing tops the list. Past
  cycles are dimmed; cycles closing in the next 30 days get a red
  badge so the team treats them with urgency.
*/
export function CyclesAggregator() {
  const [rows, setRows] = useState<GrantCycle[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<'upcoming' | 'all'>('upcoming');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [c, p] = await Promise.all([
        supabase.from('grant_cycles').select('*').order('application_close', { ascending: true }),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setRows((c.data ?? []) as GrantCycle[]);
      setPartners((p.data ?? []) as Partner[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const partnerName = useMemo(
    () => new Map(partners.map((p) => [p.id, p.name])),
    [partners],
  );

  const today = new Date().toISOString().slice(0, 10);
  const filtered = useMemo(
    () => (scope === 'upcoming' ? rows.filter((r) => r.application_close >= today) : rows),
    [rows, scope, today],
  );

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading grant cycles…</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="kicker text-text-2">Scope</p>
        <button
          type="button"
          onClick={() => setScope('upcoming')}
          className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
            scope === 'upcoming'
              ? 'bg-text text-surface'
              : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
          }`}
        >
          Upcoming
        </button>
        <button
          type="button"
          onClick={() => setScope('all')}
          className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
            scope === 'all'
              ? 'bg-text text-surface'
              : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
          }`}
        >
          All
        </button>
      </div>

      {filtered.length === 0 ? (
        <p className="card px-5 py-8 text-center text-[13px] text-muted">No grant cycles match that scope.</p>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className="grid grid-cols-[1.6fr_1.2fr_120px_120px_120px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                <div>Name</div>
                <div>Partner</div>
                <div>Opens</div>
                <div>Closes</div>
                <div>Decision</div>
                <div>Status</div>
              </div>
              {filtered.map((c) => {
                const close = parseISO(c.application_close);
                const daysToClose = Math.ceil((close.getTime() - Date.now()) / 86_400_000);
                const overdue = daysToClose < 0;
                const urgent = daysToClose >= 0 && daysToClose <= 30;
                const statusLabel = overdue
                  ? `closed ${-daysToClose}d ago`
                  : daysToClose === 0
                    ? 'closes today'
                    : `closes in ${daysToClose}d`;
                const statusTone = overdue
                  ? 'bg-surface-2 text-muted border border-border-soft'
                  : urgent
                    ? 'bg-surface-2 text-text border border-border-soft font-semibold'
                    : 'bg-surface-2 text-text-2 border border-border-soft';
                return (
                  <div
                    key={c.id}
                    className={`grid grid-cols-[1.6fr_1.2fr_120px_120px_120px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0 ${overdue ? 'opacity-60' : ''}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-text">{c.name}</p>
                      {c.notes && (
                        <p className="truncate font-mono text-[10.5px] text-muted">{c.notes}</p>
                      )}
                    </div>
                    <p className="truncate font-mono text-[11.5px] text-text-2">
                      {c.partner_id ? partnerName.get(c.partner_id) ?? '—' : '—'}
                    </p>
                    <p className="font-mono text-[10.5px] text-text-2">
                      {c.application_open ? format(parseISO(c.application_open), 'd MMM yyyy') : '—'}
                    </p>
                    <p className="font-mono text-[10.5px] text-text">
                      {format(close, 'd MMM yyyy')}
                    </p>
                    <p className="font-mono text-[10.5px] text-text-2">
                      {c.decision_date ? format(parseISO(c.decision_date), 'd MMM yyyy') : '—'}
                    </p>
                    <span
                      className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] ${statusTone}`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
