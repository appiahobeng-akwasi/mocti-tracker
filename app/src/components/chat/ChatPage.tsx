import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import {
  channelDisplayName,
  fetchAllProfiles,
  fetchChannelsForUser,
  fetchMessages,
  fetchReactionsForMessages,
  markChannelRead,
  subscribeToChannel,
  subscribeToReactions,
  type ChannelWithMeta,
  type ChatMessage,
  type ChatReaction,
  type Profile,
} from '../../lib/chat';
import { ChannelList } from './ChannelList';
import { ChannelView } from './ChannelView';
import { NewDmPicker } from './NewDmPicker';
import { ThreadPanel } from './ThreadPanel';

/*
  Top-level /chat surface. Three-pane layout when a thread is open:
  channel list on the left, active channel + composer in the middle,
  thread panel on the right. Otherwise the middle pane fills the
  remainder.

  State here:
   - channels metadata + unread counts
   - profile directory (DM names + @mention autocomplete)
   - messages for the active channel (top-level + replies, the views
     filter)
   - reactions keyed by message_id
   - active channel + active thread parent

  Realtime: one subscription per active channel for messages, plus a
  global reactions subscription scoped client-side to the loaded
  message_ids. Thread realtime piggy-backs on the channel subscription
  since replies live in the same chat_messages table.
*/
export function ChatPage() {
  return (
    <PageShell active="chat">
      <ChatInner />
    </PageShell>
  );
}

