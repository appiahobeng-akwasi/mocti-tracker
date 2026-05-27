import { format, parseISO } from 'date-fns';
import type { ActivityItem } from '../../lib/home/loaders';

/*
  Right-rail awareness panel. Read-only, never has CTAs. Each row is
  one line: timestamp · actor · body. Chat rows are clickable (go to
  the channel); audit rows are not.
*/
interface Props {
  items: ActivityItem[];
  loading: boolean;
}

export function ActivityRail({ items, loading }: Props) {
  return (
    <aside className="hidden w-[360px] shrink-0 lg:block">
      <p className="kicker mb-3 text-text-2">Team activity</p>
      {loading && items.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[36px] animate-pulse rounded-md bg-surface-2" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-md border border-border bg-surface px-3 py-3 text-[12px] text-muted">
          Nothing recent.
        </p>
      ) : (
        <div className="card overflow-hidden">
          {items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
        </div>
      )}
    </aside>
  );
}

function Row({ item }: { item: ActivityItem }) {
  const time = format(parseISO(item.timestamp), 'HH:mm');
  const body = (
    <div className="flex items-start gap-2.5 border-b border-border-soft px-3 py-2 last:border-b-0">
      <span className="shrink-0 font-mono text-[10px] text-muted">{time}</span>
      <div className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] text-text">
          <span className="font-semibold">{item.actorLabel}</span>
          <span className="text-text-2"> · {item.body}</span>
        </span>
      </div>
    </div>
  );
  if (item.targetUrl) {
    return (
      <a href={item.targetUrl} className="block transition-colors hover:bg-surface-2">
        {body}
      </a>
    );
  }
  return body;
}
