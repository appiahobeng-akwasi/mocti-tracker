import { formatDistanceToNowStrict, parseISO } from 'date-fns';
import {
  channelDisplayName,
  type ChannelWithMeta,
  type Profile,
} from '../../lib/chat';

/*
  Left rail. Groups channels into three sections (All hands, Workstreams,
  Direct messages) and surfaces unread counts as a small monochrome
  badge. The "New direct message" button opens NewDmPicker.
*/
interface Props {
  channels: ChannelWithMeta[];
  profiles: Map<string, Profile>;
  activeId: string | null;
  selfId: string;
  onSelect: (channelId: string) => void;
  onStartNewDm: () => void;
}

export function ChannelList({
  channels,
  profiles,
  activeId,
  selfId,
  onSelect,
  onStartNewDm,
}: Props) {
  const allHands = channels.find((c) => c.channel.kind === 'all');
  const workstreams = channels
    .filter((c) => c.channel.kind === 'workstream')
    .sort((a, b) => (a.channel.pillar_id ?? '').localeCompare(b.channel.pillar_id ?? ''));
  const dms = channels
    .filter((c) => c.channel.kind === 'dm')
    .sort((a, b) => (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''));

  return (
    <aside className="flex h-full flex-col border-r border-border bg-surface-2">
      <header className="border-b border-border px-5 py-4">
        <p className="kicker text-text-2">Chat</p>
        <h1 className="mt-0.5 text-[18px] font-semibold tracking-[-0.005em] text-text">
          Conversations
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-2 py-3">
        {allHands && (
          <Section title="All hands">
            <ChannelRow
              meta={allHands}
              selfId={selfId}
              profiles={profiles}
              active={allHands.channel.id === activeId}
              onClick={() => onSelect(allHands.channel.id)}
            />
          </Section>
        )}

        {workstreams.length > 0 && (
          <Section title="Workstreams">
            {workstreams.map((c) => (
              <ChannelRow
                key={c.channel.id}
                meta={c}
                selfId={selfId}
                profiles={profiles}
                active={c.channel.id === activeId}
                onClick={() => onSelect(c.channel.id)}
              />
            ))}
          </Section>
        )}

        <Section
          title="Direct messages"
          action={
            <button
              type="button"
              onClick={onStartNewDm}
              aria-label="New direct message"
              title="New direct message"
              className="flex h-5 w-5 items-center justify-center rounded text-text-2 transition-colors hover:bg-surface-3 hover:text-text"
            >
              <PlusIcon />
            </button>
          }
        >
          {dms.length === 0 ? (
            <p className="px-3 py-2 font-mono text-[10.5px] text-muted">
              No DMs yet. Tap + to start one.
            </p>
          ) : (
            dms.map((c) => (
              <ChannelRow
                key={c.channel.id}
                meta={c}
                selfId={selfId}
                profiles={profiles}
                active={c.channel.id === activeId}
                onClick={() => onSelect(c.channel.id)}
              />
            ))
          )}
        </Section>
      </div>
    </aside>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-4">
      <div className="mb-1 flex items-center justify-between px-3">
        <p className="kicker text-muted">{title}</p>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

function ChannelRow({
  meta,
  selfId,
  profiles,
  active,
  onClick,
}: {
  meta: ChannelWithMeta;
  selfId: string;
  profiles: Map<string, Profile>;
  active: boolean;
  onClick: () => void;
}) {
  const name = channelDisplayName(meta.channel, meta.members, profiles, selfId);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left transition-colors ${
        active ? 'bg-text text-surface' : 'text-text-2 hover:bg-surface-3 hover:text-text'
      }`}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden
          className={`shrink-0 font-mono text-[11px] ${active ? 'text-surface/70' : 'text-muted'}`}
        >
          {meta.channel.kind === 'dm' ? '@' : '#'}
        </span>
        <span
          className={`truncate text-[13.5px] ${meta.unread > 0 && !active ? 'font-semibold text-text' : 'font-medium'}`}
        >
          {name}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {meta.lastMessageAt && (
          <span
            className={`font-mono text-[10px] ${active ? 'text-surface/60' : 'text-muted'}`}
            title={meta.lastMessageAt}
          >
            {shortRelative(meta.lastMessageAt)}
          </span>
        )}
        {meta.unread > 0 && !active && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-text px-1 font-mono text-[9.5px] text-surface">
            {meta.unread}
          </span>
        )}
      </span>
    </button>
  );
}

function shortRelative(iso: string): string {
  try {
    const d = parseISO(iso);
    const formatted = formatDistanceToNowStrict(d, { addSuffix: false });
    // "12 minutes" -> "12m", "3 hours" -> "3h", "2 days" -> "2d"
    return formatted
      .replace(/ minutes?/, 'm')
      .replace(/ hours?/, 'h')
      .replace(/ days?/, 'd')
      .replace(/ months?/, 'mo')
      .replace(/ years?/, 'y')
      .replace(/ seconds?/, 's');
  } catch {
    return '';
  }
}

function PlusIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
