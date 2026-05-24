import { format, parseISO } from 'date-fns';
import type { Tables } from '../../lib/database.types';

type Workstream = Tables<'workstreams'>;
type Status = 'on_track' | 'at_risk' | 'blocked' | 'done';

/*
  Low-tone workstream card. Status is communicated by:
    - a 3px coloured stripe on the left edge of the card (scannable at
      a glance even when a column has 10+ cards)
    - a small status chip in the top-right (15% alpha bg + coloured ink)

  Everything else — title, owner, due, category, drive folder — lives
  on the neutral card surface in normal text colours, so four columns
  full of cards read as a calm document instead of a stack of solid
  blocks of colour.
*/

const STATUS_STRIPE: Record<Status, string> = {
  on_track: 'bg-status-on-track',
  at_risk: 'bg-status-at-risk',
  blocked: 'bg-status-blocked',
  done: 'bg-status-done',
};

const STATUS_CHIP: Record<Status, string> = {
  on_track: 'bg-status-on-track/12 text-status-on-track',
  at_risk: 'bg-status-at-risk/15 text-status-at-risk',
  blocked: 'bg-status-blocked/12 text-status-blocked',
  done: 'bg-status-done/12 text-status-done',
};

const STATUS_LABEL: Record<Status, string> = {
  on_track: 'on track',
  at_risk: 'at risk',
  blocked: 'blocked',
  done: 'done',
};

function formatDue(card: Workstream): string {
  if (card.due_label) return card.due_label;
  if (card.due_date) return `Due ${format(parseISO(card.due_date), 'd MMM')}`;
  return '';
}

interface WorkstreamCardProps {
  card: Workstream;
  isAdmin?: boolean;
  onEdit?: () => void;
  dragHandleProps?: Record<string, unknown>;
  isDragging?: boolean;
  draggable?: boolean;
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
      className={`group relative overflow-hidden rounded-md border border-border-soft bg-surface pl-3.5 pr-3 py-3 shadow-xs transition-all hover:border-border ${
        draggable && isAdmin ? 'cursor-grab active:cursor-grabbing' : ''
      } ${isDragging ? 'opacity-60' : ''}`}
    >
      {/* Status stripe — 3px coloured edge on the left. */}
      <span
        className={`absolute inset-y-0 left-0 w-[3px] ${STATUS_STRIPE[status] ?? 'bg-dim'}`}
        aria-hidden
      />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {topLabel && (
            <p className="mb-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-text-2">
              {topLabel}
            </p>
          )}
          <p className="pr-1 text-[13px] font-bold leading-snug text-text">{card.title}</p>
        </div>
        <span
          className={`inline-flex shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${
            STATUS_CHIP[status] ?? 'bg-surface-2 text-text-2'
          }`}
        >
          {STATUS_LABEL[status] ?? status}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10.5px]">
        <span
          className={`rounded-sm bg-surface-2 px-1.5 py-0.5 ${
            ownerIsTbc ? 'text-muted' : 'text-text-2'
          }`}
        >
          {owner}
        </span>
        {due && <span className="text-text-2">{due}</span>}
        {card.track_or_theme && (
          <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 uppercase tracking-[0.06em] text-text-2">
            {card.track_or_theme}
          </span>
        )}
      </div>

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
            className="-mr-1 -mt-1 rounded p-1 text-muted transition-colors hover:bg-surface-2 hover:text-accent"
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
            className="-mr-1 -mt-1 rounded p-1 text-muted opacity-0 transition-all hover:bg-surface-2 hover:text-accent group-hover:opacity-100"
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
