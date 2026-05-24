import { useEffect, useMemo, useRef } from 'react';
import { format, parseISO, isSameDay } from 'date-fns';
import {
  summarise,
  type ChannelWithMeta,
  type ChatMessage,
  type ChatReaction,
  type Profile,
} from '../../lib/chat';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';

/*
  Right-pane channel view. Header (channel name + member count for
  groups), scrollable message list with sticky date separators, and the
  composer pinned to the bottom. Auto-scrolls to the latest message
  whenever the list grows. Filters to top-level messages — replies
  live in the thread panel and are summarised here as "N replies".
*/
interface Props {
  channel: ChannelWithMeta;
  title: string;
  messages: ChatMessage[];
  messagesLoading: boolean;
  reactionsByMessage: Map<string, ChatReaction[]>;
  profiles: Map<string, Profile>;
  selfId: string;
  onLocalSend: (m: ChatMessage) => void;
  onLocalEdit: (m: ChatMessage) => void;
  onOpenThread: (messageId: string) => void;
}

export function ChannelView({
  channel,
  title,
  messages,
  messagesLoading,
  reactionsByMessage,
  profiles,
  selfId,
  onLocalSend,
  onLocalEdit,
  onOpenThread,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Index replies per parent so each MessageBubble can show its count
  // + latest-reply timestamp without re-traversing on every render.
  const { topLevel, replyCountByParent, replyLastAtByParent } = useMemo(() => {
    const top: ChatMessage[] = [];
    const counts = new Map<string, number>();
    const lasts = new Map<string, string>();
    for (const m of messages) {
      if (m.parent_message_id) {
        counts.set(m.parent_message_id, (counts.get(m.parent_message_id) ?? 0) + 1);
        const cur = lasts.get(m.parent_message_id);
        if (!cur || cur < m.created_at) lasts.set(m.parent_message_id, m.created_at);
      } else {
        top.push(m);
      }
    }
    return { topLevel: top, replyCountByParent: counts, replyLastAtByParent: lasts };
  }, [messages]);

  const prevLen = useRef(topLevel.length);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const grew = topLevel.length > prevLen.current;
    prevLen.current = topLevel.length;
    if (!grew) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distFromBottom < 240) {
      el.scrollTop = el.scrollHeight;
    }
  }, [topLevel]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    prevLen.current = topLevel.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.channel.id]);

  return (
    <section className="flex h-full min-w-0 flex-col bg-bg">
      <header className="flex items-center justify-between border-b border-border bg-surface px-6 py-3.5">
        <div className="min-w-0">
          <p className="kicker text-text-2">
            {channel.channel.kind === 'dm'
              ? 'Direct message'
              : channel.channel.kind === 'all'
                ? 'Broadcast · everyone'
                : `Workstream · ${channel.channel.pillar_id?.toUpperCase()}`}
          </p>
          <h2 className="mt-0.5 truncate text-[18px] font-semibold text-text">{title}</h2>
        </div>
        {channel.channel.kind !== 'dm' && (
          <p className="shrink-0 font-mono text-[11px] text-text-2">
            {channel.members.length} {channel.members.length === 1 ? 'member' : 'members'}
          </p>
        )}
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto py-3">
        {messagesLoading ? (
          <div className="flex flex-col gap-2 px-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-surface-2" />
            ))}
          </div>
        ) : topLevel.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center text-text-2">
            <p className="text-[14px]">No messages yet — be the first to say hi.</p>
          </div>
        ) : (
          topLevel.map((m, i) => {
            const prev = topLevel[i - 1];
            const showDateSeparator =
              !prev || !isSameDay(parseISO(prev.created_at), parseISO(m.created_at));
            return (
              <div key={m.id}>
                {showDateSeparator && (
                  <DateSeparator date={parseISO(m.created_at)} />
                )}
                <MessageBubble
                  message={m}
                  sender={profiles.get(m.sender_id)}
                  isOwn={m.sender_id === selfId}
                  selfId={selfId}
                  reactions={summarise(reactionsByMessage.get(m.id) ?? [])}
                  threadReplyCount={replyCountByParent.get(m.id) ?? 0}
                  threadLastAt={replyLastAtByParent.get(m.id) ?? null}
                  onLocalEdit={onLocalEdit}
                  onOpenThread={onOpenThread}
                />
              </div>
            );
          })
        )}
      </div>

      <MessageComposer
        channelId={channel.channel.id}
        senderId={selfId}
        profiles={Array.from(profiles.values())}
        selfId={selfId}
        onLocalSend={onLocalSend}
      />
    </section>
  );
}

function DateSeparator({ date }: { date: Date }) {
  return (
    <div className="my-3 flex items-center gap-3 px-6">
      <div className="h-px flex-1 bg-border-soft" />
      <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted">
        {format(date, 'EEEE · d MMMM yyyy')}
      </p>
      <div className="h-px flex-1 bg-border-soft" />
    </div>
  );
}
