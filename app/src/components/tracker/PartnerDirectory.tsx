import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { FilterDropdown } from './FilterDropdown';
import { ManagePartnersLink } from './ManagePartnersLink';
import { useAuth } from '../AuthGate';
import { PartnerEditModal } from '../admin/PartnerEditModal';
import { StatusChip } from '../ui/StatusChip';

type Partner = Tables<'partners'>;
type Pillar = Tables<'pillars'>;
type NetworkLink = Tables<'network_links'>;

const STATUS_BG: Record<string, string> = {
  Active: 'bg-status-on-track',
  'Needs validation': 'bg-status-at-risk',
  Potential: 'bg-status-done',
  Exploratory: 'bg-status-at-risk',
  'TA Live': 'bg-status-done',
  'TA Scoping': 'bg-status-done',
  Paused: 'bg-dim',
};

const FUNDING_CATEGORIES = ['AI', 'DPG', 'DPI', 'Youth and Jobs', 'Infrastructure'] as const;

type SortKey = 'name' | 'status' | 'funding' | 'pillars';
type SortDir = 'asc' | 'desc';

interface FilterState {
  status: Set<string>;
  funding: Set<string>;
  pillar: Set<string>;
}

function emptyFilters(): FilterState {
  return {
    status: new Set(),
    funding: new Set(),
    pillar: new Set(),
  };
}

const STATUS_ORDER: Record<string, number> = {
  Active: 0,
  'Needs validation': 1,
  Potential: 2,
  Exploratory: 3,
  'TA Live': 4,
  'TA Scoping': 5,
  Paused: 6,
};

