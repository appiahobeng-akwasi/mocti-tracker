import type { Card } from '../../lib/home/cards';
import { HomeCard } from './HomeCard';

/*
  The left column of the home page. Takes a flat Card[] (already
  loaded + merged by TrackerHome), sorts by urgencyScore desc with
  createdAt as tie-breaker, then renders:
    - up to 10 full cards
    - 11..50 as compact one-line rows
    - 51+ collapsed under a single "+N more" link

  If `loading` is true and there are no cards yet, skeleton placeholders
  are shown. If `loading` is false and cards.length === 0, the parent
  swaps in <EmptyScoreboard /> — HomeQueue itself just returns null.
*/
interface Props {
  cards: Card[];
  loading: boolean;
  errorMessages?: string[];
}

export function HomeQueue({ cards, loading, errorMessages = [] }: Props) {
  if (loading && cards.length === 0) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[88px] animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  }

  if (cards.length === 0) return null;

  const sorted = [...cards].sort((a, b) => {
    if (a.urgencyScore !== b.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return b.createdAt.localeCompare(a.createdAt);
  });
  const top = sorted.slice(0, 10);
  const compact = sorted.slice(10, 50);
  const remaining = sorted.length - 50;

  return (
    <div>
      <div className="space-y-2">
        {top.map((c) => (
          <HomeCard key={`${c.kind}:${c.recordId}`} card={c} presentation="full" />
        ))}
      </div>
      {compact.length > 0 && (
        <div className="mt-6">
          <p className="kicker mb-2 text-text-2">More waiting · {compact.length}</p>
          <div className="card overflow-hidden">
            {compact.map((c) => (
              <HomeCard key={`${c.kind}:${c.recordId}:compact`} card={c} presentation="compact" />
            ))}
          </div>
        </div>
      )}
      {remaining > 0 && (
        // The +N overflow link points at /admin/proposals as a pragmatic
        // fallback: at the 50+ card threshold the queue is almost always
        // dominated by draft proposals (the other kinds cap at 25 each
        // in their loaders and rarely fill). Non-draft overflow users
        // can still reach the deeper page from the individual card row.
        <a
          href="/admin/proposals"
          className="mt-3 inline-flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:text-accent"
        >
          +{remaining} more in the queue →
        </a>
      )}
      {errorMessages.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {errorMessages.map((m, i) => (
            <p
              key={i}
              className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[11.5px] text-status-blocked"
            >
              {m}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
