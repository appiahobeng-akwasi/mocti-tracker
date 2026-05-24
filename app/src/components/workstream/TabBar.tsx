import { useEffect, type ReactNode } from 'react';

export interface TabDef<K extends string = string> {
  key: K;
  label: string;
  badge?: number;
}

interface TabBarProps<K extends string> {
  tabs: TabDef<K>[];
  active: K;
  onChange: (next: K) => void;
}

/*
  Workstream tab navigation. Reads/writes the active tab via the URL's
  ?tab= query param so deep links land on a specific tab and browser
  back/forward navigates between tabs. Horizontally scrollable when the
  tab strip overflows on narrow screens.
*/
export function TabBar<K extends string>({ tabs, active, onChange }: TabBarProps<K>) {
  // Mirror the active tab into the URL on each change, but only as a
  // history replace — we don't want every tab click to grow the history
  // stack.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') !== active) {
      url.searchParams.set('tab', active);
      window.history.replaceState(null, '', url.toString());
    }
  }, [active]);

  return (
    <div
      role="tablist"
      aria-label="Workstream sections"
      className="mb-5 -mx-2 flex gap-1 overflow-x-auto px-2 pb-1"
    >
      {tabs.map((t) => {
        const isActive = t.key === active;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={isActive}
            type="button"
            onClick={() => onChange(t.key)}
            className={`group inline-flex shrink-0 items-center gap-2 rounded-md border px-3 py-2 text-[12.5px] font-semibold transition-colors ${
              isActive
                ? 'border-accent bg-accent text-white shadow-sm shadow-accent/30'
                : 'border-border bg-surface text-text-2 hover:border-accent/40 hover:bg-surface-2 hover:text-text'
            }`}
          >
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span
                className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[10px] ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-surface-2 text-text-2 group-hover:bg-accent/15 group-hover:text-accent'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/*
  Container for the tab body that cross-fades on tab changes — a
  context transition (per the Material-style design language we
  adopted). The keyed remount fires a 180ms fade+slide animation; the
  view-transition-name lets supporting browsers (Chrome 111+, Edge,
  Safari 18+) also opt into the smoother browser-level transition
  when the rest of the app starts using <ClientRouter />.
*/
export function TabPanel({ tabKey, children }: { tabKey: string; children: ReactNode }) {
  return (
    <div
      key={tabKey}
      role="tabpanel"
      className="ws-tabpanel"
      style={
        {
          viewTransitionName: 'ws-tabpanel',
          animation: 'ws-tabpanel-in 180ms ease-out',
        } as React.CSSProperties
      }
    >
      {children}
      <style>{`
        @keyframes ws-tabpanel-in {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ws-tabpanel { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

/*
  Reads the initial active tab from `?tab=` so deep-links land where
  expected. Returns the matched key or the fallback.
*/
export function readTabFromUrl<K extends string>(
  allowed: readonly K[],
  fallback: K,
): K {
  if (typeof window === 'undefined') return fallback;
  const param = new URL(window.location.href).searchParams.get('tab');
  return (allowed as readonly string[]).includes(param ?? '')
    ? ((param as unknown) as K)
    : fallback;
}
