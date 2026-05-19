import { useEffect, useState } from 'react';

type ThemePref = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'mocti-theme';

/*
  Theme toggle. Three-way cycle: light → dark → system (= follow OS). The
  selected preference is persisted to localStorage and reflected on
  <html class="dark"> so global.css token overrides take effect.

  The initial application happens in AppLayout.astro's inline script (so
  there is no flash of the wrong theme); this component just keeps the
  class in sync after the user toggles, and reacts to OS changes when in
  system mode.
*/
export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePref>('system');

  useEffect(() => {
    try {
      const stored = (localStorage.getItem(STORAGE_KEY) as ThemePref | null) ?? 'system';
      setPref(stored);
    } catch {
      // ignore
    }
  }, []);

  // Apply `dark` class whenever the preference (or the OS preference when
  // we're in "system" mode) changes.
  useEffect(() => {
    function apply() {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = pref === 'dark' || (pref === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', isDark);
    }
    apply();
    if (pref === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [pref]);

  function cycle() {
    setPref((prev) => {
      const next: ThemePref = prev === 'light' ? 'dark' : prev === 'dark' ? 'system' : 'light';
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  }

  const label =
    pref === 'light' ? 'Light theme' : pref === 'dark' ? 'Dark theme' : 'System theme';

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`${label}. Click to cycle theme.`}
      title={`${label} · click to cycle`}
      className="flex h-8 w-8 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
    >
      {pref === 'light' && <SunIcon />}
      {pref === 'dark' && <MoonIcon />}
      {pref === 'system' && <SystemIcon />}
    </button>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function SystemIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  );
}
