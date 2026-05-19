import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import type { Tables } from '../../../lib/database.types';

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

  const pillarLabel = (id: string) => {
    const p = pillars.find((x) => x.id === id);
    return p ? `${p.num} ${p.name}` : id;
  };

  const sorted = useMemo(() => {
    const arr = [...workstreams];
    arr.sort((a, b) => {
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
    return arr;
  }, [workstreams, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[920px]">
          <div className="grid grid-cols-[110px_1.6fr_0.9fr_0.8fr_0.9fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <SortHeader label="Status"   active={sortKey === 'status'}   dir={sortDir} onClick={() => toggleSort('status')} />
            <SortHeader label="Workstream" active={false} dir={sortDir} onClick={() => {}} disabled />
            <SortHeader label="Pillar"   active={sortKey === 'pillar'}   dir={sortDir} onClick={() => toggleSort('pillar')} />
            <SortHeader label="Owner"    active={sortKey === 'owner'}    dir={sortDir} onClick={() => toggleSort('owner')} />
            <SortHeader label="Due"      active={sortKey === 'due'}      dir={sortDir} onClick={() => toggleSort('due')} />
            <div></div>
          </div>

          {sorted.map((w) => {
            const status = w.status as Status;
            const due = formatDue(w);
            const ownerTbc = !w.owner || w.owner === 'TBC';
            return (
              <div
                key={w.id}
                className="grid grid-cols-[110px_1.6fr_0.9fr_0.8fr_0.9fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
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
                <p className={`font-mono text-[11.5px] ${ownerTbc ? 'text-muted' : 'text-text-2'}`}>
                  {w.owner ?? 'TBC'}
                </p>
                <p className="font-mono text-[11.5px] text-text-2">{due.value}</p>
                <div className="text-right">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => onEdit(w)}
                      className="kicker text-accent transition-opacity hover:opacity-80"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
  disabled,
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  disabled?: boolean;
}) {
  if (disabled) return <div>{label}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 text-left transition-colors hover:text-text ${
        active ? 'text-text' : ''
      }`}
    >
      {label}
      {active && <span>{dir === 'asc' ? '↑' : '↓'}</span>}
    </button>
  );
}
