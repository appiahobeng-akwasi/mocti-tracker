import { format, parseISO } from 'date-fns';
import type { Tables } from '../../lib/database.types';

type Workstream = Tables<'workstreams'>;
type Status = 'on_track' | 'at_risk' | 'blocked' | 'done';

/*
  Solid-status workstream card. Each card is fully tinted by status:
  green = on track, amber = at risk, red = blocked, blue = done. The
  colour conveys the status so the status pill is omitted. Owner, due,
  and an optional category chip sit underneath the title in small mono
  type with white-on-colour styling tuned for contrast.
*/

const SURFACE: Record<Status, string> = {
  on_track: 'bg-status-on-track',
  at_risk: 'bg-status-at-risk',
  blocked: 'bg-status-blocked',
  done: 'bg-status-done',
};

const SURFACE_HOVER: Record<Status, string> = {
  on_track: 'hover:brightness-110',
  at_risk: 'hover:brightness-110',
  blocked: 'hover:brightness-110',
  done: 'hover:brightness-110',
};

function formatDue(card: Workstream): string {
  if (card.due_label) return card.due_label;
  if (card.due_date) return `DUE ${format(parseISO(card.due_date), 'd MMM').toUpperCase()}`;
  return '';
}

interface WorkstreamCardProps {
  card: Workstream;
  isAdmin?: boolean;
  onEdit?: () => void;
  // Optional drag-handle props (from dnd-kit's useSortable bindings).
  dragHandleProps?: Record<string, unknown>;
  isDragging?: boolean;
  /*
    When true (default), the card sets cursor styling for dragging. Set
    false when the parent view doesn't enable DnD (e.g. the list view).
  */
  draggable?: boolean;
  /*
    Optional context label rendered at the top of the card. Used by views
    that aren't grouped by pillar (e.g. status view shows the pillar; the
    by-owner view shows nothing here).
  */
  topLabel?: string;
}

export function WorkstreamCard({
  card,
  isAdmin,
  onEdit,
  dragHandleProps,
  isDragging,
  draggable = true,
  topLabel,
}: WorkstreamCardProps) {
  const status = card.status as Status;
  const owner = card.owner ?? 'TBC';
  const ownerIsTbc = !card.owner || card.owner === 'TBC';
  const due = formatDue(card);

  return (
    <div
      {...dragHandleProps}
      className={`group relative rounded-md px-3.5 py-3 text-white shadow-sm transition-all ${
        SURFACE[status] ?? 'bg-dim'
      } ${SURFACE_HOVER[status] ?? ''} ${draggable && isAdmin ? 'cursor-grab active:cursor-grabbing' : ''} ${
        isDragging ? 'opacity-60' : ''
      }`}
    >
      {topLabel && (
        <p className="mb-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/75">
          {topLabel}
        </p>
      )}

      <p className="pr-6 text-[13px] font-bold leading-snug text-white">{card.title}</p>

      <div className="mt-2.5 flex items-center justify-between gap-2 font-mono text-[10.5px]">
        <span
          className={`rounded-sm bg-white/15 px-1.5 py-0.5 ${
            ownerIsTbc ? 'text-white/70' : 'text-white'
          }`}
        >
          {owner}
        </span>
        {due && <span className="text-white/85">{due}</span>}
      </div>

      {card.track_or_theme && (
        <div className="mt-2">
          <span className="inline-block rounded-sm bg-white/20 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-white">
            {card.track_or_theme}
          </span>
        </div>
      )}

      <div className="absolute right-2 top-2 flex items-center gap-1">
        {card.drive_folder_url && (
          <a
            href={card.drive_folder_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Open documents in Drive"
            title="Open documents"
            className="rounded p-1 text-white/85 transition-colors hover:bg-white/15 hover:text-white"
          >
            <FolderIcon />
          </a>
        )}
        {isAdmin && onEdit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Edit activity"
            className="rounded p-1 text-white/70 opacity-0 transition-opacity hover:bg-white/15 hover:text-white group-hover:opacity-100"
          >
            <PencilIcon />
          </button>
        )}
      </div>
    </div>
  );
}

function FolderIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 4h5l2 2.5h9a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg
      width="13"
      height="13"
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
