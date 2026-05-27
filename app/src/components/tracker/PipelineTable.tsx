import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PipelineStatusPill, StageProgress } from './StatusPill';
import { useAuth } from '../AuthGate';
import { PipelineEditModal } from '../admin/PipelineEditModal';
import { FilterDropdown } from './FilterDropdown';
import { StatusChip } from '../ui/StatusChip';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;
type Interaction = Tables<'funder_interactions'>;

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
  const { session, can } = useAuth();
  // pipeline_engagements lives in the fundraising domain (p1). Edit rights are
  // 'editFundraising'; proposal rights cover users assigned to p1.
  const canEdit = can.editFundraising();
  const canPropose = can.proposeFundraising();
  const isAdmin = canEdit; // legacy alias used by row + add gating below

  const [partners, setPartners] = useState<Partner[]>([]);
  const [rows, setRows] = useState<JoinedRow[] | null>(null);
  const [lastByEngagement, setLastByEngagement] = useState<Map<string, string>>(new Map());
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
    const [partnersRes, engagementsRes, interactionsRes] = await Promise.all([
      supabase.from('partners').select('*').order('id'),
      supabase
        .from('pipeline_engagements')
        .select('*, partner:partners!partner_id(*)')
        .order('partner_id')
        .order('updated_at', { ascending: false }),
      supabase
        .from('funder_interactions')
        .select('engagement_id, occurred_at')
        .order('occurred_at', { ascending: false }),
    ]);
    if (partnersRes.error || engagementsRes.error || interactionsRes.error) {
      setError(
        partnersRes.error?.message ??
          engagementsRes.error?.message ??
          interactionsRes.error?.message ??
          'Unknown error',
      );
      return;
    }
    setPartners(partnersRes.data ?? []);
    setRows(
      ((engagementsRes.data as unknown as JoinedRow[]) ?? []).filter((r) => r.partner),
    );
    // Most-recent interaction per engagement; rows are sorted desc so the
    // first match per engagement_id wins.
    const lastMap = new Map<string, string>();
    for (const it of (interactionsRes.data ?? []) as Pick<Interaction, 'engagement_id' | 'occurred_at'>[]) {
      if (!it.engagement_id) continue;
      if (!lastMap.has(it.engagement_id)) lastMap.set(it.engagement_id, it.occurred_at);
    }
    setLastByEngagement(lastMap);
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

  // Weighted forecast over the currently-visible rows. We split into:
  //   total      — weighted across every visible row
  //   thisQ      — visible rows with expected_close_date inside this quarter
  //   nextQ      — visible rows with expected_close_date in the next quarter
  // Rows with no probability or no expected amount contribute 0 to weighted.
  const forecast = useMemo(() => {
    const today = new Date();
    const thisQStart = startOfMonth(today);
    // Round down to the quarter start (every 3 months).
    thisQStart.setMonth(Math.floor(today.getMonth() / 3) * 3);
    const nextQStart = startOfMonth(addMonths(thisQStart, 3));
    const nextQEnd = endOfMonth(addMonths(nextQStart, 2));
    const thisQEnd = endOfMonth(addMonths(thisQStart, 2));

    let total = 0;
    let thisQ = 0;
    let nextQ = 0;
    let pipeline = 0;

    for (const r of visible) {
      const amount = r.expected_amount_usd ?? 0;
      const probability = (r.probability_pct ?? 0) / 100;
      const weighted = amount * probability;
      pipeline += amount;
      total += weighted;
      if (r.expected_close_date) {
        const d = parseISO(r.expected_close_date);
        if (d >= thisQStart && d <= thisQEnd) thisQ += weighted;
        else if (d >= nextQStart && d <= nextQEnd) nextQ += weighted;
      }
    }
    return { total, thisQ, nextQ, pipeline };
  }, [visible]);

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
      <ForecastStrip forecast={forecast} />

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
          {(canEdit || canPropose) && (
            <button
              type="button"
              onClick={() => setModalState({ open: true, mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-1.5 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:bg-surface-2 hover:text-accent"
            >
              <PlusIcon />
              {canEdit ? 'Add engagement' : 'Propose engagement'}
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
                  lastContactIso={lastByEngagement.get(row.id) ?? null}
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
        proposalMode={!canEdit && canPropose}
        currentUserId={session.user.id}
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
  lastContactIso,
  onEdit,
}: {
  row: JoinedRow;
  isAdmin: boolean;
  lastContactIso: string | null;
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
      <div>
        <div className="flex items-center gap-1.5">
          <p className="text-[13.5px] font-bold text-text">
            {row.partner.name}
            {row.partner.is_ta && (
              <span className="ml-1.5 inline-block rounded-sm bg-status-done/10 px-1 py-px align-middle font-mono text-[9.5px] tracking-[0.05em] text-status-done">
                TA
              </span>
            )}
          </p>
          {row.publish_status !== 'published' && <StatusChip status={row.publish_status} />}
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <HealthChip lastContactIso={lastContactIso} />
          {row.drive_folder_url && (
            <a
              href={row.drive_folder_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="Open Drive folder"
              className="rounded p-0.5 text-text-2 transition-colors hover:bg-surface-3 hover:text-accent"
              aria-label="Open Drive folder"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 4h5l2 2.5h9a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
              </svg>
            </a>
          )}
          {row.expected_amount_usd != null && row.probability_pct != null && (
            <span className="rounded-sm bg-surface-2 px-1 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-text-2" title="Weighted forecast: amount × probability">
              {formatUSDCompact((row.expected_amount_usd * row.probability_pct) / 100)} @ {row.probability_pct}%
            </span>
          )}
        </div>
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

function ForecastStrip({
  forecast,
}: {
  forecast: { total: number; thisQ: number; nextQ: number; pipeline: number };
}) {
  if (forecast.pipeline === 0 && forecast.total === 0) return null;
  const items: Array<{ label: string; value: string; tone: string; hint?: string }> = [
    {
      label: 'Pipeline total',
      value: formatUSDCompact(forecast.pipeline),
      tone: 'text-text',
      hint: 'Sum of expected amounts across visible rows',
    },
    {
      label: 'Weighted',
      value: formatUSDCompact(forecast.total),
      tone: 'text-accent',
      hint: 'Expected amount × probability',
    },
    {
      label: 'This quarter',
      value: formatUSDCompact(forecast.thisQ),
      tone: 'text-status-on-track',
      hint: 'Weighted, expected to close this quarter',
    },
    {
      label: 'Next quarter',
      value: formatUSDCompact(forecast.nextQ),
      tone: 'text-status-done',
      hint: 'Weighted, expected to close next quarter',
    },
  ];
  return (
    <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((i) => (
        <div
          key={i.label}
          className="card flex flex-col gap-1 px-4 py-3"
          title={i.hint}
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-text-2">
            {i.label}
          </p>
          <p className={`text-[18px] font-extrabold tabular-nums ${i.tone}`}>{i.value}</p>
        </div>
      ))}
    </div>
  );
}

function HealthChip({ lastContactIso }: { lastContactIso: string | null }) {
  if (!lastContactIso) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-status-blocked/15 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-status-blocked"
        title="No interactions logged yet"
      >
        <span className="block h-1.5 w-1.5 rounded-full bg-status-blocked" />
        no contact
      </span>
    );
  }
  const days = Math.max(0, differenceInCalendarDays(new Date(), parseISO(lastContactIso)));
  let cls = 'bg-status-on-track/15 text-status-on-track';
  let dot = 'bg-status-on-track';
  if (days > 14 && days <= 30) {
    cls = 'bg-status-at-risk/15 text-status-at-risk';
    dot = 'bg-status-at-risk';
  } else if (days > 30) {
    cls = 'bg-status-blocked/15 text-status-blocked';
    dot = 'bg-status-blocked';
  }
  const label = days === 0 ? 'today' : days === 1 ? '1d ago' : `${days}d ago`;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] ${cls}`}
      title={`Last contact: ${format(parseISO(lastContactIso), 'd MMM yyyy')}`}
    >
      <span className={`block h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

function formatUSDCompact(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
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
