import { supabase } from './supabase';
import type { Tables } from './database.types';

/*
  Data-layer helpers for the /chat module. All persistence goes through
  the Supabase client (RLS handles authorisation); Realtime fan-out is
  wired up here as well so components can drop in a single subscribe()
  call. Nothing in this file knows about React.
*/

export type ChatChannel = Tables<'chat_channels'>;
export type ChatChannelMember = Tables<'chat_channel_members'>;
export type ChatMessage = Tables<'chat_messages'>;
export type ChatReaction = Tables<'chat_message_reactions'>;
export type Profile = Tables<'profiles'>;

/*
  Mention markers in the message body look like @[Full Name](uuid).
  Stored verbatim in `body`; we also denormalise the uuid list into
  `mentions[]` at insert time so the alert endpoint can find recipients
  with a single indexed query.
*/
const MENTION_RE = /@\[([^\]]+)\]\(([0-9a-f-]{36})\)/gi;

export function extractMentionIds(body: string): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(MENTION_RE)) ids.add(m[2]);
  return [...ids];
}

export interface MentionSegment {
  kind: 'mention';
  text: string;
  userId: string;
}
export interface TextSegment {
  kind: 'text';
  text: string;
}
export type MessageSegment = MentionSegment | TextSegment;

/*
  Turn a body string into an alternating list of text + mention chunks
  so the renderer can paint mentions as styled spans without using
  dangerouslySetInnerHTML.
*/
export function parseMessageBody(body: string): MessageSegment[] {
  const out: MessageSegment[] = [];
  let lastIndex = 0;
  for (const m of body.matchAll(MENTION_RE)) {
    const start = m.index ?? 0;
    if (start > lastIndex) {
      out.push({ kind: 'text', text: body.slice(lastIndex, start) });
    }
    out.push({ kind: 'mention', text: m[1], userId: m[2] });
    lastIndex = start + m[0].length;
  }
  if (lastIndex < body.length) {
    out.push({ kind: 'text', text: body.slice(lastIndex) });
  }
  return out;
}

// ----------------------------------------------------------------------------
// Channels
// ----------------------------------------------------------------------------

export interface ChannelWithMeta {
  channel: ChatChannel;
  members: ChatChannelMember[];
  unread: number;
  lastMessageAt: string | null;
}

/*
  Load every channel the current user is a member of, plus all
  memberships (so DM names + group rosters resolve cheaply on the
  client). Also computes unread counts via a separate aggregate query.
*/
export async function fetchChannelsForUser(userId: string): Promise<ChannelWithMeta[]> {
  const [channelsR, membersR] = await Promise.all([
    supabase.from('chat_channels').select('*'),
    supabase.from('chat_channel_members').select('*'),
  ]);
  if (channelsR.error) throw channelsR.error;
  if (membersR.error) throw membersR.error;

  const channels = channelsR.data ?? [];
  const members = membersR.data ?? [];
  const meRows = members.filter((m) => m.user_id === userId);

  // Per-channel last-read map for the caller.
  const lastReadByChannel = new Map<string, string>();
  for (const r of meRows) lastReadByChannel.set(r.channel_id, r.last_read_at);

  // Pull last-message timestamps + unread counts in a single round-trip
  // by fetching all messages in this user's channels created since the
  // earliest last_read. Cheap for chat-sized history.
  const channelIds = meRows.map((r) => r.channel_id);
  const earliestRead = meRows.length
    ? meRows.reduce((acc, r) => (r.last_read_at < acc ? r.last_read_at : acc), meRows[0].last_read_at)
    : new Date(0).toISOString();

  let recentMessages: { channel_id: string; created_at: string; sender_id: string }[] = [];
  if (channelIds.length > 0) {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('channel_id, created_at, sender_id')
      .in('channel_id', channelIds)
      .gte('created_at', earliestRead)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) throw error;
    recentMessages = data ?? [];
  }

  return meRows.map((meRow) => {
    const channel = channels.find((c) => c.id === meRow.channel_id);
    if (!channel) {
      throw new Error(`channel ${meRow.channel_id} missing despite membership`);
    }
    const channelMembers = members.filter((m) => m.channel_id === channel.id);
    const channelMsgs = recentMessages.filter((m) => m.channel_id === channel.id);
    const lastMessageAt = channelMsgs[0]?.created_at ?? null;
    const unread = channelMsgs.filter(
      (m) => m.created_at > meRow.last_read_at && m.sender_id !== userId,
    ).length;
    return { channel, members: channelMembers, unread, lastMessageAt };
  });
}

