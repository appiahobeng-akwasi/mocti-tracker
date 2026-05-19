import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import type { Tables } from '../../../lib/database.types';
import { FilterDropdown } from '../FilterDropdown';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;
type Status = 'on_track' | 'at_risk' | 'blocked' | 'done';

const STATUS_LABEL: Record<Status, string> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  blocked: 'Blocked',
  done: 'Done',
};

const STATUS_BG: Record<Status, string> = {
  on_track: 'bg-status-on-track',
  at_risk: 'bg-status-at-risk',
  blocked: 'bg-status-blocked',
  done: 'bg-status-done',
};

type SortKey = 'pillar' | 'status' | 'owner' | 'due' | 'category';
type SortDir = 'asc' | 'desc';

interface FilterState {
  pillar: Set<string>;
  status: Set<string>;
  owner: Set<string>;
  category: Set<string>;
}

function emptyFilters(): FilterState {
  return {
    pillar: new Set(),
    status: new Set(),
    owner: new Set(),
    category: new Set(),
  };
}

function formatDue(w: Workstream): { value: string; sortValue: string } {
  if (w.due_label) return { value: w.due_label, sortValue: 'zzz' + w.due_label };
  if (w.due_date)
    return { value: format(parseISO(w.due_date), 'd MMM yyyy'), sortValue: w.due_date };
  return { value: '—', sortValue: 'zzzz' };
}

const STATUS_ORDER: Record<Status, number> = {
  blocked: 0,
  at_risk: 1,
  on_track: 2,
  done: 3,
};

interface ListViewProps {
  pillars: Pillar[];
  workstreams: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}

