import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PipelineStatusPill, StageProgress } from './StatusPill';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;

interface JoinedRow extends Engagement {
  partner: Partner;
}

// 16 May -> "16 MAY" to match the prototype's mono updated column.
function formatUpdated(iso: string | null): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'd MMM').toUpperCase();
  } catch {
    return '—';
  }
}

export function PipelineTable() {
  const [rows, setRows] = useState<JoinedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data, error } = await supabase
        .from('pipeline_engagements')
        .select('*, partner:partners!partner_id(*)')
        .order('updated_at', { ascending: false });
      if (cancelled) return;
      if (error) {
        setError(error.message);
        return;
      }
      // Filter to rows with a resolved partner; supabase's join can give null
      // if the row was orphaned (not the case for us but TypeScript-strict).
      setRows((data as unknown as JoinedRow[]).filter((r) => r.partner));
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load pipeline: {error}
      </p>
    );
  }

  if (!rows) {
    return <div className="h-[440px] animate-pulse rounded border border-border bg-surface" />;
  }

  return (
    <div className="overflow-hidden rounded border border-border bg-surface">
      <HeaderRow />
      {rows.map((row) => (
        <PipelineRow key={row.id} row={row} />
      ))}
    </div>
  );
}

const GRID_COLS =
  'grid grid-cols-[1.4fr_0.7fr_1.4fr_1fr_0.9fr_1.5fr_0.7fr] items-center gap-4 px-5 py-3.5 border-b border-border-soft last:border-b-0';

function HeaderRow() {
  return (
    <div
      className={`${GRID_COLS} bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted`}
    >
      <div>Funder</div>
      <div>Track</div>
      <div>Stage</div>
      <div>Status</div>
      <div>Lead</div>
      <div>Next Action</div>
      <div className="text-right">Updated</div>
    </div>
  );
}

function PipelineRow({ row }: { row: JoinedRow }) {
  const leadIsTbc = !row.lead || row.lead === 'TBC';
  return (
    <div className={GRID_COLS}>
      <div className="text-[13.5px] font-semibold text-text">
        {row.partner.name}
        {row.partner.is_ta && (
          <span className="ml-1.5 inline-block rounded-sm bg-status-done/10 px-1 py-px align-middle font-mono text-[9.5px] tracking-[0.05em] text-status-done">
            TA
          </span>
        )}
      </div>
      <div>
        <span className="inline-block rounded-sm border border-border bg-surface-2 px-2 py-0.5 font-mono text-[10.5px] tracking-[0.04em] text-text-2">
          {row.track_or_theme}
        </span>
      </div>
      <StageProgress stage={row.stage} />
      <div>
        <PipelineStatusPill status={row.status} />
      </div>
      <div
        className={`font-mono text-[11.5px] ${leadIsTbc ? 'text-muted' : 'text-text-2'}`}
      >
        {row.lead ?? 'TBC'}
      </div>
      <div className="text-[12.5px] text-text-2">{row.next_action}</div>
      <div className="text-right font-mono text-[10.5px] text-muted">
        {formatUpdated(row.updated_at)}
      </div>
    </div>
  );
}
