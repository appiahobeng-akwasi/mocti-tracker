import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type Commitment = Tables<'funding_commitments'>;
type Partner = Tables<'partners'>;

const STATUSES = ['all', 'expected', 'committed', 'received', 'spent', 'cancelled'] as const;

const STATUS_TONES: Record<string, string> = {
  expected: 'text-text-2',
  committed: 'text-accent',
  received: 'text-status-on-track',
  spent: 'text-status-done',
  cancelled: 'text-muted',
};

/*
  Cross-partner funding-flow view. Shows totals per status across the
  whole funding portfolio, plus a per-partner breakdown so it's clear
  who's delivered cash vs who's still on paper.
*/
export function MoneyFlowAggregator() {
  const [rows, setRows] = useState<Commitment[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof STATUSES)[number]>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [c, p] = await Promise.all([
        supabase.from('funding_commitments').select('*'),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setRows((c.data ?? []) as Commitment[]);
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

  const totals = useMemo(() => {
    const t = { expected: 0, committed: 0, received: 0, spent: 0, cancelled: 0 };
    for (const r of rows) {
      const k = r.status as keyof typeof t;
      if (k in t) t[k] += Number(r.amount_usd ?? 0);
    }
    return t;
  }, [rows]);

  // Per-partner breakdown
  const perPartner = useMemo(() => {
    const map = new Map<string, { expected: number; committed: number; received: number; spent: number }>();
    for (const r of rows) {
      if (!r.partner_id) continue;
      const cur = map.get(r.partner_id) ?? { expected: 0, committed: 0, received: 0, spent: 0 };
      const k = r.status as keyof typeof cur;
      if (k in cur) cur[k] += Number(r.amount_usd ?? 0);
      map.set(r.partner_id, cur);
    }
    return Array.from(map.entries())
      .map(([id, sums]) => ({
        id,
        name: partnerName.get(id) ?? id,
        sums,
        total: sums.committed + sums.received + sums.spent + sums.expected,
      }))
      .sort((a, b) => b.total - a.total);
  }, [rows, partnerName]);

  const filtered = useMemo(
    () => (filter === 'all' ? rows : rows.filter((r) => r.status === filter)),
    [rows, filter],
  );

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading money flow…</p>;
  }

  return (
    <div className="space-y-6">
      <section>
        <p className="kicker mb-3 text-text-2">Portfolio totals</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <TotalTile label="Expected" value={totals.expected} tone="text-text-2" />
          <TotalTile label="Committed" value={totals.committed} tone="text-accent" />
          <TotalTile label="Received" value={totals.received} tone="text-status-on-track" />
          <TotalTile label="Spent" value={totals.spent} tone="text-status-done" />
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <p className="kicker text-text-2">Per partner</p>
          <p className="font-mono text-[10.5px] text-muted">{perPartner.length} partners with money on the books</p>
        </div>
        {perPartner.length === 0 ? (
          <p className="card px-5 py-8 text-center text-[13px] text-muted">No funding tranches logged yet.</p>
        ) : (
          <div className="space-y-2">
            {perPartner.map((p) => (
              <div key={p.id} className="card p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[13.5px] font-bold text-text">{p.name}</p>
                  <p className="font-mono text-[11.5px] tabular-nums text-text-2">
                    {formatUsdShort(p.total)} total
                  </p>
                </div>
                <MoneyFlowBar sums={p.sums} />
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px]">
                  {(['committed', 'received', 'spent', 'expected'] as const).map((s) => (
                    <span key={s} className={STATUS_TONES[s]}>
                      {s}: <span className="tabular-nums">{formatUsdShort(p.sums[s])}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="kicker text-text-2">Tranches</p>
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
                filter === s
                  ? 'bg-accent text-white'
                  : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="card px-5 py-6 text-center text-[13px] text-muted">No tranches match that filter.</p>
        ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[1.5fr_1fr_120px_120px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                  <div>Label</div>
                  <div>Partner</div>
                  <div>Amount</div>
                  <div>Status</div>
                  <div>Date</div>
                </div>
                {filtered.map((r) => (
                  <div
                    key={r.id}
                    className="grid grid-cols-[1.5fr_1fr_120px_120px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0"
                  >
                    <p className="truncate text-[13px] font-bold text-text">{r.label}</p>
                    <p className="truncate font-mono text-[11.5px] text-text-2">
                      {partnerName.get(r.partner_id ?? '') ?? '—'}
                    </p>
                    <p className={`font-mono text-[12px] font-bold tabular-nums ${STATUS_TONES[r.status]}`}>
                      {formatUsdShort(Number(r.amount_usd))}
                    </p>
                    <p className={`font-mono text-[10.5px] uppercase tracking-[0.08em] ${STATUS_TONES[r.status]}`}>
                      {r.status}
                    </p>
                    <p className="font-mono text-[10.5px] text-text-2">
                      {r.received_date
                        ? `recv ${format(parseISO(r.received_date), 'd MMM yy')}`
                        : r.committed_date
                          ? `commit ${format(parseISO(r.committed_date), 'd MMM yy')}`
                          : '—'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function TotalTile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="kicker text-text-2">{label}</p>
      <p className={`mt-1 text-[20px] font-extrabold tabular-nums ${tone}`}>
        {formatUsdShort(value)}
      </p>
    </div>
  );
}

function MoneyFlowBar({ sums }: { sums: { expected: number; committed: number; received: number; spent: number } }) {
  const total = sums.expected + sums.committed + sums.received + sums.spent;
  if (total === 0) {
    return <div className="mt-2 h-2 w-full rounded-full bg-border-soft" />;
  }
  const pct = (n: number) => (n / total) * 100;
  return (
    <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-border-soft">
      {sums.spent > 0 && (
        <div className="bg-status-done" style={{ width: `${pct(sums.spent)}%` }} title={`Spent: ${formatUsdShort(sums.spent)}`} />
      )}
      {sums.received > 0 && (
        <div className="bg-status-on-track" style={{ width: `${pct(sums.received)}%` }} title={`Received: ${formatUsdShort(sums.received)}`} />
      )}
      {sums.committed > 0 && (
        <div className="bg-accent" style={{ width: `${pct(sums.committed)}%` }} title={`Committed: ${formatUsdShort(sums.committed)}`} />
      )}
      {sums.expected > 0 && (
        <div className="bg-text-2/40" style={{ width: `${pct(sums.expected)}%` }} title={`Expected: ${formatUsdShort(sums.expected)}`} />
      )}
    </div>
  );
}

function formatUsdShort(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}
