import { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  editMessage,
  parseMessageBody,
  softDeleteMessage,
  type ChatMessage,
  type Profile,
} from '../../lib/chat';

/*
  One row in the message stream. Renders the body with mentions painted
  as soft pills, the sender + timestamp on hover, and edit/delete
  affordances for your own messages (15-min edit window).
*/

const EDIT_WINDOW_MS = 15 * 60 * 1000;

export function MessageBubble({
  message,
  sender,
  isOwn,
  selfId,
  onLocalEdit,
}: {
  message: ChatMessage;
  sender: Profile | undefined;
  isOwn: boolean;
  selfId: string;
  onLocalEdit: (m: ChatMessage) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [saving, setSaving] = useState(false);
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

  return (
    <div className="group flex gap-3 px-6 py-2 hover:bg-surface-2">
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
          {(canEdit || canDelete) && !editing && (
            <span className="ml-auto hidden gap-1 group-hover:flex">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-text-2 transition-colors hover:bg-surface-3 hover:text-text"
                >
                  Edit
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-text-2 transition-colors hover:bg-surface-3 hover:text-text"
                >
                  Delete
                </button>
              )}
            </span>
          )}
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
      </div>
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
