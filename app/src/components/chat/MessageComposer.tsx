import { useEffect, useRef, useState } from 'react';
import { sendMessage, type ChatMessage, type Profile } from '../../lib/chat';
import { EmojiPicker } from './EmojiPicker';

/*
  Composer for a single channel (or thread, when parentMessageId is
  set). Two popovers stacked on top of the textarea:

   - @-mention autocomplete (opens when you type '@' after whitespace)
   - emoji picker (button right of Send opens it; selecting inserts the
     unicode codepoint at the current caret)

  Send with Enter (Shift+Enter for newline) — matches Slack / Linear.
*/

interface Props {
  channelId: string;
  senderId: string;
  profiles: Profile[];
  selfId: string;
  onLocalSend: (m: ChatMessage) => void;
  /* When set, the send writes a thread reply with this parent. */
  parentMessageId?: string | null;
  placeholder?: string;
}

export function MessageComposer({
  channelId,
  senderId,
  profiles,
  selfId,
  onLocalSend,
  parentMessageId,
  placeholder = 'Write a message… use @ to mention',
}: Props) {
  const [value, setValue] = useState('');
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  // Mention popover state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionAnchor, setMentionAnchor] = useState<number>(0);
  const [pickerIndex, setPickerIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Reset composer when the active channel / thread changes.
  useEffect(() => {
    setValue('');
    setMentionQuery(null);
    setEmojiOpen(false);
  }, [channelId, parentMessageId]);

  function updateMentionState(text: string, caret: number) {
    const before = text.slice(0, caret);
    const at = before.lastIndexOf('@');
    if (at < 0) {
      setMentionQuery(null);
      return;
    }
    const charBefore = at === 0 ? ' ' : before[at - 1];
    if (!/\s/.test(charBefore)) {
      setMentionQuery(null);
      return;
    }
    const query = before.slice(at + 1);
    if (/\s/.test(query)) {
      setMentionQuery(null);
      return;
    }
    setMentionAnchor(at);
    setMentionQuery(query);
    setPickerIndex(0);
  }

  const matches =
    mentionQuery === null
      ? []
      : profiles
          .filter((p) => p.id !== selfId)
          .filter((p) => {
            const haystack = (p.full_name ?? p.email).toLowerCase();
            return haystack.includes(mentionQuery.toLowerCase());
          })
          .slice(0, 6);

  function insertMention(profile: Profile) {
    if (mentionQuery === null) return;
    const before = value.slice(0, mentionAnchor);
    const after = value.slice(mentionAnchor + 1 + mentionQuery.length);
    const name = profile.full_name ?? profile.email;
    const token = `@[${name}](${profile.id}) `;
    const next = before + token + after;
    setValue(next);
    setMentionQuery(null);
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        const pos = (before + token).length;
        ta.setSelectionRange(pos, pos);
        ta.focus();
      }
    }, 0);
  }

  function insertEmoji(emoji: string) {
    const ta = textareaRef.current;
    const caret = ta?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const after = value.slice(caret);
    const next = before + emoji + after;
    setValue(next);
    setEmojiOpen(false);
    setTimeout(() => {
      if (ta) {
        const pos = before.length + emoji.length;
        ta.setSelectionRange(pos, pos);
        ta.focus();
      }
    }, 0);
  }

  async function handleSend() {
    const trimmed = value.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      const message = await sendMessage(channelId, trimmed, senderId, parentMessageId ?? null);
      onLocalSend(message);
      setValue('');
    } catch (e) {
      console.error('[chat] send failed', e);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="relative border-t border-border bg-surface px-6 py-4">
      {/* @-mention popover */}
      {mentionQuery !== null && matches.length > 0 && (
        <ul className="absolute bottom-full left-6 mb-2 w-72 max-h-64 overflow-y-auto rounded-md border border-border bg-surface shadow-lg">
          {matches.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertMention(p);
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left transition-colors ${
                  i === pickerIndex ? 'bg-surface-2' : 'hover:bg-surface-2'
                }`}
              >
                <span className="font-mono text-[11px] text-muted">@</span>
                <span className="flex-1 truncate text-[13px] text-text">
                  {p.full_name ?? p.email}
                </span>
                {p.full_name && (
                  <span className="truncate font-mono text-[10.5px] text-muted">{p.email}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Emoji popover */}
      {emojiOpen && (
        <EmojiPicker
          onPick={insertEmoji}
          onClose={() => setEmojiOpen(false)}
          anchorClassName="absolute bottom-full right-6 mb-2"
        />
      )}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          updateMentionState(e.target.value, e.target.selectionStart ?? 0);
        }}
        onKeyDown={(e) => {
          if (mentionQuery !== null && matches.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setPickerIndex((i) => Math.min(matches.length - 1, i + 1));
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setPickerIndex((i) => Math.max(0, i - 1));
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setMentionQuery(null);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              insertMention(matches[pickerIndex]);
              return;
            }
          }

          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void handleSend();
          }
        }}
        placeholder={placeholder}
        rows={Math.min(6, Math.max(1, value.split('\n').length))}
        className="w-full resize-none rounded-md border border-border bg-surface px-3 py-2.5 text-[14px] text-text placeholder:text-dim focus:border-text focus:outline-none focus:ring-2 focus:ring-text/15"
      />
      <div className="mt-1.5 flex items-center justify-between gap-3 font-mono text-[10.5px] text-muted">
        <span>↵ to send · ⇧↵ for newline</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEmojiOpen((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
            aria-label="Insert emoji"
            title="Insert emoji"
          >
            <SmileyIcon />
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={sending || !value.trim()}
            className="rounded-md bg-text px-3 py-1 font-medium text-surface transition-colors hover:bg-text/85 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
}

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
