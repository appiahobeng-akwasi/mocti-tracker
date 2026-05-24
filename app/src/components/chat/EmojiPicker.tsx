import { useEffect, useRef, useState } from 'react';

/*
  Lightweight emoji picker — no external dependency. A curated grid of
  ~90 emojis grouped into 6 sections so common reactions are one click
  away. Used in two places:

    - MessageBubble's "react" affordance
    - MessageComposer's emoji insert button

  Pass `onPick(emoji)` and we hand back the unicode codepoint string,
  which the caller either persists as a reaction or inserts at the
  textarea caret.
*/

const CATEGORIES: { label: string; emojis: string[] }[] = [
  {
    label: 'Frequent',
    emojis: ['👍', '👎', '❤️', '🎉', '🙏', '😂', '😅', '🤔', '👏', '🔥', '✨', '✅'],
  },
  {
    label: 'Smileys',
    emojis: [
      '😀', '😄', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🤩', '😘',
      '😎', '🤓', '🤨', '🤔', '😐', '😑', '😶', '😏', '😴', '😪', '😮',
    ],
  },
  {
    label: 'Gestures',
    emojis: ['👍', '👎', '👌', '🙏', '👏', '🙌', '👋', '✌️', '🤝', '💪', '🤞', '🤘'],
  },
  {
    label: 'Hearts',
    emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💖', '💔', '💯'],
  },
  {
    label: 'Objects',
    emojis: ['🎉', '🎊', '🔥', '✨', '⭐', '🌟', '💡', '⚡', '☕', '📌', '📎', '🔖'],
  },
  {
    label: 'Status',
    emojis: ['✅', '❌', '⚠️', '🚀', '🐢', '⏰', '🎯', '📊', '📈', '📉', '💬', '👀'],
  },
];

export function EmojiPicker({
  onPick,
  onClose,
  anchorClassName = 'absolute bottom-full right-0 mb-2',
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
  /* Tailwind position classes — caller picks where the popover lands. */
  anchorClassName?: string;
}) {
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click + Escape.
  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  // Search collapses everything to a flat list when a query is present.
  const filtered = search.trim()
    ? CATEGORIES.flatMap((c) => c.emojis).filter((e) => {
        // We don't have unicode descriptions, so search is just emoji
        // substring — works for "fire" -> nothing, but "👍" -> exact.
        // Useful mostly as a way to filter the visible set.
        return e.includes(search);
      })
    : null;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Emoji picker"
      className={`z-50 w-72 rounded-lg border border-border bg-surface shadow-xl ${anchorClassName}`}
    >
      <div className="border-b border-border-soft px-3 py-2">
        <input
          type="search"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className="w-full rounded-md border border-border bg-surface px-2 py-1 text-[12.5px] text-text placeholder:text-dim focus:border-text focus:outline-none focus:ring-2 focus:ring-text/15"
        />
      </div>

      <div className="max-h-72 overflow-y-auto p-2">
        {filtered ? (
          filtered.length === 0 ? (
            <p className="px-2 py-4 text-center font-mono text-[11px] text-muted">
              No matches
            </p>
          ) : (
            <Grid emojis={filtered} onPick={onPick} />
          )
        ) : (
          CATEGORIES.map((c) => (
            <section key={c.label} className="mb-2 last:mb-0">
              <p className="px-1 pb-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted">
                {c.label}
              </p>
              <Grid emojis={c.emojis} onPick={onPick} />
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function Grid({ emojis, onPick }: { emojis: string[]; onPick: (e: string) => void }) {
  return (
    <div className="grid grid-cols-8 gap-0.5">
      {emojis.map((e, i) => (
        <button
          key={`${e}-${i}`}
          type="button"
          onClick={() => onPick(e)}
          className="flex h-8 w-8 items-center justify-center rounded text-[18px] transition-colors hover:bg-surface-2"
          aria-label={`Insert ${e}`}
        >
          {e}
        </button>
      ))}
    </div>
  );
}
