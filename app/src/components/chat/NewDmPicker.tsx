import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { startDm, type Profile } from '../../lib/chat';

/*
  Modal-style picker for starting a new direct message. Lists every
  allowlisted user except yourself, with a tiny "existing" hint next to
  the ones you already have a DM thread with. Search by typing.

  Reuses the same right-side drawer aesthetic as the rest of the app
  (see admin/Modal.tsx) but inlined here so the chat module stays
  self-contained.
*/
interface Props {
  profiles: Profile[];
  existingDmPartnerIds: Set<string>;
  onClose: () => void;
  onStarted: (channelId: string) => void;
}

export function NewDmPicker({ profiles, existingDmPartnerIds, onClose, onStarted }: Props) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  const filtered = profiles
    .filter((p) => {
      if (!query.trim()) return true;
      const needle = query.toLowerCase();
      const hay = `${p.full_name ?? ''} ${p.email}`.toLowerCase();
      return hay.includes(needle);
    })
    .sort((a, b) => (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email));

  async function handlePick(p: Profile) {
    setBusy(p.id);
    setError(null);
    try {
      const channelId = await startDm(p.id);
      onStarted(channelId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start chat');
      setBusy(null);
    }
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="dm-picker-title" className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-text/40 backdrop-blur-sm"
      />
      <aside className="absolute inset-y-0 right-0 flex h-screen w-full max-w-md flex-col bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
          <div className="min-w-0">
            <h2 id="dm-picker-title" className="text-[18px] font-semibold text-text">
              New direct message
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-text-2">
              Pick a colleague to start a 1:1 thread.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-9 w-9 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="border-b border-border bg-surface px-6 py-3">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] text-text placeholder:text-dim focus:border-text focus:outline-none focus:ring-2 focus:ring-text/15"
          />
        </div>

        <div className="flex-1 overflow-y-auto">
          {error && (
            <p className="mx-6 my-3 rounded-md border border-border bg-surface-2 px-3 py-2 text-[12.5px] text-text">
              {error}
            </p>
          )}
          {filtered.length === 0 ? (
            <p className="px-6 py-8 text-center text-[13px] text-muted">
              No one matches that search.
            </p>
          ) : (
            <ul className="divide-y divide-border-soft">
              {filtered.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => handlePick(p)}
                    disabled={busy !== null}
                    className="flex w-full items-center gap-3 px-6 py-3 text-left transition-colors hover:bg-surface-2 disabled:cursor-wait disabled:opacity-50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-[11px] font-semibold uppercase text-text-2">
                      {(p.full_name ?? p.email)
                        .split(/\s+/)
                        .map((s) => s[0]?.toUpperCase() ?? '')
                        .join('')
                        .slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-text">
                        {p.full_name ?? p.email}
                      </p>
                      {p.full_name && (
                        <p className="truncate font-mono text-[10.5px] text-muted">{p.email}</p>
                      )}
                    </div>
                    {existingDmPartnerIds.has(p.id) && (
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                        Existing
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
