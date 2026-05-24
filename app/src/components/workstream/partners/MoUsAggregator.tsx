import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type Mou = Tables<'partner_mous'>;
type Partner = Tables<'partners'>;

const MOU_STATUSES = [
  'all',
  'draft',
  'negotiating',
  'signed',
  'active',
  'expired',
  'terminated',
] as const;

const STATUS_TONES: Record<string, string> = {
  draft: 'bg-surface-3 text-text-2',
  negotiating: 'bg-status-at-risk/15 text-status-at-risk',
  signed: 'bg-status-on-track/15 text-status-on-track',
  active: 'bg-accent/15 text-accent',
  expired: 'bg-status-blocked/15 text-status-blocked',
  terminated: 'bg-surface-3 text-muted',
};

/*
  Lists every MoU in one table across the whole partner roster.
  Sorted by renewal date so anything expiring soonest bubbles up.
  Renewal-in-30-days rows get an amber chip; expired ones get red.
*/
export function MoUsAggregator() {
  const [rows, setRows] = useState<Mou[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<(typeof MOU_STATUSES)[number]>('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [mR, pR] = await Promise.all([
        supabase.from('partner_mous').select('*'),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setRows((mR.data ?? []) as Mou[]);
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

  const filtered = useMemo(() => {
    const base = filterStatus === 'all' ? rows : rows.filter((r) => r.status === filterStatus);
    return [...base].sort((a, b) => {
      // Soonest renewal first; rows without renewal go to the bottom.
      const ar = a.renewal_date ?? '';
      const br = b.renewal_date ?? '';
      if (!ar && !br) return 0;
      if (!ar) return 1;
      if (!br) return -1;
      return ar.localeCompare(br);
    });
  }, [rows, filterStatus]);

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading MoUs…</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="kicker text-text-2">Filter</p>
        {MOU_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={`rounded-full px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
              filterStatus === s
                ? 'bg-accent text-white'
                : 'bg-surface-2 text-text-2 hover:bg-surface-3 hover:text-text'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[1.4fr_1fr_140px_140px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Title</div>
              <div>Partner</div>
              <div>Signed</div>
              <div>Renewal</div>
              <div>Status</div>
            </div>
            {filtered.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-muted">No MoUs match that filter.</p>
            ) : (
              filtered.map((m) => {
                const renewal = m.renewal_date ? parseISO(m.renewal_date) : null;
                const daysToRenewal = renewal
                  ? Math.ceil((renewal.getTime() - Date.now()) / 86_400_000)
                  : null;
                const renewalTone =
                  daysToRenewal === null
                    ? 'text-text-2'
                    : daysToRenewal < 0
                      ? 'text-status-blocked'
                      : daysToRenewal <= 30
                        ? 'text-status-at-risk'
                        : 'text-text-2';
                return (
                  <div
                    key={m.id}
                    className="grid grid-cols-[1.4fr_1fr_140px_140px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-text">{m.title}</p>
                      {m.document_url && (
                        <a
                          href={m.document_url}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate font-mono text-[10.5px] text-accent hover:underline"
                        >
                          Document ↗
                        </a>
                      )}
                    </div>
                    <p className="truncate font-mono text-[11.5px] text-text-2">
                      {partnerName.get(m.partner_id) ?? '—'}
                    </p>
                    <p className="font-mono text-[10.5px] text-text-2">
                      {m.signed_date ? format(parseISO(m.signed_date), 'd MMM yyyy') : '—'}
                    </p>
                    <p className={`font-mono text-[10.5px] ${renewalTone}`}>
                      {renewal
                        ? `${format(renewal, 'd MMM yyyy')}${
                            daysToRenewal !== null
                              ? daysToRenewal < 0
                                ? ` · ${-daysToRenewal}d expired`
                                : daysToRenewal <= 30
                                  ? ` · in ${daysToRenewal}d`
                                  : ''
                              : ''
                          }`
                        : '—'}
                    </p>
                    <span
                      className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                        STATUS_TONES[m.status] ?? 'bg-surface-3 text-text-2'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
