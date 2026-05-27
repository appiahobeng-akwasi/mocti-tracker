import { useCallback, useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  DndContext,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { StatusPill, BORDER_CLASSES, type WorkstreamStatus } from './StatusPill';
import { useAuth } from '../AuthGate';
import { WorkstreamEditModal } from '../admin/WorkstreamEditModal';
import { StatusChip } from '../ui/StatusChip';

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
  const { session, can } = useAuth();
  const isAdmin = can.isAdmin;

  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [columns, setColumns] = useState<PillarColumn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: 'create'; defaultPillarId: string }
    | { open: true; mode: 'edit'; workstream: Workstream }
  >({ open: false });

  const load = useCallback(async () => {
    const [pillarsRes, workstreamsRes] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase.from('workstreams').select('*').order('pillar_id').order('sort_order'),
    ]);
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
    setPillars(pillarsRes.data ?? []);
    setColumns(
      (pillarsRes.data ?? []).map((p) => ({
        pillar: p,
        cards: cardsByPillar.get(p.id) ?? [],
      })),
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ---- DnD setup ----------------------------------------------------------
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || !columns) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    // Find the card being dragged and its current location.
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

    // Determine the target column: dropping on a card uses that card's column;
    // dropping on the empty area of a column uses the column id directly.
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
      toIdx = columns[toCol].cards.length; // dropped on column body -> append
    }
    if (toCol === -1) return;

    // Optimistically reorder client-side, then persist.
    const nextColumns = columns.map((col) => ({ pillar: col.pillar, cards: col.cards.slice() }));
    nextColumns[fromCol].cards.splice(fromIdx, 1);
    nextColumns[toCol].cards.splice(toIdx, 0, moving);

    const newPillarId = nextColumns[toCol].pillar.id;
    setColumns(nextColumns);

    const affected = nextColumns[toCol].cards.map((c, i) => ({ id: c.id, sort_order: i }));
    if (toCol !== fromCol) {
      affected.push(
        ...nextColumns[fromCol].cards.map((c, i) => ({ id: c.id, sort_order: i })),
      );
    }

    // Update the moved card's pillar if it changed columns.
    if (toCol !== fromCol) {
      const { error: e1 } = await supabase
        .from('workstreams')
        .update({ pillar_id: newPillarId })
        .eq('id', moving.id);
      if (e1) {
        setError(e1.message);
        load();
        return;
      }
    }

    // Persist sort_order for all affected cards. RLS allows admin writes only.
    for (const row of affected) {
      const { error: e2 } = await supabase
        .from('workstreams')
        .update({ sort_order: row.sort_order })
        .eq('id', row.id);
      if (e2) {
        setError(e2.message);
        load();
        return;
      }
    }
  }

  // ---- Render -------------------------------------------------------------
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

  const onEdit = (w: Workstream) =>
    setModalState({ open: true, mode: 'edit', workstream: w });
  const onAdd = (pid: string) =>
    setModalState({ open: true, mode: 'create', defaultPillarId: pid });

  // For create mode the pillar comes from the column the user clicked. For
  // edit mode it comes from the row. Pick whichever the modal currently shows.
  const targetPillarId =
    modalState.open && modalState.mode === 'create'
      ? modalState.defaultPillarId
      : modalState.open && modalState.mode === 'edit'
      ? modalState.workstream.pillar_id
      : null;
  const proposalMode = targetPillarId
    ? !can.editWorkstream(targetPillarId) && can.proposeInWorkstream(targetPillarId)
    : false;

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {columns.map(({ pillar, cards }) => (
            <PillarColumnView
              key={pillar.id}
              pillar={pillar}
              cards={cards}
              isAdmin={isAdmin}
              canEditThis={can.editWorkstream(pillar.id)}
              canProposeThis={can.proposeInWorkstream(pillar.id)}
              onEdit={onEdit}
              onAdd={() => onAdd(pillar.id)}
            />
          ))}
        </div>
      </DndContext>

      <WorkstreamEditModal
        open={modalState.open}
        onClose={() => setModalState({ open: false })}
        mode={modalState.open ? modalState.mode : 'create'}
        workstream={modalState.open && modalState.mode === 'edit' ? modalState.workstream : undefined}
        defaultPillarId={
          modalState.open && modalState.mode === 'create' ? modalState.defaultPillarId : undefined
        }
        pillars={pillars}
        proposalMode={proposalMode}
        currentUserId={session.user.id}
        onSaved={load}
      />
    </>
  );
}

function PillarColumnView({
  pillar,
  cards,
  isAdmin,
  canEditThis,
  canProposeThis,
  onEdit,
  onAdd,
}: {
  pillar: Pillar;
  cards: Workstream[];
  isAdmin: boolean;
  canEditThis: boolean;
  canProposeThis: boolean;
  onEdit: (w: Workstream) => void;
  onAdd: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: pillar.id });
  const proposeOnly = !canEditThis && canProposeThis;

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

      <div
        ref={setNodeRef}
        className={`flex min-h-[220px] flex-col gap-2 p-2.5 transition-colors ${
          isOver ? 'bg-surface-2' : ''
        }`}
      >
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <WorkstreamCard
              key={card.id}
              card={card}
              canEditThis={canEditThis}
              onEdit={() => onEdit(card)}
            />
          ))}
        </SortableContext>
        {(canEditThis || canProposeThis) && (
          <button
            type="button"
            onClick={onAdd}
            className="mt-1 flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border-soft px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:border-accent hover:bg-surface-2 hover:text-accent"
          >
            <PlusIcon />
            {proposeOnly ? 'Propose workstream' : 'Add workstream'}
          </button>
        )}
      </div>
    </div>
  );
}

function WorkstreamCard({
  card,
  canEditThis,
  onEdit,
}: {
  card: Workstream;
  canEditThis: boolean;
  onEdit: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !canEditThis,
  });

  const status = card.status as WorkstreamStatus;
  const owner = card.owner ?? 'TBC';
  const ownerIsTbc = !card.owner || card.owner === 'TBC';
  const due = formatDue(card);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      className={`group rounded-md border border-border-soft border-l-[3px] bg-surface px-3 py-2.5 shadow-[0_1px_2px_rgba(28,36,52,0.04)] transition-all hover:border-border hover:shadow-[0_2px_6px_rgba(28,36,52,0.08)] ${
        BORDER_CLASSES[status] ?? 'border-l-dim'
      } ${canEditThis ? 'cursor-grab active:cursor-grabbing' : ''} ${
        isDragging ? 'opacity-50' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <StatusPill status={status} />
          {card.publish_status !== 'published' && <StatusChip status={card.publish_status} />}
        </div>
        {canEditThis && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Edit"
            className="-mr-1 -mt-1 rounded p-1 text-muted opacity-0 transition-opacity hover:bg-surface-2 hover:text-accent group-hover:opacity-100"
          >
            <PencilIcon />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[13px] font-medium leading-snug text-text">{card.title}</p>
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

function PencilIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}
