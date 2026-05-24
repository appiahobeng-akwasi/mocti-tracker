import { format, parseISO } from 'date-fns';
import type { Tables } from '../../lib/database.types';

type Workstream = Tables<'workstreams'>;
type Status = 'on_track' | 'at_risk' | 'blocked' | 'done';

/*
  Monochrome workstream card. Status is communicated by a shape glyph
  in the status chip — no colour anywhere on the card surface:

    ○ on track   (empty circle, "open and moving")
    △ at risk    (warning triangle)
    ■ blocked    (filled square, "stopped")
    ✓ done       (check mark)

  Shapes work for colour-blind readers and make a column of 10 cards
  scannable without the visual fatigue of a stack of saturated blocks.
  Slight weight differentiation (text-text for blocked, text-2 for
  the others) adds the minimum extra emphasis where it matters.
*/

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
  const chipInk = status === 'blocked' ? 'text-text' : 'text-text-2';

  return (
    <div
      {...dragHandleProps}
      className={`group relative rounded-md border border-border-soft bg-surface px-3.5 py-3 shadow-xs transition-all hover:border-border ${
        draggable && isAdmin ? 'cursor-grab active:cursor-grabbing' : ''
      } ${isDragging ? 'opacity-60' : ''}`}
    >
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
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-border-soft bg-surface-2 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${chipInk}`}
        >
          <StatusGlyph status={status} />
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

/*
  Shape-only status indicator. 10x10, currentColor stroke or fill so
  it inherits the chip's text colour (lets us swap text-text vs text-2
  to add subtle visual weight to blocked without using hue).
*/
function StatusGlyph({ status }: { status: Status }) {
  if (status === 'on_track') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <circle cx="5" cy="5" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (status === 'at_risk') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <path
          d="M5 1.5L9 8.5H1L5 1.5z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === 'blocked') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <rect x="1.5" y="1.5" width="7" height="7" rx="1" fill="currentColor" />
      </svg>
    );
  }
  if (status === 'done') {
    return (
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
        <path
          d="M1.5 5.5L4 8L8.5 2.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return null;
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
