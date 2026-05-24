import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import {
  channelDisplayName,
  fetchAllProfiles,
  fetchChannelsForUser,
  fetchMessages,
  markChannelRead,
  subscribeToChannel,
  type ChannelWithMeta,
  type ChatMessage,
  type Profile,
} from '../../lib/chat';
import { ChannelList } from './ChannelList';
import { ChannelView } from './ChannelView';
import { NewDmPicker } from './NewDmPicker';

/*
  Top-level /chat surface. Two-pane layout: channel list on the left,
  active channel + composer on the right. Realtime subscribes to the
  currently-open channel so new messages render live; out-of-view
  channels bump their unread counter via the sidebar's separate
  subscription (see NavSidebar).

  State that lives here (rather than in subcomponents):
   - channels metadata + unread counts
   - profile directory (for DM names + @mention autocomplete)
   - the messages list for the active channel only
   - which channel is active

  Other components stay presentational so the data flow is easy to
  follow when this grows.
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
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Keep a stable ref to messages for the realtime callback so we don't
  // need to re-subscribe whenever the list mutates.
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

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
        // Default to All hands if present, otherwise the first channel.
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

  // ---- Load messages for the active channel ------------------------------
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setMessagesLoading(true);
    (async () => {
      try {
        const msgs = await fetchMessages(activeId);
        if (cancelled) return;
        setMessages(msgs);
        // Mark read once messages arrive — and reset unread in the
        // sidebar list immediately so the badge doesn't lag.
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

  // ---- Realtime: subscribe to the active channel -------------------------
  useEffect(() => {
    if (!activeId) return;
    const unsubscribe = subscribeToChannel(
      activeId,
      (m) => {
        // Avoid duplicates if optimistic insert already added it.
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        // If the new message isn't from me, bump last_read so the badge
        // stays at zero while the window is in focus.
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

  const profilesById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  );

  const activeChannel = channels.find((c) => c.channel.id === activeId) ?? null;
  const activeTitle = activeChannel
    ? channelDisplayName(activeChannel.channel, activeChannel.members, profilesById, userId)
    : '';

  // Called after a successful send from the composer so we can update
  // local state without waiting for the realtime echo.
  const onLocalSend = useCallback((message: ChatMessage) => {
    setMessages((prev) =>
      prev.some((x) => x.id === message.id) ? prev : [...prev, message],
    );
  }, []);

  const onLocalEdit = useCallback((message: ChatMessage) => {
    setMessages((prev) => prev.map((x) => (x.id === message.id ? message : x)));
  }, []);

  const onChannelStarted = useCallback((channelId: string) => {
    setPickerOpen(false);
    // Refetch channels so the new DM appears in the list with metadata.
    (async () => {
      try {
        const chans = await fetchChannelsForUser(userId);
        setChannels(chans);
        setActiveId(channelId);
      } catch (e) {
        console.error('[chat] refresh after start_dm failed', e);
      }
    })();
  }, [userId]);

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

  return (
    <div className="grid h-[calc(100vh-64px)] grid-cols-1 md:grid-cols-[260px_1fr]">
      <ChannelList
        channels={channels}
        profiles={profilesById}
        activeId={activeId}
        selfId={userId}
        onSelect={setActiveId}
        onStartNewDm={() => setPickerOpen(true)}
      />
      {activeChannel ? (
        <ChannelView
          channel={activeChannel}
          title={activeTitle}
          messages={messages}
          messagesLoading={messagesLoading}
          profiles={profilesById}
          selfId={userId}
          onLocalSend={onLocalSend}
          onLocalEdit={onLocalEdit}
        />
      ) : (
        <div className="flex flex-col items-center justify-center px-6 text-center text-text-2">
          <p className="text-[14px]">Select a channel on the left to start chatting.</p>
        </div>
      )}

      {pickerOpen && (
        <NewDmPicker
          profiles={profiles.filter((p) => p.id !== userId)}
          existingDmPartnerIds={
            new Set(
              channels
                .filter((c) => c.channel.kind === 'dm')
                .flatMap((c) => c.members.filter((m) => m.user_id !== userId).map((m) => m.user_id)),
            )
          }
          onClose={() => setPickerOpen(false)}
          onStarted={onChannelStarted}
        />
      )}
    </div>
  );
}
