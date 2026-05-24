import { useEffect, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';
import { WorkstreamCard } from '../WorkstreamCard';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

interface PillarBoardProps {
  pillars: Pillar[];
  workstreams: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
  onAdd: (pillarId: string) => void;
  onReload: () => void;
  setError: (s: string | null) => void;
}

/*
  Default kanban view: 4 columns by pillar. Dragging a card to a different
  column changes its pillar_id. Drag within a column reorders sort_order.
*/
export function PillarBoard({
  pillars,
  workstreams,
  isAdmin,
  onEdit,
  onAdd,
  onReload,
  setError,
}: PillarBoardProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  // Focused-pillar mode: when the URL hash is `#pillar-{id}` (sidebar
  // workstream links use this format), filter the board to render only
  // that pillar full-width — gives users the "go to that workstream's
  // page" feel that hash-only navigation can't on a 4-column desktop
  // grid where all columns are already in view.
  const [focusedPillarId, setFocusedPillarId] = useState<string | null>(null);
  useEffect(() => {
    function syncFromHash() {
      const m = window.location.hash.match(/^#pillar-([\w-]+)$/);
      setFocusedPillarId(m ? m[1] : null);
    }
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const allColumns = pillars.map((p) => ({
    pillar: p,
    cards: workstreams
      .filter((w) => w.pillar_id === p.id)
      .sort((a, b) => a.sort_order - b.sort_order),
  }));
  const focusedPillar =
    focusedPillarId != null
      ? pillars.find((p) => p.id === focusedPillarId) ?? null
      : null;
  const columns = focusedPillar
    ? allColumns.filter((c) => c.pillar.id === focusedPillar.id)
    : allColumns;

  function clearFocus() {
    // Removing the hash via replaceState avoids pushing a new history
    // entry just for clearing focus.
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search,
      );
      setFocusedPillarId(null);
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    let fromCol = -1;
    let fromIdx = -1;
    for (let c = 0; c < columns.length; c++) {
      const i = columns[c].cards.findIndex((card) => card.id === activeId);
      if (i !== -1) {
        fromCol = c;
        fromIdx = i;
        break;
      }
    }
    if (fromCol === -1) return;
    const moving = columns[fromCol].cards[fromIdx];

    let toCol = columns.findIndex((c) => c.pillar.id === overId);
    let toIdx = 0;
    if (toCol === -1) {
      for (let c = 0; c < columns.length; c++) {
        const i = columns[c].cards.findIndex((card) => card.id === overId);
        if (i !== -1) {
          toCol = c;
          toIdx = i;
          break;
        }
      }
    } else {
      toIdx = columns[toCol].cards.length;
    }
    if (toCol === -1) return;

    const nextColumns = columns.map((col) => ({
      pillar: col.pillar,
      cards: col.cards.slice(),
    }));
    nextColumns[fromCol].cards.splice(fromIdx, 1);
    nextColumns[toCol].cards.splice(toIdx, 0, moving);
    const newPillarId = nextColumns[toCol].pillar.id;

    if (toCol !== fromCol) {
      const { error } = await supabase
        .from('workstreams')
        .update({ pillar_id: newPillarId })
        .eq('id', moving.id);
      if (error) {
        setError(error.message);
        onReload();
        return;
      }
    }

    const affected = nextColumns[toCol].cards.map((c, i) => ({
      id: c.id,
      sort_order: i,
    }));
    if (toCol !== fromCol) {
      affected.push(
        ...nextColumns[fromCol].cards.map((c, i) => ({ id: c.id, sort_order: i })),
      );
    }
    for (const row of affected) {
      const { error } = await supabase
        .from('workstreams')
        .update({ sort_order: row.sort_order })
        .eq('id', row.id);
      if (error) {
        setError(error.message);
        onReload();
        return;
      }
    }
    onReload();
  }

  async function handleSetDriveFolder(pillar: Pillar) {
    const current = pillar.drive_folder_url ?? '';
    const next = window.prompt(
      `Google Drive folder URL for ${pillar.name}`,
      current,
    );
    if (next === null) return; // cancelled
    const value = next.trim() || null;
    const { error } = await supabase
      .from('pillars')
      .update({ drive_folder_url: value })
      .eq('id', pillar.id);
    if (error) {
      setError(error.message);
      return;
    }
    onReload();
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
      {focusedPillar && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/30 bg-surface-2 px-4 py-3">
          <div>
            <p className="kicker text-accent">Showing only</p>
            <p className="text-[14px] font-extrabold text-text">
              {focusedPillar.num} · {focusedPillar.name}
            </p>
          </div>
          <button
            type="button"
            onClick={clearFocus}
            className="kicker text-accent transition-opacity hover:opacity-80"
          >
            ← Show all workstreams
          </button>
        </div>
      )}
      <div
        className={
          focusedPillar
            ? 'grid grid-cols-1 gap-4'
            : 'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4'
        }
      >
        {columns.map(({ pillar, cards }) => (
          <PillarColumn
            key={pillar.id}
            pillar={pillar}
            cards={cards}
            isAdmin={isAdmin}
            onEdit={onEdit}
            onAdd={() => onAdd(pillar.id)}
            onSetDriveFolder={() => handleSetDriveFolder(pillar)}
          />
        ))}
      </div>
    </DndContext>
  );
}

function PillarColumn({
  pillar,
  cards,
  isAdmin,
  onEdit,
  onAdd,
  onSetDriveFolder,
}: {
  pillar: Pillar;
  cards: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
  onAdd: () => void;
  onSetDriveFolder: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: pillar.id });

  return (
    // id anchor lets the sidebar's "P1 · Fundraising" etc links deep-link
    // straight to this column via /tracker#pillar-{id}. scroll-margin
    // pushes the column down a bit so the page chrome doesn't cover
    // the column heading when the browser auto-scrolls.
    <div
      id={`pillar-${pillar.id}`}
      className="card flex scroll-mt-24 flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13.5px] font-bold tracking-[-0.005em]">
          <span className="font-mono text-[10px] tracking-[0.05em] text-accent">{pillar.num}</span>
          <span className="text-text">{pillar.name}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {pillar.drive_folder_url && (
            <a
              href={pillar.drive_folder_url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open documents in Drive"
              aria-label={`Open ${pillar.name} documents in Drive`}
              className="rounded p-1 text-text-2 transition-colors hover:bg-surface-3 hover:text-accent"
            >
              <FolderIcon />
            </a>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={onSetDriveFolder}
              title={pillar.drive_folder_url ? 'Change Drive folder' : 'Set Drive folder'}
              className="rounded p-1 text-muted transition-colors hover:bg-surface-3 hover:text-accent"
            >
              <PencilSmallIcon />
            </button>
          )}
          <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[11px] text-text-2">
            {cards.length}
          </span>
        </div>
      </div>

      <div
        ref={setNodeRef}
        className={`flex min-h-[220px] flex-col gap-2 p-2.5 transition-colors ${
          isOver ? 'bg-surface-2' : ''
        }`}
      >
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <SortableCard key={card.id} card={card} isAdmin={isAdmin} onEdit={onEdit} />
          ))}
        </SortableContext>
        {isAdmin && (
          <button
            type="button"
            onClick={onAdd}
            className="mt-1 flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border-soft px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:bg-surface-2 hover:text-accent"
          >
            <PlusIcon />
            Add activity
          </button>
        )}
      </div>
    </div>
  );
}

function SortableCard({
  card,
  isAdmin,
  onEdit,
}: {
  card: Workstream;
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !isAdmin,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <WorkstreamCard
        card={card}
        isAdmin={isAdmin}
        onEdit={() => onEdit(card)}
        dragHandleProps={{ ...attributes, ...listeners }}
        isDragging={isDragging}
      />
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

function FolderIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 4h5l2 2.5h9a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
    </svg>
  );
}

function PencilSmallIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}