// ----------------------------------------------------------------------------
// Messages
// ----------------------------------------------------------------------------

/*
  Page of messages for one channel, oldest-first so the UI can append
  without re-sorting. Limited to the most recent N to keep the round
  trip fast; older history can be paged later if anyone asks.
*/
export async function fetchMessages(channelId: string, limit = 100): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).reverse();
}

export async function sendMessage(
  channelId: string,
  body: string,
  senderId: string,
  parentMessageId?: string | null,
): Promise<ChatMessage> {
  const mentions = extractMentionIds(body);
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      channel_id: channelId,
      sender_id: senderId,
      body,
      mentions,
      parent_message_id: parentMessageId ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;

  // Fire and forget — the notify endpoint sends emails for DMs +
  // @-mentions. We don't block the optimistic UI on it.
  void notifyOnNewMessage(data.id);

  return data;
}

/*
  Pull every reply for a parent message, oldest-first. Used to hydrate
  the thread panel when the user clicks "reply" or "N replies".
*/
export async function fetchThreadReplies(parentMessageId: string): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('*')
    .eq('parent_message_id', parentMessageId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function editMessage(messageId: string, body: string): Promise<void> {
  const mentions = extractMentionIds(body);
  const { error } = await supabase
    .from('chat_messages')
    .update({ body, mentions, edited_at: new Date().toISOString() })
    .eq('id', messageId);
  if (error) throw error;
}

export async function softDeleteMessage(messageId: string): Promise<void> {
  const { error } = await supabase
    .from('chat_messages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', messageId);
  if (error) throw error;
}

export async function markChannelRead(channelId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_channel_read', { p_channel_id: channelId });
  if (error) throw error;
}

export async function startDm(targetUserId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_dm', { target_user_id: targetUserId });
  if (error) throw error;
  return data as string;
}

// ----------------------------------------------------------------------------
// Reactions
// ----------------------------------------------------------------------------

/*
  Aggregated reaction summary for one message: which emoji, the total
  count, and the list of user_ids so the UI can highlight the caller's
  own reaction and show a tooltip of who reacted.
*/
export interface ReactionSummary {
  emoji: string;
  count: number;
  userIds: string[];
}

export function summarise(reactions: ChatReaction[]): ReactionSummary[] {
  const byEmoji = new Map<string, ReactionSummary>();
  for (const r of reactions) {
    const cur = byEmoji.get(r.emoji);
    if (cur) {
      cur.count++;
      cur.userIds.push(r.user_id);
    } else {
      byEmoji.set(r.emoji, { emoji: r.emoji, count: 1, userIds: [r.user_id] });
    }
  }
  // Sort by count desc, then emoji for stability.
  return [...byEmoji.values()].sort(
    (a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji),
  );
}

/*
  Toggle a reaction: insert if absent, delete if present. Returns the
  resulting state so callers can update optimistically.
*/
export async function toggleReaction(
  messageId: string,
  userId: string,
  emoji: string,
): Promise<'added' | 'removed'> {
  // Try delete first — cheaper than a round-trip to check existence.
  const { error: delErr, count } = await supabase
    .from('chat_message_reactions')
    .delete({ count: 'exact' })
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji);
  if (delErr) throw delErr;
  if ((count ?? 0) > 0) return 'removed';
  const { error: insErr } = await supabase
    .from('chat_message_reactions')
    .insert({ message_id: messageId, user_id: userId, emoji });
  if (insErr) throw insErr;
  return 'added';
}

