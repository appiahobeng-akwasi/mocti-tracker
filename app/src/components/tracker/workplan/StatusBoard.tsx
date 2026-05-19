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
type Status = 'on_track' | 'at_risk' | 'blocked' | 'done';

const STATUSES: Array<{ key: Status; label: string; accent: string }> = [
  { key: 'on_track', label: 'On Track', accent: 'text-status-on-track' },
  { key: 'at_risk', label: 'At Risk', accent: 'text-status-at-risk' },
  { key: 'blocked', label: 'Blocked', accent: 'text-status-blocked' },
  { key: 'done', label: 'Done', accent: 'text-status-done' },
];

interface StatusBoardProps {
  pillars: Pillar[];
  workstreams: Workstream[];
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
  onReload: () => void;
  setError: (s: string | null) => void;
}

/*
  Status view: 4 columns by status (On Track / At Risk / Blocked / Done).
  Dragging a card to a different column updates its status. This resolves
  the brief's "Cards can be dragged between status states" requirement
  that the pillar-grouped board could not satisfy.

  Each card carries a small pillar label at the top so the user still
  knows which pillar the workstream belongs to.
*/
export function StatusBoard({
  pillars,
  workstreams,
  isAdmin,
  onEdit,
  onReload,
  setError,
}: StatusBoardProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const pillarLabel = (id: string) => {
    const p = pillars.find((x) => x.id === id);
    return p ? `${p.num} · ${p.name}` : id;
  };

  const columns = STATUSES.map((s) => ({
    status: s,
    cards: workstreams
      .filter((w) => w.status === s.key)
      .sort((a, b) => a.sort_order - b.sort_order),
  }));

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const moving = workstreams.find((w) => w.id === activeId);
    if (!moving) return;

    // Find target status column either by column id or by the card we dropped on.
    let newStatus: Status | null = null;
    if (STATUSES.some((s) => s.key === overId)) {
      newStatus = overId as Status;
    } else {
      const overCard = workstreams.find((w) => w.id === overId);
      if (overCard) newStatus = overCard.status as Status;
    }
    if (!newStatus || newStatus === moving.status) return;

    const { error } = await supabase
      .from('workstreams')
      .update({ status: newStatus })
      .eq('id', moving.id);
    if (error) {
      setError(error.message);
    }
    onReload();
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={handleDragEnd}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {columns.map(({ status, cards }) => (
          <StatusColumn
            key={status.key}
            statusKey={status.key}
            label={status.label}
            accentClass={status.accent}
            cards={cards}
            pillarLabel={pillarLabel}
            isAdmin={isAdmin}
            onEdit={onEdit}
          />
        ))}
      </div>
    </DndContext>
  );
}

function StatusColumn({
  statusKey,
  label,
  accentClass,
  cards,
  pillarLabel,
  isAdmin,
  onEdit,
}: {
  statusKey: Status;
  label: string;
  accentClass: string;
  cards: Workstream[];
  pillarLabel: (id: string) => string;
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: statusKey });
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-4 py-3.5">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold tracking-[-0.005em]">
          <span className={`font-mono text-[10px] tracking-[0.05em] ${accentClass}`}>●</span>
          <span className="text-text">{label}</span>
        </div>
        <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[11px] text-text-2">
          {cards.length}
        </span>
      </div>

      <div
        ref={setNodeRef}
        className={`flex min-h-[220px] flex-col gap-2 p-2.5 transition-colors ${
          isOver ? 'bg-accent/5' : ''
        }`}
      >
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <SortableCard
              key={card.id}
              card={card}
              topLabel={pillarLabel(card.pillar_id)}
              isAdmin={isAdmin}
              onEdit={onEdit}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <p className="px-1 py-2 font-mono text-[11px] text-muted">No workstreams.</p>
        )}
      </div>
    </div>
  );
}

function SortableCard({
  card,
  topLabel,
  isAdmin,
  onEdit,
}: {
  card: Workstream;
  topLabel: string;
  isAdmin: boolean;
  onEdit: (w: Workstream) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: !isAdmin,
  });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
      <WorkstreamCard
        card={card}
        topLabel={topLabel}
        isAdmin={isAdmin}
        onEdit={() => onEdit(card)}
        dragHandleProps={{ ...attributes, ...listeners }}
        isDragging={isDragging}
      />
    </div>
  );
}