export function ListView({ pillars, workstreams, isAdmin, onEdit }: ListViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>('pillar');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(emptyFilters);

  const pillarLabel = (id: string) => {
    const p = pillars.find((x) => x.id === id);
    return p ? `${p.num} ${p.name}` : id;
  };

  // Distinct values for the filter dropdowns.
  const distinct = useMemo(() => {
    const pillarOpts = pillars.map((p) => p.id);
    const statusOpts: Status[] = ['blocked', 'at_risk', 'on_track', 'done'];
    const owners = new Set<string>();
    const categories = new Set<string>();
    for (const w of workstreams) {
      if (w.owner && w.owner.trim()) owners.add(w.owner);
      else owners.add('TBC');
      if (w.track_or_theme) categories.add(w.track_or_theme);
    }
    return {
      pillars: pillarOpts,
      statuses: statusOpts,
      owners: [...owners].sort(),
      categories: [...categories].sort(),
    };
  }, [workstreams, pillars]);

  // Apply filters + search + sort.
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = workstreams.filter((w) => {
      if (filters.pillar.size > 0 && !filters.pillar.has(w.pillar_id)) return false;
      if (filters.status.size > 0 && !filters.status.has(w.status)) return false;
      const ownerKey = (w.owner ?? 'TBC').trim() || 'TBC';
      if (filters.owner.size > 0 && !filters.owner.has(ownerKey)) return false;
      if (filters.category.size > 0) {
        if (!w.track_or_theme || !filters.category.has(w.track_or_theme)) return false;
      }
      if (q) {
        const haystack = `${w.title} ${w.track_or_theme ?? ''} ${w.owner ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    out = [...out].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'pillar':
          cmp = a.pillar_id.localeCompare(b.pillar_id);
          if (cmp === 0) cmp = a.sort_order - b.sort_order;
          break;
        case 'status':
          cmp = STATUS_ORDER[a.status as Status] - STATUS_ORDER[b.status as Status];
          break;
        case 'owner':
          cmp = (a.owner ?? 'zzz').localeCompare(b.owner ?? 'zzz');
          break;
        case 'due':
          cmp = formatDue(a).sortValue.localeCompare(formatDue(b).sortValue);
          break;
        case 'category':
          cmp = (a.track_or_theme ?? 'zzz').localeCompare(b.track_or_theme ?? 'zzz');
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return out;
  }, [workstreams, filters, search, sortKey, sortDir]);

  const activeFilterCount =
    filters.pillar.size +
    filters.status.size +
    filters.owner.size +
    filters.category.size +
    (search.trim() ? 1 : 0);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function clearAll() {
    setFilters(emptyFilters());
    setSearch('');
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
            placeholder="Search title, category, owner"
            className="w-full rounded-md border border-border bg-surface py-1.5 pl-8 pr-3 text-[13px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        <FilterDropdown
          label="Pillar"
          options={distinct.pillars}
          selected={filters.pillar}
          onChange={(s) => setFilters((f) => ({ ...f, pillar: s }))}
          optionLabel={pillarLabel}
        />
        <FilterDropdown
          label="Status"
          options={distinct.statuses}
          selected={filters.status}
          onChange={(s) => setFilters((f) => ({ ...f, status: s }))}
          optionLabel={(s) => STATUS_LABEL[s as Status] ?? s}
        />
        <FilterDropdown
          label="Owner"
          options={distinct.owners}
          selected={filters.owner}
          onChange={(s) => setFilters((f) => ({ ...f, owner: s }))}
        />
        <FilterDropdown
          label="Category"
          options={distinct.categories}
          selected={filters.category}
          onChange={(s) => setFilters((f) => ({ ...f, category: s }))}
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
            {visible.length} of {workstreams.length}
          </span>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[920px]">
            <div className="grid grid-cols-[110px_1.6fr_0.9fr_0.8fr_0.9fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <SortHeader label="Status"   sortKey="status"   current={{ key: sortKey, dir: sortDir }} onClick={toggleSort} />
              <SortHeader label="Workstream" sortKey={null}    current={{ key: sortKey, dir: sortDir }} onClick={toggleSort} />
              <SortHeader label="Pillar"   sortKey="pillar"   current={{ key: sortKey, dir: sortDir }} onClick={toggleSort} />
              <SortHeader label="Owner"    sortKey="owner"    current={{ key: sortKey, dir: sortDir }} onClick={toggleSort} />
              <SortHeader label="Due"      sortKey="due"      current={{ key: sortKey, dir: sortDir }} onClick={toggleSort} />
              <div></div>
            </div>

            {visible.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">
                No workstreams match the current filters.
              </div>
            ) : (
              visible.map((w) => {
                const status = w.status as Status;
                const due = formatDue(w);
                const ownerTbc = !w.owner || w.owner === 'TBC';
                return (
                  <div
                    key={w.id}
                    className={`grid grid-cols-[110px_1.6fr_0.9fr_0.8fr_0.9fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0 ${
                      isAdmin ? 'cursor-pointer transition-colors hover:bg-surface-2' : ''
                    }`}
                    onClick={isAdmin ? () => onEdit(w) : undefined}
                  >
                    <div>
                      <span
                        className={`inline-flex items-center gap-2 rounded-sm px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-white ${STATUS_BG[status]}`}
                      >
                        {STATUS_LABEL[status] ?? status}
                      </span>
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-text">{w.title}</p>
                      {w.track_or_theme && (
                        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                          {w.track_or_theme}
                        </p>
                      )}
                    </div>
                    <p className="font-mono text-[11.5px] text-text-2">{pillarLabel(w.pillar_id)}</p>
                    <p
                      className={`font-mono text-[11.5px] ${ownerTbc ? 'text-muted' : 'text-text-2'}`}
                    >
                      {w.owner ?? 'TBC'}
                    </p>
                    <p className="font-mono text-[11.5px] text-text-2">{due.value}</p>
                    <div className="text-right">
                      {isAdmin && (
                        <span className="kicker text-accent">Edit</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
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
  sortKey: SortKey | null;
  current: { key: SortKey; dir: SortDir };
  onClick: (k: SortKey) => void;
}) {
  if (sortKey === null) return <div>{label}</div>;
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
