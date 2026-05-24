import { useEffect, useRef, useState } from 'react';
import { sendMessage, type ChatMessage, type Profile } from '../../lib/chat';

/*
  Single-channel composer. Plain text + @-mention autocomplete:

   - Typing '@' opens a small popover anchored to the textarea
   - Filtered by the prefix after '@'
   - Picking a profile inserts `@[Full Name](uuid)` at the caret
   - On send, the body is stored verbatim and mentions[] is denormalised
     from it (see lib/chat.ts) so the server alert query is cheap

  Send with Enter (Shift+Enter for newline) — matches Slack / Linear.
*/

interface Props {
  channelId: string;
  senderId: string;
  profiles: Profile[];
  selfId: string;
  onLocalSend: (m: ChatMessage) => void;
}

export function MessageComposer({ channelId, senderId, profiles, selfId, onLocalSend }: Props) {
  const [value, setValue] = useState('');
  const [sending, setSending] = useState(false);

  // Mention popover state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionAnchor, setMentionAnchor] = useState<number>(0);
  const [pickerIndex, setPickerIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Reset composer when the active channel changes.
  useEffect(() => {
    setValue('');
    setMentionQuery(null);
  }, [channelId]);

  function updateMentionState(text: string, caret: number) {
    const before = text.slice(0, caret);
    const at = before.lastIndexOf('@');
    if (at < 0) {
      setMentionQuery(null);
      return;
    }
    // Allow @-mention only if it's at start-of-input or preceded by whitespace.
    const charBefore = at === 0 ? ' ' : before[at - 1];
    if (!/\s/.test(charBefore)) {
      setMentionQuery(null);
      return;
    }
    // The query is everything between '@' and the caret, no spaces.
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
    // Restore caret position to just after the inserted token.
    setTimeout(() => {
      const ta = textareaRef.current;
      if (ta) {
        const pos = (before + token).length;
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
      const message = await sendMessage(channelId, trimmed, senderId);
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

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          updateMentionState(e.target.value, e.target.selectionStart ?? 0);
        }}
        onKeyDown={(e) => {
          // Mention popover navigation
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
        placeholder="Write a message… use @ to mention"
        rows={Math.min(6, Math.max(1, value.split('\n').length))}
        className="w-full resize-none rounded-md border border-border bg-surface px-3 py-2.5 text-[14px] text-text placeholder:text-dim focus:border-text focus:outline-none focus:ring-2 focus:ring-text/15"
      />
      <div className="mt-1.5 flex items-center justify-between gap-3 font-mono text-[10.5px] text-muted">
        <span>↵ to send · ⇧↵ for newline</span>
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
  );
}
