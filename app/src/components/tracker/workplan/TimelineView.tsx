import { useMemo } from 'react';
import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
  startOfToday,
} from 'date-fns';
import type { Tables } from '../../../lib/database.types';
import { WorkstreamCard } from '../WorkstreamCard';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

interface TimelineViewProps {
  pillars: Pillar[];
  workstreams: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}

const VIEW_MONTHS = 6;

/*
  Horizontal timeline of dated workstreams. Six months from today by
  default. Cards without a due_date (ONGOING / INTERNAL / no date) are
  collected into a separate row at the top so they aren't lost.
*/
export function TimelineView({ pillars, workstreams, isAdmin, onEdit }: TimelineViewProps) {
  const today = startOfToday();

  const months = useMemo(() => {
    return Array.from({ length: VIEW_MONTHS }, (_, i) => {
      const ref = addMonths(today, i);
      return {
        start: startOfMonth(ref),
        end: endOfMonth(ref),
        label: format(ref, 'MMM yyyy'),
      };
    });
  }, [today]);

  const totalDays = differenceInCalendarDays(months[months.length - 1].end, months[0].start) + 1;

  const dated = workstreams.filter((w) => w.due_date);
  const undated = workstreams.filter((w) => !w.due_date);

  function offsetFor(date: string): number {
    const d = parseISO(date);
    const diff = differenceInCalendarDays(d, months[0].start);
    return (Math.max(0, Math.min(totalDays - 1, diff)) / totalDays) * 100;
  }

  const groupedDated = pillars.map((p) => ({
    pillar: p,
    cards: dated.filter((w) => w.pillar_id === p.id),
  }));

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[960px]">
            {/* Month strip */}
            <div className="relative grid grid-cols-6 border-b border-border bg-surface-2">
              {months.map((m, i) => (
                <div
                  key={i}
                  className="border-r border-border-soft px-3 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2 last:border-r-0"
                >
                  {m.label}
                </div>
              ))}
              {/* Today line */}
              <div
                aria-hidden
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent"
                style={{ left: `${offsetFor(format(today, 'yyyy-MM-dd'))}%` }}
              />
            </div>

            {/* Pillar rows */}
            {groupedDated.map(({ pillar, cards }) => (
              <div
                key={pillar.id}
                className="relative border-b border-border-soft last:border-b-0"
              >
                <div className="absolute left-0 top-2 z-10 ml-3 inline-flex items-center gap-1.5 rounded bg-surface px-2 py-0.5 font-mono text-[10px] tracking-[0.05em] text-text-2 shadow-sm">
                  <span className="text-accent">{pillar.num}</span>
                  {pillar.name}
                </div>
                <div className="relative h-[120px]">
                  {cards.map((card, idx) => {
                    const left = offsetFor(card.due_date!);
                    const top = 8 + ((idx % 3) * 36);
                    return (
                      <div
                        key={card.id}
                        className="absolute"
                        style={{ left: `calc(${left}% - 10px)`, top, width: 240 }}
                      >
                        <WorkstreamCard
                          card={card}
                          isAdmin={isAdmin}
                          onEdit={() => onEdit(card)}
                          draggable={false}
                        />
                      </div>
                    );
                  })}
                  {cards.length === 0 && (
                    <p className="pl-3 pt-12 font-mono text-[11px] text-muted">No dated workstreams.</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {undated.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-border bg-surface-2 px-5 py-3">
            <p className="kicker">Undated · ongoing / internal</p>
          </div>
          <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {undated.map((card) => (
              <WorkstreamCard
                key={card.id}
                card={card}
                isAdmin={isAdmin}
                onEdit={() => onEdit(card)}
                draggable={false}
                topLabel={
                  pillars.find((p) => p.id === card.pillar_id)
                    ? `${pillars.find((p) => p.id === card.pillar_id)?.num} · ${
                        pillars.find((p) => p.id === card.pillar_id)?.name
                      }`
                    : ''
                }
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
