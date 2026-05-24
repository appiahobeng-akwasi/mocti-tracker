import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type Meeting = Tables<'partner_meetings'>;
type Partner = Tables<'partners'>;

const KINDS = ['all', 'meeting', 'call', 'email', 'workshop', 'site_visit', 'event', 'note'] as const;

/*
  Single chronological feed of every touchpoint with every partner —
  meetings, calls, emails, workshops, site visits — sorted by date
  desc. Filterable by kind. Click "Open partner" to drill into the
  partner detail.
*/
export function EngagementAggregator() {
  const [rows, setRows] = useState<Meeting[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterKind, setFilterKind] = useState<(typeof KINDS)[number]>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [mR, pR] = await Promise.all([
        supabase
          .from('partner_meetings')
          .select('*')
          .order('occurred_at', { ascending: false })
          .limit(100),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setRows((mR.data ?? []) as Meeting[]);
      setPartners((pR.data ?? []) as Partner[]);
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
  const filtered = useMemo(
    () => (filterKind === 'all' ? rows : rows.filter((r) => r.kind === filterKind)),
    [rows, filterKind],
  );

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading engagement log…</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="kicker text-text-2">Filter</p>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilterKind(k)}
            className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
              filterKind === k
                ? 'bg-accent text-white'
                : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
            }`}
          >
            {k.replace('_', ' ')}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card px-5 py-8 text-center text-[13px] text-muted">
          No touchpoints logged for that filter.
        </div>
      ) : (
        <ol className="space-y-2">
          {filtered.map((m) => (
            <li key={m.id} className="card px-4 py-3.5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-bold text-text">
                    <span className="kicker mr-2 text-accent">{m.kind.replace('_', ' ')}</span>
                    {m.summary}
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                    {format(parseISO(m.occurred_at), 'd MMM yyyy · HH:mm')}
                    <span className="mx-1.5">·</span>
                    {partnerName.get(m.partner_id) ?? '—'}
                  </p>
                </div>
              </div>
              {(m.attendees || m.outcomes || m.action_items) && (
                <div className="mt-2 grid gap-1 font-mono text-[10.5px] text-text-2 sm:grid-cols-3">
                  {m.attendees && (
                    <p>
                      <span className="text-muted">Attendees: </span>
                      {m.attendees}
                    </p>
                  )}
                  {m.outcomes && (
                    <p>
                      <span className="text-muted">Outcomes: </span>
                      {m.outcomes}
                    </p>
                  )}
                  {m.action_items && (
                    <p>
                      <span className="text-muted">Actions: </span>
                      {m.action_items}
                    </p>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
