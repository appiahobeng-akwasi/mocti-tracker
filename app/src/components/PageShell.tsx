import { useEffect, useState, type ReactNode } from 'react';
import { AuthGate, useAuth } from './AuthGate';
import { NavSidebar } from './NavSidebar';
import { ThemeToggle } from './ThemeToggle';

type ActiveNav =
  | 'board'
  | 'tracker'
  | 'advocacy'
  | 'calendar'
  | 'chat'
  | 'admin'
  | 'account'
  | 'display'
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4';

interface PageShellProps {
  children: ReactNode;
  active?: ActiveNav;
  requireAdmin?: boolean;
}

/*
  Wraps a protected page with the AuthGate, a fixed dark sidebar, and a
  light main area with a thin top bar. On lg+ the sidebar sits to the
  left of the content; below lg it slides in from off-screen when the
  top-bar hamburger is tapped.
*/
export function PageShell({ children, active, requireAdmin }: PageShellProps) {
  return (
    <AuthGate requireAdmin={requireAdmin}>
      <Shell active={active}>{children}</Shell>
    </AuthGate>
  );
}

// localStorage key for the desktop sidebar-hidden preference.
const SIDEBAR_HIDDEN_KEY = 'mocti-sidebar-hidden';

function Shell({ children, active }: { children: ReactNode; active?: ActiveNav }) {
  const { session, role, signOut } = useAuth();
  const email = session.user.email ?? 'unknown';
  const [mobileOpen, setMobileOpen] = useState(false);

  // Desktop sidebar collapse — independent of the mobile drawer state.
  // Persisted to localStorage so the preference sticks across visits.
  const [sidebarHidden, setSidebarHidden] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSidebarHidden(window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) === '1');
  }, []);

  function toggleSidebar() {
    setSidebarHidden((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, next ? '1' : '0');
      }
      return next;
    });
  }

  // Keyboard shortcut: Cmd/Ctrl + B toggles the desktop sidebar.
  // Standard pattern (VS Code, Cursor, Slack all use it).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'b' || e.key === 'B')) {
        // Don't fight a text-field shortcut if the user happens to be in one.
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
        e.preventDefault();
        toggleSidebar();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Close the mobile drawer on Escape, and lock body scroll while it's open.
  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen]);

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Backdrop only on mobile when the drawer is open. */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-20 bg-text/40 backdrop-blur-sm lg:hidden"
        />
      )}

      <div
        className={`fixed top-0 left-0 z-30 h-screen transition-transform duration-200 ease-out lg:sticky lg:overflow-hidden lg:transition-[width] lg:duration-300 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${sidebarHidden ? 'lg:w-0' : 'lg:w-[244px]'}`}
      >
        <NavSidebar
          email={email}
          role={role}
          active={active}
          onSignOut={signOut}
          onCloseMobile={() => setMobileOpen(false)}
          mobileOpen={mobileOpen}
        />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          email={email}
          role={role}
          onOpenMobile={() => setMobileOpen(true)}
          sidebarHidden={sidebarHidden}
          onToggleSidebar={toggleSidebar}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

function TopBar({
  email,
  role,
  onOpenMobile,
  sidebarHidden,
  onToggleSidebar,
}: {
  email: string;
  role: string;
  onOpenMobile: () => void;
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
}) {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-surface/85 backdrop-blur">
      <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobile}
            aria-label="Open navigation"
            className="flex h-9 w-9 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text lg:hidden"
          >
            <HamburgerIcon />
          </button>
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
            aria-pressed={!sidebarHidden}
            title={`${sidebarHidden ? 'Show' : 'Hide'} sidebar (⌘B)`}
            className="hidden h-9 w-9 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text lg:flex"
          >
            <SidebarToggleIcon hidden={sidebarHidden} />
          </button>
          <p className="kicker text-muted">MOCTI · Sierra Leone</p>
        </div>
        <div className="flex items-center gap-3">
          <p
            className="hidden truncate font-mono text-[12px] text-text-2 sm:block sm:max-w-[260px]"
            title={email}
          >
            {email}
          </p>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
              role === 'admin' || role === 'super_admin'
                ? 'bg-surface-2 text-accent'
                : 'bg-surface-2 text-text-2'
            }`}
          >
            {role}
          </span>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

function HamburgerIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h18" />
      <path d="M3 12h18" />
      <path d="M3 18h18" />
    </svg>
  );
}

function SidebarToggleIcon({ hidden }: { hidden: boolean }) {
  // Panel-rail icon with a chevron showing the direction the sidebar
  // will move on click. Right-chevron when hidden (will reveal the
  // panel by moving right); left-chevron when visible (will tuck the
  // panel away by moving left).
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      {hidden ? <path d="m13 10 3 2-3 2" /> : <path d="m17 10-3 2 3 2" />}
    </svg>
  );
}
