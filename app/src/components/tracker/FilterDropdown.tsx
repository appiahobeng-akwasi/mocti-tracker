import { useEffect, useRef, useState } from 'react';

interface FilterDropdownProps {
  label: string;
  options: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  align?: 'left' | 'right';
  // Optional mapper for display labels (e.g. id -> "P1 Fundraising"). The
  // filter set still uses the raw option strings; only display text changes.
  optionLabel?: (option: string) => string;
}

/*
  Small click-to-open multi-select dropdown used by the pipeline filter
  bar. Closes on Escape and click-outside. Selecting items mutates a Set
  passed up to the parent; the parent owns filter state.
*/
export function FilterDropdown({
  label,
  options,
  selected,
  onChange,
  align = 'left',
  optionLabel,
}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle(value: string) {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next);
  }

  function clear() {
    onChange(new Set());
  }

  const count = selected.size;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors ${
          count > 0
            ? 'border-accent/40 bg-surface-2 text-accent'
            : 'border-border bg-surface text-text-2 hover:bg-surface-2 hover:text-text'
        }`}
      >
        {label}
        {count > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-text px-1 text-[10px] font-bold text-surface">
            {count}
          </span>
        )}
        <Chevron />
      </button>

      {open && (
        <div
          className={`absolute z-20 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-md border border-border bg-surface shadow-md ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-border-soft px-3 py-2">
            <span className="kicker">{label}</span>
            <button
              type="button"
              onClick={clear}
              disabled={count === 0}
              className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted transition-colors hover:text-accent disabled:opacity-40"
            >
              Clear
            </button>
          </div>
          <ul className="py-1">
            {options.length === 0 ? (
              <li className="px-3 py-2 text-[12px] italic text-muted">No values.</li>
            ) : (
              options.map((opt) => (
                <li key={opt}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[12.5px] text-text transition-colors hover:bg-surface-2">
                    <input
                      type="checkbox"
                      checked={selected.has(opt)}
                      onChange={() => toggle(opt)}
                      className="h-3.5 w-3.5 rounded accent-accent"
                    />
                    <span className="truncate">{optionLabel ? optionLabel(opt) : opt}</span>
                  </label>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function Chevron() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
