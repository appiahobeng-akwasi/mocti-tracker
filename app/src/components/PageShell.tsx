import type { ReactNode } from 'react';
import { AuthGate, useAuth } from './AuthGate';

type ActiveNav = 'tracker' | 'advocacy' | 'admin';

interface PageShellProps {
  children: ReactNode;
  active?: ActiveNav;
  requireAdmin?: boolean;
}

/*
  Wraps a protected page with the AuthGate, a sticky top bar, and the
  signed-in user's role badge. The actual page content goes in `children`
  and can read auth state with useAuth().
*/
export function PageShell({ children, active, requireAdmin }: PageShellProps) {
  return (
    <AuthGate requireAdmin={requireAdmin}>
      <Shell active={active}>{children}</Shell>
    </AuthGate>
  );
}

function Shell({ children, active }: { children: ReactNode; active?: ActiveNav }) {
  const { session, role, signOut } = useAuth();
  const email = session.user.email ?? 'unknown';

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-bg/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-8 py-4">
          <a href="/tracker" className="flex items-center gap-3 group min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-bg font-bold text-sm">
              ⌬
            </span>
            <span className="font-semibold text-text truncate">Digital Delivery Tracker</span>
            <span className="kicker text-muted hidden sm:inline">/ MOCTI / TBI</span>
          </a>

          <nav className="flex items-center gap-1">
            <NavLink href="/tracker"  label="Tracker"  active={active === 'tracker'} />
            <NavLink href="/advocacy" label="Advocacy" active={active === 'advocacy'} />
            {role === 'admin' && (
              <NavLink href="/admin" label="Admin" active={active === 'admin'} />
            )}
          </nav>

          <div className="flex items-center gap-4 min-w-0">
            <div className="text-right min-w-0">
              <p
                className="font-mono text-xs text-text-2 truncate max-w-[200px]"
                title={email}
              >
                {email}
              </p>
              <p className="kicker text-muted">{role}</p>
            </div>
            <button
              type="button"
              onClick={() => signOut()}
              className="kicker text-muted hover:text-accent transition-colors whitespace-nowrap"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}

function NavLink({ href, label, active }: { href: string; label: string; active?: boolean }) {
  return (
    <a
      href={href}
      className={`kicker rounded px-3 py-2 transition-colors ${
        active
          ? 'bg-surface text-text'
          : 'text-text-2 hover:bg-surface hover:text-text'
      }`}
    >
      {label}
    </a>
  );
}
