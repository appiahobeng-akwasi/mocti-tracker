import type { Card } from '../../lib/home/cards';

/*
  One card in the home queue. Dumb component — all the intelligence
  for what to render lives in the per-kind loader. Renders the kind
  kicker, title, optional subtitle, and a single primary CTA that
  navigates to the source page.

  Two presentation modes:
    full    — slot 1..10, large layout with CTA button
    compact — slot 11..50, one-line dense row, no CTA button
*/
interface Props {
  card: Card;
  presentation?: 'full' | 'compact';
}

const KIND_LABEL: Record<Card['kind'], string> = {
  draft: 'Proposal',
  booking: "Minister booking",
  booking_update: 'Booking update',
  decision: 'Decision',
  risk: 'Risk',
  day: 'Recognised day',
  mention: 'Chat mention',
  pipeline: 'Pipeline',
};

export function HomeCard({ card, presentation = 'full' }: Props) {
  if (presentation === 'compact') {
    return (
      <a
        href={card.targetUrl}
        className="flex items-center gap-3 border-b border-border-soft px-4 py-2 text-left transition-colors hover:bg-surface-2 last:border-b-0"
      >
        <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted">
          {KIND_LABEL[card.kind]}
        </span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] text-text">{card.title}</span>
        <span className="shrink-0 font-mono text-[10px] text-muted">{formatAge(card.createdAt)}</span>
      </a>
    );
  }

  return (
    <a
      href={card.targetUrl}
      aria-label={`${KIND_LABEL[card.kind]}: ${card.title}`}
      className="block rounded-md border border-border bg-surface px-4 py-3 transition-colors hover:border-accent/40 hover:bg-surface-2"
    >
      <p className="kicker mb-1 text-text-2">{KIND_LABEL[card.kind]}</p>
      <p className="text-[13.5px] font-bold text-text">{card.title}</p>
      {card.subtitle && (
        <p className="mt-1 font-mono text-[10.5px] text-text-2">{card.subtitle}</p>
      )}
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-muted">{formatAge(card.createdAt)}</span>
        <span className="inline-flex items-center rounded-md bg-text px-3 py-1 text-[11.5px] font-semibold text-surface">
          {card.primaryCtaLabel}
        </span>
      </div>
    </a>
  );
}

function formatAge(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const wks = Math.floor(days / 7);
  return `${wks}w ago`;
}
