import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { StatusPill, BORDER_CLASSES, type WorkstreamStatus } from './StatusPill';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

interface PillarColumn {
  pillar: Pillar;
  cards: Workstream[];
}

function formatDue(card: Workstream): string {
  if (card.due_label) return card.due_label;
  if (card.due_date) return `DUE ${format(parseISO(card.due_date), 'd MMM').toUpperCase()}`;
  return '';
}

export function KanbanBoard() {
  const [columns, setColumns] = useState<PillarColumn[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [pillarsRes, workstreamsRes] = await Promise.all([
        supabase.from('pillars').select('*').order('id'),
        supabase
          .from('workstreams')
          .select('*')
          .order('pillar_id')
          .order('sort_order'),
      ]);
      if (cancelled) return;
      if (pillarsRes.error || workstreamsRes.error) {
        setError(pillarsRes.error?.message ?? workstreamsRes.error?.message ?? 'Unknown error');
        return;
      }
      const cardsByPillar = new Map<string, Workstream[]>();
      for (const w of workstreamsRes.data ?? []) {
        const arr = cardsByPillar.get(w.pillar_id) ?? [];
        arr.push(w);
        cardsByPillar.set(w.pillar_id, arr);
      }
      setColumns(
        (pillarsRes.data ?? []).map((p) => ({
          pillar: p,
          cards: cardsByPillar.get(p.id) ?? [],
        })),
      );
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load workstreams: {error}
      </p>
    );
  }

  if (!columns) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="min-h-[220px] animate-pulse rounded border border-border bg-surface"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      {columns.map(({ pillar, cards }) => (
        <PillarColumnView key={pillar.id} pillar={pillar} cards={cards} />
      ))}
    </div>
  );
}

function PillarColumnView({ pillar, cards }: { pillar: Pillar; cards: Workstream[] }) {
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold tracking-[-0.005em]">
          <span className="font-mono text-[10px] tracking-[0.05em] text-accent">{pillar.num}</span>
          <span className="text-text">{pillar.name}</span>
        </div>
        <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[11px] text-text-2">
          {cards.length}
        </span>
      </div>
      <div className="flex min-h-[220px] flex-col gap-2 p-2.5">
        {cards.map((card) => (
          <WorkstreamCard key={card.id} card={card} />
        ))}
      </div>
    </div>
  );
}

function WorkstreamCard({ card }: { card: Workstream }) {
  const status = card.status as WorkstreamStatus;
  const owner = card.owner ?? 'TBC';
  const ownerIsTbc = !card.owner || card.owner === 'TBC';
  const due = formatDue(card);

  return (
    <div
      className={`group rounded-md border border-border-soft border-l-[3px] bg-surface px-3 py-2.5 shadow-[0_1px_2px_rgba(28,36,52,0.04)] transition-all hover:border-border hover:shadow-[0_2px_6px_rgba(28,36,52,0.08)] ${BORDER_CLASSES[status] ?? 'border-l-dim'}`}
    >
      <StatusPill status={status} />
      <p className="mt-2 text-[13px] font-medium leading-snug text-text">{card.title}</p>
      <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[10.5px]">
        <span
          className={`rounded-sm bg-surface-2 px-1.5 py-0.5 ${
            ownerIsTbc ? 'text-muted' : 'text-text-2'
          }`}
        >
          {owner}
        </span>
        {due && <span className="text-muted">{due}</span>}
      </div>
    </div>
  );
}