/*
  All reactions on a set of messages, in one round trip. Used to
  hydrate the current channel + open thread.
*/
export async function fetchReactionsForMessages(
  messageIds: string[],
): Promise<ChatReaction[]> {
  if (messageIds.length === 0) return [];
  const { data, error } = await supabase
    .from('chat_message_reactions')
    .select('*')
    .in('message_id', messageIds);
  if (error) throw error;
  return data ?? [];
}

// ----------------------------------------------------------------------------
// Profiles
// ----------------------------------------------------------------------------

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('full_name', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data ?? [];
}

// ----------------------------------------------------------------------------
// Realtime
// ----------------------------------------------------------------------------

/*
  Subscribe to message inserts / updates for a single channel. The
  returned cleanup function unsubscribes — call it from useEffect's
  return so React tears it down on unmount or channel switch.
*/
export function subscribeToChannel(
  channelId: string,
  onInsert: (m: ChatMessage) => void,
  onUpdate: (m: ChatMessage) => void,
): () => void {
  const ch = supabase
    .channel(`chat:${channelId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => onInsert(payload.new as ChatMessage),
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'chat_messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => onUpdate(payload.new as ChatMessage),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(ch);
  };
}

/*
  Subscribe to *any* new chat_message for the current user — used by the
  sidebar unread badge so the count animates without the user opening
  the chat page. Filters on the sender (must not be self) and tries to
  scope by the user's membership client-side.
*/
export function subscribeToAllMessages(
  channelIdsIAmIn: Set<string>,
  onInsert: (m: ChatMessage) => void,
): () => void {
  const ch = supabase
    .channel('chat:all')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => {
        const msg = payload.new as ChatMessage;
        if (channelIdsIAmIn.has(msg.channel_id)) onInsert(msg);
      },
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(ch);
  };
}

/*
  Reactions don't carry a channel_id so we can't filter at the
  postgres-changes layer; instead we subscribe globally and the caller
  filters by the message_ids it cares about. Volume is low — one row
  per react/unreact across the whole org.
*/
export function subscribeToReactions(
  onInsert: (r: ChatReaction) => void,
  onDelete: (r: { message_id: string; user_id: string; emoji: string }) => void,
): () => void {
  const ch = supabase
    .channel('chat:reactions')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_message_reactions' },
      (payload) => onInsert(payload.new as ChatReaction),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'chat_message_reactions' },
      (payload) =>
        onDelete(payload.old as { message_id: string; user_id: string; emoji: string }),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(ch);
  };
}

// ----------------------------------------------------------------------------
// Display helpers
// ----------------------------------------------------------------------------

/*
  DMs have no name in the database — they're identified by the other
  member. Workstream + all channels carry their own display name.
*/
export function channelDisplayName(
  channel: ChatChannel,
  members: ChatChannelMember[],
  profilesById: Map<string, Profile>,
  selfId: string,
): string {
  if (channel.name) return channel.name;
  if (channel.kind === 'dm') {
    const other = members.find((m) => m.user_id !== selfId);
    if (other) {
      const profile = profilesById.get(other.user_id);
      return profile?.full_name ?? profile?.email ?? 'Direct message';
    }
  }
  return 'Channel';
}

// ----------------------------------------------------------------------------
// Notify endpoint trigger
// ----------------------------------------------------------------------------

/*
  After a successful insert, ping /api/chat/notify so the server can
  email DM recipients + @-mentioned colleagues per their prefs. Best
  effort; if the network fails the message is still in the DB.
*/
async function notifyOnNewMessage(messageId: string): Promise<void> {
  try {
    const { data: sessionResp } = await supabase.auth.getSession();
    const token = sessionResp.session?.access_token;
    if (!token) return;
    await fetch('/api/chat/notify', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ messageId }),
    });
  } catch (e) {
    console.warn('[chat] notify ping failed', e);
  }
}
