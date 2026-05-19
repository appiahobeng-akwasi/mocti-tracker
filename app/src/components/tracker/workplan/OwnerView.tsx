import { useMemo } from 'react';
import type { Tables } from '../../../lib/database.types';
import { WorkstreamCard } from '../WorkstreamCard';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

interface OwnerViewProps {
  pillars: Pillar[];
  workstreams: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}

/*
  Grouped by owner. Surfaces individual workload across the four pillars.
  Owners are sorted with named people first, then composite owners
  (e.g. "Hafsatu + Akwasi"), then TBC last.
*/
export function OwnerView({ pillars, workstreams, isAdmin, onEdit }: OwnerViewProps) {
  const grouped = useMemo(() => {
    const m = new Map<string, Workstream[]>();
    for (const w of workstreams) {
      const key = (w.owner ?? 'TBC').trim() || 'TBC';
      const arr = m.get(key) ?? [];
      arr.push(w);
      m.set(key, arr);
    }
    const owners = Array.from(m.keys()).sort((a, b) => {
      // TBC goes last.
      if (a === 'TBC' && b !== 'TBC') return 1;
      if (b === 'TBC' && a !== 'TBC') return -1;
      // Composite owners (e.g. "Hafsatu + Akwasi") after single names.
      const aComp = a.includes('+');
      const bComp = b.includes('+');
      if (aComp !== bComp) return aComp ? 1 : -1;
      return a.localeCompare(b);
    });
    return owners.map((owner) => ({ owner, cards: m.get(owner) ?? [] }));
  }, [workstreams]);

  function pillarLabel(id: string) {
    const p = pillars.find((x) => x.id === id);
    return p ? `${p.num} · ${p.name}` : id;
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {grouped.map(({ owner, cards }) => {
        const isTbc = owner === 'TBC';
        return (
          <div key={owner} className="card flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3.5">
              <p className={`text-[13.5px] font-semibold ${isTbc ? 'text-muted' : 'text-text'}`}>
                {owner}
              </p>
              <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[11px] text-text-2">
                {cards.length}
              </span>
            </div>
            <div className="flex flex-col gap-2 p-2.5">
              {cards.map((card) => (
                <WorkstreamCard
                  key={card.id}
                  card={card}
                  isAdmin={isAdmin}
                  onEdit={() => onEdit(card)}
                  draggable={false}
                  topLabel={pillarLabel(card.pillar_id)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
