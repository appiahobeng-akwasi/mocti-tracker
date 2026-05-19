import { useCallback, useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PipelineStatusPill, StageProgress } from './StatusPill';
import { useAuth } from '../AuthGate';
import { PipelineEditModal } from '../admin/PipelineEditModal';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;

interface JoinedRow extends Engagement {
  partner: Partner;
}

function formatUpdated(iso: string | null): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'd MMM').toUpperCase();
  } catch {
    return '—';
  }
}

export function PipelineTable() {
  const { role } = useAuth();
  const isAdmin = role === 'admin';

  const [partners, setPartners] = useState<Partner[]>([]);
  const [rows, setRows] = useState<JoinedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'edit'; engagement: Engagement }
  >({ open: false });

  const load = useCallback(async () => {
    const [partnersRes, engagementsRes] = await Promise.all([
      supabase.from('partners').select('*').order('id'),
      supabase
        .from('pipeline_engagements')
        .select('*, partner:partners!partner_id(*)')
        .order('partner_id')
        .order('updated_at', { ascending: false }),
    ]);
    if (partnersRes.error || engagementsRes.error) {
      setError(partnersRes.error?.message ?? engagementsRes.error?.message ?? 'Unknown error');
      return;
    }
    setPartners(partnersRes.data ?? []);
    setRows(
      ((engagementsRes.data as unknown as JoinedRow[]) ?? []).filter((r) => r.partner),
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load pipeline: {error}
      </p>
    );
  }

  if (!rows) {
    return <div className="h-[440px] animate-pulse rounded-lg border border-border bg-surface" />;
  }

  return (
    <>
      {isAdmin && (
        <div className="mb-3 flex items-center justify-end">
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: 'create' })}
            className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:bg-accent/5 hover:text-accent"
          >
            <PlusIcon />
            Add engagement
          </button>
        </div>
      )}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[960px]">
            <HeaderRow />
            {rows.map((row) => (
              <PipelineRow
                key={row.id}
                row={row}
                isAdmin={isAdmin}
                onEdit={() => setModalState({ open: true, mode: 'edit', engagement: row })}
              />
            ))}
          </div>
        </div>
      </div>

      <PipelineEditModal
        open={modalState.open}
        onClose={() => setModalState({ open: false })}
        mode={modalState.open ? modalState.mode : 'create'}
        engagement={modalState.open && modalState.mode === 'edit' ? modalState.engagement : undefined}
        partners={partners}
        onSaved={load}
      />
    </>
  );
}

const GRID_COLS =
  'grid grid-cols-[1.4fr_0.7fr_1.4fr_1fr_0.9fr_1.5fr_0.7fr] items-center gap-4 px-5 py-3.5 border-b border-border-soft last:border-b-0';

function HeaderRow() {
  return (
    <div
      className={`${GRID_COLS} bg-surface-2 px-5 py-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-text-2`}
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

function PipelineRow({
  row,
  isAdmin,
  onEdit,
}: {
  row: JoinedRow;
  isAdmin: boolean;
  onEdit: () => void;
}) {
  const leadIsTbc = !row.lead || row.lead === 'TBC';
  return (
    <div
      className={`${GRID_COLS} ${
        isAdmin ? 'cursor-pointer transition-colors hover:bg-surface-2' : ''
      }`}
      onClick={isAdmin ? onEdit : undefined}
      role={isAdmin ? 'button' : undefined}
      tabIndex={isAdmin ? 0 : undefined}
      onKeyDown={
        isAdmin
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEdit();
              }
            }
          : undefined
      }
    >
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
      <div className={`font-mono text-[11.5px] ${leadIsTbc ? 'text-muted' : 'text-text-2'}`}>
        {row.lead ?? 'TBC'}
      </div>
      <div className="text-[12.5px] text-text-2">{row.next_action}</div>
      <div className="text-right font-mono text-[10.5px] text-muted">
        {formatUpdated(row.updated_at)}
      </div>
    </div>
  );
}

function PlusIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}
