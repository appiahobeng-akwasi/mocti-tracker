import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PipelineStatusPill, StageProgress } from './StatusPill';
import { useAuth } from '../AuthGate';
import { PipelineEditModal } from '../admin/PipelineEditModal';
import { FilterDropdown } from './FilterDropdown';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;

interface JoinedRow extends Engagement {
  partner: Partner;
}

const STAGE_ORDER: Record<string, number> = {
  Mapped: 0,
  Engaged: 1,
  Pitched: 2,
  Committed: 3,
  Active: 4,
};

function formatUpdated(iso: string | null): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'd MMM').toUpperCase();
  } catch {
    return '—';
  }
}

type SortKey = 'funder' | 'track' | 'stage' | 'status' | 'lead' | 'updated';
type SortDir = 'asc' | 'desc';

interface FilterState {
  funder: Set<string>;
  track: Set<string>;
  stage: Set<string>;
  status: Set<string>;
  lead: Set<string>;
}

function emptyFilters(): FilterState {
  return {
    funder: new Set(),
    track: new Set(),
    stage: new Set(),
    status: new Set(),
    lead: new Set(),
  };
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

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: 'updated',
    dir: 'desc',
  });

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

  // Distinct values for each filter dropdown.
  const distinct = useMemo(() => {
    const funders = new Set<string>();
    const tracks = new Set<string>();
    const stages = new Set<string>();
    const statuses = new Set<string>();
    const leads = new Set<string>();
    for (const r of rows ?? []) {
      funders.add(r.partner.name);
      tracks.add(r.track_or_theme);
      stages.add(r.stage);
      statuses.add(r.status);
      if (r.lead) leads.add(r.lead);
    }
    return {
      funders: [...funders].sort(),
      tracks: [...tracks].sort(),
      stages: [...stages].sort((a, b) => (STAGE_ORDER[a] ?? 99) - (STAGE_ORDER[b] ?? 99)),
      statuses: [...statuses].sort(),
      leads: [...leads].sort(),
    };
  }, [rows]);

  // Apply filters + search + sort.
  const visible = useMemo(() => {
    if (!rows) return [];
    const q = search.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (filters.funder.size > 0 && !filters.funder.has(r.partner.name)) return false;
      if (filters.track.size > 0 && !filters.track.has(r.track_or_theme)) return false;
      if (filters.stage.size > 0 && !filters.stage.has(r.stage)) return false;
      if (filters.status.size > 0 && !filters.status.has(r.status)) return false;
      if (filters.lead.size > 0 && !filters.lead.has(r.lead ?? 'TBC')) return false;
      if (q) {
        const haystack = `${r.partner.name} ${r.track_or_theme} ${r.next_action ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    out = [...out].sort((a, b) => {
      let cmp = 0;
      switch (sort.key) {
        case 'funder':
          cmp = a.partner.name.localeCompare(b.partner.name);
          break;
        case 'track':
          cmp = a.track_or_theme.localeCompare(b.track_or_theme);
          break;
        case 'stage':
          cmp = (STAGE_ORDER[a.stage] ?? 99) - (STAGE_ORDER[b.stage] ?? 99);
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'lead':
          cmp = (a.lead ?? 'zzz').localeCompare(b.lead ?? 'zzz');
          break;
        case 'updated':
          cmp = (a.updated_at ?? '').localeCompare(b.updated_at ?? '');
          break;
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return out;
  }, [rows, filters, search, sort]);

  const activeFilterCount =
    filters.funder.size +
    filters.track.size +
    filters.stage.size +
    filters.status.size +
    filters.lead.size +
    (search.trim() ? 1 : 0);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }

  function clearAll() {
    setFilters(emptyFilters());
    setSearch('');
  }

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
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <SearchIcon />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search funder or next action"
            className="w-full rounded-md border border-border bg-surface py-1.5 pl-8 pr-3 text-[13px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        <FilterDropdown
          label="Funder"
          options={distinct.funders}
          selected={filters.funder}
          onChange={(s) => setFilters((f) => ({ ...f, funder: s }))}
        />
        <FilterDropdown
          label="Track"
          options={distinct.tracks}
          selected={filters.track}
          onChange={(s) => setFilters((f) => ({ ...f, track: s }))}
        />
        <FilterDropdown
          label="Stage"
          options={distinct.stages}
          selected={filters.stage}
          onChange={(s) => setFilters((f) => ({ ...f, stage: s }))}
        />
        <FilterDropdown
          label="Status"
          options={distinct.statuses}
          selected={filters.status}
          onChange={(s) => setFilters((f) => ({ ...f, status: s }))}
        />
        <FilterDropdown
          label="Lead"
          options={distinct.leads}
          selected={filters.lead}
          onChange={(s) => setFilters((f) => ({ ...f, lead: s }))}
        />

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="kicker text-muted transition-colors hover:text-accent"
          >
            Clear all
          </button>
        )}

        <div className="ml-auto flex items-center gap-3">
          <span className="font-mono text-[11px] text-muted">
            {visible.length} of {rows.length}
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setModalState({ open: true, mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:bg-accent/5 hover:text-accent"
            >
              <PlusIcon />
              Add engagement
            </button>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[960px]">
            <HeaderRow sort={sort} onSort={toggleSort} />
            {visible.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">
                No engagements match the current filters.
              </div>
            ) : (
              visible.map((row) => (
                <PipelineRow
                  key={row.id}
                  row={row}
                  isAdmin={isAdmin}
                  onEdit={() =>
                    setModalState({ open: true, mode: 'edit', engagement: row })
                  }
                />
              ))
            )}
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

function HeaderRow({
  sort,
  onSort,
}: {
  sort: { key: SortKey; dir: SortDir };
  onSort: (k: SortKey) => void;
}) {
  return (
    <div
      className={`${GRID_COLS} bg-surface-2 px-5 py-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-text-2`}
    >
      <SortHeader label="Funder" sortKey="funder" current={sort} onClick={onSort} />
      <SortHeader label="Track"  sortKey="track"  current={sort} onClick={onSort} />
      <SortHeader label="Stage"  sortKey="stage"  current={sort} onClick={onSort} />
      <SortHeader label="Status" sortKey="status" current={sort} onClick={onSort} />
      <SortHeader label="Lead"   sortKey="lead"   current={sort} onClick={onSort} />
      <div>Next Action</div>
      <SortHeader label="Updated" sortKey="updated" current={sort} onClick={onSort} align="right" />
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  current,
  onClick,
  align,
}: {
  label: string;
  sortKey: SortKey;
  current: { key: SortKey; dir: SortDir };
  onClick: (k: SortKey) => void;
  align?: 'right';
}) {
  const active = current.key === sortKey;
  return (
    <button
      type="button"
      onClick={() => onClick(sortKey)}
      className={`flex items-center gap-1.5 transition-colors hover:text-text ${
        active ? 'text-text' : ''
      } ${align === 'right' ? 'justify-end' : ''}`}
    >
      {label}
      <span className={`text-[10px] transition-opacity ${active ? 'opacity-100' : 'opacity-30'}`}>
        {active ? (current.dir === 'asc' ? '↑' : '↓') : '↕'}
      </span>
    </button>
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

function SearchIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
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