function ChatInner() {
  const { session } = useAuth();
  const userId = session.user.id;

  const [channels, setChannels] = useState<ChannelWithMeta[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [threadParentId, setThreadParentId] = useState<string | null>(null);

  // Stable ref to the loaded message_ids so the reactions subscription
  // can filter client-side without re-subscribing on every state change.
  const messageIdsRef = useRef(new Set<string>());
  useEffect(() => {
    messageIdsRef.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  // ---- Initial load: channels + profiles ---------------------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [chans, profs] = await Promise.all([
          fetchChannelsForUser(userId),
          fetchAllProfiles(),
        ]);
        if (cancelled) return;
        setChannels(chans);
        setProfiles(profs);
        const allHands = chans.find((c) => c.channel.kind === 'all');
        setActiveId(allHands?.channel.id ?? chans[0]?.channel.id ?? null);
      } catch (e) {
        console.error('[chat] initial load failed', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // ---- Load messages + reactions for the active channel ------------------
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setReactions([]);
      return;
    }
    let cancelled = false;
    setMessagesLoading(true);
    setThreadParentId(null);
    (async () => {
      try {
        const msgs = await fetchMessages(activeId);
        if (cancelled) return;
        setMessages(msgs);
        const rxn = await fetchReactionsForMessages(msgs.map((m) => m.id));
        if (cancelled) return;
        setReactions(rxn);

        await markChannelRead(activeId);
        setChannels((prev) =>
          prev.map((c) => (c.channel.id === activeId ? { ...c, unread: 0 } : c)),
        );
      } catch (e) {
        console.error('[chat] message load failed', e);
      } finally {
        if (!cancelled) setMessagesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  // ---- Realtime: messages for the active channel -------------------------
  useEffect(() => {
    if (!activeId) return;
    const unsubscribe = subscribeToChannel(
      activeId,
      (m) => {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (m.sender_id !== userId) {
          void markChannelRead(activeId);
        }
      },
      (m) => {
        setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x)));
      },
    );
    return unsubscribe;
  }, [activeId, userId]);

  // ---- Realtime: reactions across all loaded messages --------------------
  useEffect(() => {
    const unsubscribe = subscribeToReactions(
      (r) => {
        if (!messageIdsRef.current.has(r.message_id)) return;
        setReactions((prev) =>
          prev.some(
            (x) =>
              x.message_id === r.message_id && x.user_id === r.user_id && x.emoji === r.emoji,
          )
            ? prev
            : [...prev, r],
        );
      },
      (r) => {
        setReactions((prev) =>
          prev.filter(
            (x) =>
              !(x.message_id === r.message_id && x.user_id === r.user_id && x.emoji === r.emoji),
          ),
        );
      },
    );
    return unsubscribe;
  }, []);

  // ---- Derived state -----------------------------------------------------
  const profilesById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  );

  const reactionsByMessage = useMemo(() => {
    const map = new Map<string, ChatReaction[]>();
    for (const r of reactions) {
      const cur = map.get(r.message_id);
      if (cur) cur.push(r);
      else map.set(r.message_id, [r]);
    }
    return map;
  }, [reactions]);

  const activeChannel = channels.find((c) => c.channel.id === activeId) ?? null;
  const activeTitle = activeChannel
    ? channelDisplayName(activeChannel.channel, activeChannel.members, profilesById, userId)
    : '';
  const threadParent =
    threadParentId !== null ? messages.find((m) => m.id === threadParentId) ?? null : null;

  // ---- Callbacks ---------------------------------------------------------
  const onLocalSend = useCallback((message: ChatMessage) => {
    setMessages((prev) =>
      prev.some((x) => x.id === message.id) ? prev : [...prev, message],
    );
  }, []);

  const onLocalEdit = useCallback((message: ChatMessage) => {
    setMessages((prev) => prev.map((x) => (x.id === message.id ? message : x)));
  }, []);

  const onChannelStarted = useCallback(
    (channelId: string) => {
      setPickerOpen(false);
      (async () => {
        try {
          const chans = await fetchChannelsForUser(userId);
          setChannels(chans);
          setActiveId(channelId);
        } catch (e) {
          console.error('[chat] refresh after start_dm failed', e);
        }
      })();
    },
    [userId],
  );

  if (loading) {
    return (
      <div className="grid h-[calc(100vh-64px)] grid-cols-[260px_1fr] gap-0">
        <div className="border-r border-border bg-surface-2 p-4">
          <div className="h-6 w-32 animate-pulse rounded bg-surface-3" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded bg-surface-3" />
            ))}
          </div>
        </div>
        <div className="p-6">
          <div className="h-6 w-64 animate-pulse rounded bg-surface-2" />
        </div>
      </div>
    );
  }

  const gridClass = threadParent
    ? 'md:grid-cols-[260px_1fr_min(420px,40%)]'
    : 'md:grid-cols-[260px_1fr]';

  return (
    <div className={`grid h-[calc(100vh-64px)] grid-cols-1 ${gridClass}`}>
      <ChannelList
        channels={channels}
        profiles={profilesById}
        activeId={activeId}
        selfId={userId}
        onSelect={(id) => {
          setActiveId(id);
          setThreadParentId(null);
        }}
        onStartNewDm={() => setPickerOpen(true)}
      />
      {activeChannel ? (
        <ChannelView
          channel={activeChannel}
          title={activeTitle}
          messages={messages}
          messagesLoading={messagesLoading}
          reactionsByMessage={reactionsByMessage}
          profiles={profilesById}
          selfId={userId}
          onLocalSend={onLocalSend}
          onLocalEdit={onLocalEdit}
          onOpenThread={(messageId) => setThreadParentId(messageId)}
        />
      ) : (
        <div className="flex flex-col items-center justify-center px-6 text-center text-text-2">
          <p className="text-[14px]">Select a channel on the left to start chatting.</p>
        </div>
      )}

      {threadParent && activeChannel && (
        <ThreadPanel
          parent={threadParent}
          channelMessages={messages}
          reactionsByMessage={reactionsByMessage}
          profiles={profilesById}
          selfId={userId}
          channelId={activeChannel.channel.id}
          onClose={() => setThreadParentId(null)}
          onLocalEdit={onLocalEdit}
          onLocalSend={onLocalSend}
        />
      )}

      {pickerOpen && (
        <NewDmPicker
          profiles={profiles.filter((p) => p.id !== userId)}
          existingDmPartnerIds={
            new Set(
              channels
                .filter((c) => c.channel.kind === 'dm')
                .flatMap((c) =>
                  c.members.filter((m) => m.user_id !== userId).map((m) => m.user_id),
                ),
            )
          }
          onClose={() => setPickerOpen(false)}
          onStarted={onChannelStarted}
        />
      )}
    </div>
  );
}
