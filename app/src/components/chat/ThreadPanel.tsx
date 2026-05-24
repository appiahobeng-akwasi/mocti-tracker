import { useEffect, useRef, useState } from 'react';
import {
  fetchThreadReplies,
  summarise,
  type ChatMessage,
  type ChatReaction,
  type Profile,
} from '../../lib/chat';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';

/*
  Right-rail thread viewer. Mounts when the user clicks "Reply in
  thread" or the "N replies" link on a parent message. Shows the
  parent at the top + every reply below + a composer pinned to the
  bottom that posts with parent_message_id set.

  Reuses MessageBubble for rendering so reactions + edit work in the
  thread the same way they do in the main feed. Realtime updates flow
  from the channel-wide subscription in ChatPage, which passes new
  replies (and reaction changes) down via props.
*/
interface Props {
  parent: ChatMessage;
  /* All messages in this channel — we filter to children locally so the
     panel reflects realtime inserts from the parent ChatPage. */
  channelMessages: ChatMessage[];
  reactionsByMessage: Map<string, ChatReaction[]>;
  profiles: Map<string, Profile>;
  selfId: string;
  channelId: string;
  onClose: () => void;
  onLocalEdit: (m: ChatMessage) => void;
  onLocalSend: (m: ChatMessage) => void;
}

export function ThreadPanel({
  parent,
  channelMessages,
  reactionsByMessage,
  profiles,
  selfId,
  channelId,
  onClose,
  onLocalEdit,
  onLocalSend,
}: Props) {
  const [hydrating, setHydrating] = useState(true);
  const [hydrated, setHydrated] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Initial load — fetch any replies that may have landed before the
  // realtime subscription was wired (e.g. older threads, page refresh
  // case). We then merge with any realtime arrivals from props.
  useEffect(() => {
    let cancelled = false;
    setHydrating(true);
    (async () => {
      try {
        const replies = await fetchThreadReplies(parent.id);
        if (!cancelled) setHydrated(replies);
      } catch (e) {
        console.error('[thread] hydrate failed', e);
      } finally {
        if (!cancelled) setHydrating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [parent.id]);

  // Realtime replies arrive through the channel-wide subscription in
  // ChatPage and land in `channelMessages`. We merge those into the
  // hydrated set (de-dup by id, sort by created_at).
  const realtimeReplies = channelMessages.filter((m) => m.parent_message_id === parent.id);
  const merged = mergeById([...hydrated, ...realtimeReplies]).sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );

  // Auto-scroll to the latest reply when the panel grows.
  const prevLen = useRef(merged.length);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (merged.length > prevLen.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevLen.current = merged.length;
  }, [merged.length]);

  return (
    <aside className="flex h-full w-full max-w-md flex-col border-l border-border bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <p className="kicker text-text-2">Thread</p>
          <p className="mt-0.5 truncate text-[14px] font-semibold text-text">
            {merged.length} {merged.length === 1 ? 'reply' : 'replies'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close thread"
          className="flex h-9 w-9 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
        >
          <CloseIcon />
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto py-2">
        <div className="border-b border-border-soft pb-2">
          <MessageBubble
            message={parent}
            sender={profiles.get(parent.sender_id)}
            isOwn={parent.sender_id === selfId}
            selfId={selfId}
            reactions={summarise(reactionsByMessage.get(parent.id) ?? [])}
            onLocalEdit={onLocalEdit}
            inThread
          />
        </div>

        {hydrating ? (
          <div className="space-y-2 px-6 py-3">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-surface-2" />
            ))}
          </div>
        ) : merged.length === 0 ? (
          <p className="px-6 py-6 text-center text-[13px] text-muted">
            No replies yet. Start the thread.
          </p>
        ) : (
          merged.map((m) => (
            <MessageBubble
              key={m.id}
              message={m}
              sender={profiles.get(m.sender_id)}
              isOwn={m.sender_id === selfId}
              selfId={selfId}
              reactions={summarise(reactionsByMessage.get(m.id) ?? [])}
              onLocalEdit={onLocalEdit}
              inThread
            />
          ))
        )}
      </div>

      <MessageComposer
        channelId={channelId}
        senderId={selfId}
        profiles={Array.from(profiles.values())}
        selfId={selfId}
        parentMessageId={parent.id}
        placeholder="Reply in thread… use @ to mention"
        onLocalSend={onLocalSend}
      />
    </aside>
  );
}

function mergeById<T extends { id: string }>(arr: T[]): T[] {
  const seen = new Map<string, T>();
  for (const item of arr) seen.set(item.id, item);
  return [...seen.values()];
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