export function PartnerDirectory() {
  const { session, can } = useAuth();
  // Partners live in the partners domain (p2).
  const canEdit = can.editPartners();
  const canPropose = can.proposePartners();
  const isAdmin = canEdit; // legacy alias for row-click + pencil gating

  const [partners, setPartners] = useState<Partner[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [partnerPillars, setPartnerPillars] = useState<Map<string, string[]>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'status', dir: 'asc' });
  const [editing, setEditing] = useState<Partner | null>(null);

  const load = useCallback(async () => {
    const [partnersR, pillarsR, linksR] = await Promise.all([
      supabase.from('partners').select('*').order('name'),
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('network_links')
        .select('source_id, target_id')
        .eq('source_type', 'partner')
        .eq('target_type', 'pillar'),
    ]);
    if (partnersR.error || pillarsR.error || linksR.error) {
      setError(
        partnersR.error?.message ?? pillarsR.error?.message ?? linksR.error?.message ?? 'Unknown',
      );
      return;
    }
    const pp = new Map<string, string[]>();
    for (const l of (linksR.data ?? []) as Pick<NetworkLink, 'source_id' | 'target_id'>[]) {
      const arr = pp.get(l.source_id) ?? [];
      arr.push(l.target_id);
      pp.set(l.source_id, arr);
    }
    setPartners(partnersR.data ?? []);
    setPillars(pillarsR.data ?? []);
    setPartnerPillars(pp);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pillarLabel = useCallback(
    (id: string) => {
      const p = pillars.find((x) => x.id === id);
      return p ? `${p.num} ${p.name}` : id;
    },
    [pillars],
  );

  const distinct = useMemo(() => {
    const statuses = new Set<string>();
    for (const p of partners) statuses.add(p.status);
    return {
      statuses: [...statuses].sort((a, b) => (STATUS_ORDER[a] ?? 99) - (STATUS_ORDER[b] ?? 99)),
      fundings: [...FUNDING_CATEGORIES],
      pillars: pillars.map((p) => p.id),
    };
  }, [partners, pillars]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = partners.filter((p) => {
      if (filters.status.size > 0 && !filters.status.has(p.status)) return false;
      if (filters.funding.size > 0) {
        const has = (p.focus_areas ?? []).some((f) => filters.funding.has(f));
        if (!has) return false;
      }
      if (filters.pillar.size > 0) {
        const linked = partnerPillars.get(p.id) ?? [];
        const has = linked.some((pid) => filters.pillar.has(pid));
        if (!has) return false;
      }
      if (q) {
        const hay = `${p.name} ${(p.focus_areas ?? []).join(' ')} ${p.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    out = [...out].sort((a, b) => {
      let cmp = 0;
      switch (sort.key) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'status':
          cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
          if (cmp === 0) cmp = a.name.localeCompare(b.name);
          break;
        case 'funding':
          cmp = (a.focus_areas?.length ?? 0) - (b.focus_areas?.length ?? 0);
          break;
        case 'pillars': {
          const an = (partnerPillars.get(a.id) ?? []).length;
          const bn = (partnerPillars.get(b.id) ?? []).length;
          cmp = an - bn;
          break;
        }
      }
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return out;
  }, [partners, filters, search, sort, partnerPillars]);

  const activeFilterCount =
    filters.status.size + filters.funding.size + filters.pillar.size + (search.trim() ? 1 : 0);

  function toggleSort(k: SortKey) {
    setSort((s) =>
      s.key === k ? { key: k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' },
    );
  }

  function clearAll() {
    setFilters(emptyFilters());
    setSearch('');
  }

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load partner directory: {error}
      </p>
    );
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
            placeholder="Search partners, funding categories, status"
            className="w-full rounded-md border border-border bg-surface py-1.5 pl-8 pr-3 text-[13px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        <FilterDropdown
          label="Status"
          options={distinct.statuses}
          selected={filters.status}
          onChange={(s) => setFilters((f) => ({ ...f, status: s }))}
        />
        <FilterDropdown
          label="Funding"
          options={distinct.fundings}
          selected={filters.funding}
          onChange={(s) => setFilters((f) => ({ ...f, funding: s }))}
        />
        <FilterDropdown
          label="Workstream"
          options={distinct.pillars}
          selected={filters.pillar}
          onChange={(s) => setFilters((f) => ({ ...f, pillar: s }))}
          optionLabel={pillarLabel}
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
            {visible.length} of {partners.length}
          </span>
          {canEdit && <ManagePartnersLink label="Manage directory" />}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[920px]">
            <div className="grid grid-cols-[2fr_120px_1.5fr_1.4fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <SortHeader label="Partner" sortKey="name" current={sort} onClick={toggleSort} />
              <SortHeader label="Status" sortKey="status" current={sort} onClick={toggleSort} />
              <SortHeader label="Funding" sortKey="funding" current={sort} onClick={toggleSort} />
              <SortHeader label="Workstreams" sortKey="pillars" current={sort} onClick={toggleSort} />
              <div></div>
            </div>

            {visible.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">
                No partners match the current filters.
              </div>
            ) : (
              visible.map((p) => {
                const pillarsLinked = partnerPillars.get(p.id) ?? [];
                return (
                  <div
                    key={p.id}
                    className={`grid grid-cols-[2fr_120px_1.5fr_1.4fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0 ${
                      isAdmin ? 'cursor-pointer transition-colors hover:bg-surface-2' : ''
                    }`}
                    onClick={isAdmin ? () => setEditing(p) : undefined}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="text-[13.5px] font-bold text-text">
                          {p.name}
                          {p.is_ta && (
                            <span className="ml-1.5 inline-block rounded-sm bg-status-done/10 px-1 py-px align-middle font-mono text-[9.5px] tracking-[0.05em] text-status-done">
                              TA
                            </span>
                          )}
                        </p>
                        {p.publish_status !== 'published' && <StatusChip status={p.publish_status} />}
                      </div>
                      {p.lead && (
                        <p className="mt-0.5 font-mono text-[10.5px] text-text-2">
                          Lead: {p.lead}
                        </p>
                      )}
                    </div>
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-surface ${
                          STATUS_BG[p.status] ?? 'bg-dim'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(p.focus_areas ?? []).length === 0 ? (
                        <span className="font-mono text-[10.5px] text-muted">—</span>
                      ) : (
                        (p.focus_areas ?? []).map((f) => (
                          <span
                            key={f}
                            className="inline-block rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-text-2"
                          >
                            {f}
                          </span>
                        ))
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pillarsLinked.length === 0 ? (
                        <span className="font-mono text-[10.5px] text-muted">—</span>
                      ) : (
                        pillarsLinked.map((pid) => {
                          const pillar = pillars.find((x) => x.id === pid);
                          if (!pillar) return null;
                          return (
                            <span
                              key={pid}
                              className="inline-block rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-accent"
                              title={pillar.name}
                            >
                              {pillar.num}
                            </span>
                          );
                        })
                      )}
                    </div>
                    <div className="text-right">
                      {isAdmin && <span className="kicker text-accent">Edit</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {isAdmin && (
        <PartnerEditModal
          open={!!editing}
          onClose={() => setEditing(null)}
          mode="edit"
          partner={editing ?? undefined}
          onSaved={load}
        />
      )}
    </>
  );
}

function SortHeader({
  label,
  sortKey,
  current,
  onClick,
}: {
  label: string;
  sortKey: SortKey;
  current: { key: SortKey; dir: SortDir };
  onClick: (k: SortKey) => void;
}) {
  const active = current.key === sortKey;
  return (
    <button
      type="button"
      onClick={() => onClick(sortKey)}
      className={`flex items-center gap-1.5 transition-colors hover:text-text ${
        active ? 'text-text' : ''
      }`}
    >
      {label}
      <span className={`text-[10px] transition-opacity ${active ? 'opacity-100' : 'opacity-30'}`}>
        {active ? (current.dir === 'asc' ? '↑' : '↓') : '↕'}
      </span>
    </button>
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
