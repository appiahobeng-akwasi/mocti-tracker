import { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  editMessage,
  parseMessageBody,
  softDeleteMessage,
  toggleReaction,
  type ChatMessage,
  type Profile,
  type ReactionSummary,
} from '../../lib/chat';
import { EmojiPicker } from './EmojiPicker';

/*
  One row in the message stream. Renders the body with mentions painted
  as soft pills, the sender + timestamp on hover, and edit/delete
  affordances for your own messages (15-min edit window). Below the
  body it shows a reactions row (emoji + count) and, on parent
  messages, a "N replies" link that opens the thread side panel.
*/

const EDIT_WINDOW_MS = 15 * 60 * 1000;

export function MessageBubble({
  message,
  sender,
  isOwn,
  selfId,
  reactions,
  threadReplyCount,
  threadLastAt,
  onLocalEdit,
  onOpenThread,
  inThread = false,
}: {
  message: ChatMessage;
  sender: Profile | undefined;
  isOwn: boolean;
  selfId: string;
  reactions: ReactionSummary[];
  /* Only set for top-level messages; thread replies don't carry counts. */
  threadReplyCount?: number;
  threadLastAt?: string | null;
  onLocalEdit: (m: ChatMessage) => void;
  /* Open this message's thread panel; undefined when already inside one. */
  onOpenThread?: (messageId: string) => void;
  /* Hides "reply in thread" and the replies-count link. */
  inThread?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(message.body);
      const t = setTimeout(() => textareaRef.current?.focus(), 30);
      return () => clearTimeout(t);
    }
  }, [editing, message.body]);

  const createdAt = parseISO(message.created_at);
  const canEdit =
    isOwn && !message.deleted_at && Date.now() - createdAt.getTime() < EDIT_WINDOW_MS;
  const canDelete = isOwn && !message.deleted_at;

  const senderName = sender?.full_name ?? sender?.email ?? 'unknown';
  const initials = senderName
    .split(/\s+/)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2);

  async function handleSaveEdit() {
    const next = draft.trim();
    if (!next || next === message.body) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await editMessage(message.id, next);
      onLocalEdit({
        ...message,
        body: next,
        edited_at: new Date().toISOString(),
      });
      setEditing(false);
    } catch (e) {
      console.error('[chat] edit failed', e);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this message?')) return;
    try {
      await softDeleteMessage(message.id);
      onLocalEdit({
        ...message,
        deleted_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error('[chat] delete failed', e);
    }
  }

  async function handlePickReaction(emoji: string) {
    setPickerOpen(false);
    try {
      await toggleReaction(message.id, selfId, emoji);
      // Realtime will fan the new/removed row back in; nothing else to do.
    } catch (e) {
      console.error('[chat] react failed', e);
    }
  }

  async function handleToggleExisting(emoji: string) {
    try {
      await toggleReaction(message.id, selfId, emoji);
    } catch (e) {
      console.error('[chat] react toggle failed', e);
    }
  }

  return (
    <div className="group relative flex gap-3 px-6 py-2 hover:bg-surface-2">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[10.5px] font-semibold uppercase text-text-2">
        {initials || '?'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className="text-[13.5px] font-semibold text-text">{senderName}</p>
          <p className="font-mono text-[10.5px] text-muted">
            {format(createdAt, 'd MMM · HH:mm')}
            {message.edited_at && !message.deleted_at && (
              <span className="ml-1 text-muted/80">(edited)</span>
            )}
          </p>
        </div>

        {editing ? (
          <div className="mt-1">
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditing(false);
                }
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void handleSaveEdit();
                }
              }}
              className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] text-text focus:border-text focus:outline-none focus:ring-2 focus:ring-text/15"
              rows={Math.min(8, Math.max(2, draft.split('\n').length))}
            />
            <div className="mt-1.5 flex items-center gap-2 font-mono text-[10.5px] text-muted">
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={saving}
                className="rounded-md bg-text px-2.5 py-1 font-medium text-surface transition-colors hover:bg-text/85 disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-md border border-border bg-surface px-2.5 py-1 text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
              >
                Cancel
              </button>
              <span className="ml-auto">⌘↵ to save · Esc to cancel</span>
            </div>
          </div>
        ) : message.deleted_at ? (
          <p className="mt-0.5 italic text-muted">[deleted]</p>
        ) : (
          <RenderedBody body={message.body} selfId={selfId} />
        )}

        {/* Reactions row */}
        {reactions.length > 0 && !message.deleted_at && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {reactions.map((r) => {
              const mine = r.userIds.includes(selfId);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => handleToggleExisting(r.emoji)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] transition-colors ${
                    mine
                      ? 'border-text bg-surface-2 text-text'
                      : 'border-border-soft bg-surface text-text-2 hover:bg-surface-2'
                  }`}
                  title={`${r.count} ${r.count === 1 ? 'reaction' : 'reactions'}`}
                >
                  <span>{r.emoji}</span>
                  <span className="font-mono text-[10.5px] tabular-nums">{r.count}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border-soft bg-surface text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
              aria-label="Add reaction"
              title="Add reaction"
            >
              <PlusSmiley />
            </button>
          </div>
        )}

        {/* Thread reply link (top-level messages only) */}
        {!inThread && !message.deleted_at && threadReplyCount !== undefined && threadReplyCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenThread?.(message.id)}
            className="mt-1.5 inline-flex items-center gap-2 rounded-md border border-border-soft bg-surface px-2 py-1 font-mono text-[10.5px] text-text-2 transition-colors hover:border-text hover:text-text"
          >
            <ThreadIcon />
            {threadReplyCount} {threadReplyCount === 1 ? 'reply' : 'replies'}
            {threadLastAt && (
              <span className="text-muted">· last {format(parseISO(threadLastAt), 'd MMM · HH:mm')}</span>
            )}
          </button>
        )}
      </div>

      {/* Hover actions */}
      {!editing && !message.deleted_at && (
        <div className="absolute right-4 top-0 hidden -translate-y-1/2 items-center gap-0.5 rounded-md border border-border bg-surface px-1 py-0.5 shadow-sm group-hover:flex">
          <ActionButton onClick={() => setPickerOpen((v) => !v)} title="React" aria-label="React">
            <SmileyIcon />
          </ActionButton>
          {!inThread && onOpenThread && (
            <ActionButton onClick={() => onOpenThread(message.id)} title="Reply in thread" aria-label="Reply in thread">
              <ReplyIcon />
            </ActionButton>
          )}
          {canEdit && (
            <ActionButton onClick={() => setEditing(true)} title="Edit" aria-label="Edit">
              <PencilIcon />
            </ActionButton>
          )}
          {canDelete && (
            <ActionButton onClick={handleDelete} title="Delete" aria-label="Delete">
              <TrashIcon />
            </ActionButton>
          )}
        </div>
      )}

      {/* Reaction picker popover */}
      {pickerOpen && (
        <div className="absolute right-4 top-8 z-40">
          <EmojiPicker
            anchorClassName="static"
            onPick={handlePickReaction}
            onClose={() => setPickerOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

function RenderedBody({ body, selfId }: { body: string; selfId: string }) {
  const segments = parseMessageBody(body);
  return (
    <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-text">
      {segments.map((s, i) =>
        s.kind === 'mention' ? (
          <span
            key={i}
            className={`rounded-sm px-1 py-0.5 font-medium ${
              s.userId === selfId
                ? 'bg-text text-surface'
                : 'bg-surface-3 text-text'
            }`}
          >
            @{s.text}
          </span>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </p>
  );
}

function ActionButton({
  onClick,
  children,
  title,
  'aria-label': ariaLabel,
}: {
  onClick: () => void;
  children: React.ReactNode;
  title: string;
  'aria-label': string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      className="flex h-6 w-6 items-center justify-center rounded text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
    >
      {children}
    </button>
  );
}

// --- Icons ---------------------------------------------------------------

function SmileyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2" />
      <line x1="9" y1="9" x2="9.01" y2="9" />
      <line x1="15" y1="9" x2="15.01" y2="9" />
    </svg>
  );
}

function PlusSmiley() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

function ReplyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polyline points="9 17 4 12 9 7" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  );
}

function ThreadIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 11.5a8 8 0 0 1-11.6 7.16L4 20l1.4-4.05A8 8 0 1 1 21 11.5z" />
      <path d="M8 11h6" />
      <path d="M8 14h4" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}
