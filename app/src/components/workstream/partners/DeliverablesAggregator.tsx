import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';

type Deliverable = Tables<'partner_deliverables'>;
type Partner = Tables<'partners'>;

const STATUS_TONES: Record<string, string> = {
  pending: 'bg-surface-3 text-text-2',
  in_progress: 'bg-accent/15 text-accent',
  completed: 'bg-status-done/15 text-status-done',
  overdue: 'bg-status-blocked/15 text-status-blocked',
  cancelled: 'bg-surface-3 text-muted',
};

/*
  Two-column board across every partner showing what we owe them and
  what they owe us. Each column is sorted by due date asc so the next
  thing to deal with sits at the top. Overdue rows get a red tag.
*/
export function DeliverablesAggregator() {
  const [rows, setRows] = useState<Deliverable[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCompleted, setShowCompleted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [dR, pR] = await Promise.all([
        supabase.from('partner_deliverables').select('*'),
        supabase.from('partners').select('id, name'),
      ]);
      if (cancelled) return;
      setRows((dR.data ?? []) as Deliverable[]);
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

  const { usOwes, theyOwe, overdueCount } = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const visible = showCompleted ? rows : rows.filter((r) => r.status !== 'completed' && r.status !== 'cancelled');
    const sorted = [...visible].sort((a, b) => {
      const ad = a.due_date ?? '9999-99-99';
      const bd = b.due_date ?? '9999-99-99';
      return ad.localeCompare(bd);
    });
    return {
      usOwes: sorted.filter((d) => d.owed_by === 'us'),
      theyOwe: sorted.filter((d) => d.owed_by === 'partner'),
      overdueCount: rows.filter(
        (r) => r.status !== 'completed' && r.status !== 'cancelled' && r.due_date && r.due_date < today,
      ).length,
    };
  }, [rows, showCompleted]);

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading deliverables…</p>;
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 font-mono text-[11px] text-text-2">
          {overdueCount > 0 && (
            <span className="rounded-full bg-status-blocked/15 px-2 py-0.5 font-bold text-status-blocked">
              {overdueCount} overdue
            </span>
          )}
        </div>
        <label className="inline-flex items-center gap-2 font-mono text-[11px] text-text-2">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(e) => setShowCompleted(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-accent"
          />
          Show completed
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DeliverableColumn
          heading="We owe partners"
          rows={usOwes}
          partnerName={partnerName}
        />
        <DeliverableColumn
          heading="Partners owe us"
          rows={theyOwe}
          partnerName={partnerName}
        />
      </div>
    </div>
  );
}

function DeliverableColumn({
  heading,
  rows,
  partnerName,
}: {
  heading: string;
  rows: Deliverable[];
  partnerName: Map<string, string>;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-border bg-surface-2 px-4 py-3">
        <p className="text-[14px] font-extrabold text-text">{heading}</p>
        <p className="mt-0.5 font-mono text-[10.5px] text-text-2">
          {rows.length} {rows.length === 1 ? 'item' : 'items'}
        </p>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center font-mono text-[11px] text-muted">
          Nothing here.
        </p>
      ) : (
        <ul className="divide-y divide-border-soft">
          {rows.map((r) => {
            const due = r.due_date ? parseISO(r.due_date) : null;
            const daysOut = due
              ? Math.ceil((due.getTime() - Date.now()) / 86_400_000)
              : null;
            const tone =
              r.status === 'completed'
                ? 'text-text-2 line-through opacity-60'
                : r.status === 'cancelled'
                  ? 'text-muted line-through opacity-60'
                  : daysOut !== null && daysOut < 0
                    ? 'text-status-blocked'
                    : daysOut !== null && daysOut <= 7
                      ? 'text-status-at-risk'
                      : 'text-text';
            return (
              <li key={r.id} className="px-4 py-3">
                <p className={`text-[13px] font-bold ${tone}`}>{r.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px]">
                  <span className="text-text-2">
                    {partnerName.get(r.partner_id) ?? '—'}
                  </span>
                  {due && (
                    <span className="text-muted">
                      {format(due, 'd MMM yyyy')}
                      {daysOut !== null &&
                        r.status !== 'completed' &&
                        r.status !== 'cancelled' &&
                        ` · ${
                          daysOut < 0
                            ? `${-daysOut}d overdue`
                            : daysOut === 0
                              ? 'today'
                              : `in ${daysOut}d`
                        }`}
                    </span>
                  )}
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 uppercase tracking-[0.08em] ${
                      STATUS_TONES[r.status] ?? 'bg-surface-3 text-text-2'
                    }`}
                  >
                    {r.status.replace('_', ' ')}
                  </span>
                </div>
                {r.description && (
                  <p className="mt-1 font-mono text-[10.5px] text-text-2">{r.description}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
