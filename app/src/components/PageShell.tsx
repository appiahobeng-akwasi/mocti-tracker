import type { ReactNode } from 'react';
import { AuthGate, useAuth } from './AuthGate';
import { NavSidebar } from './NavSidebar';

type ActiveNav = 'tracker' | 'advocacy' | 'admin';

interface PageShellProps {
  children: ReactNode;
  active?: ActiveNav;
  requireAdmin?: boolean;
}

/*
  Wraps a protected page with the AuthGate, a fixed dark sidebar (brand,
  user, nav, sign-out) and a light main area with a thin top bar. Page
  content goes in `children` and can read auth state via useAuth().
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
    <div className="flex min-h-screen bg-bg">
      <NavSidebar email={email} role={role} active={active} onSignOut={signOut} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar email={email} role={role} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}

function TopBar({ email, role }: { email: string; role: string }) {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-surface/85 backdrop-blur">
      <div className="flex items-center justify-between gap-6 px-8 py-3.5">
        <p className="kicker text-muted">MOCTI · Sierra Leone</p>
        <div className="flex items-center gap-3">
          <p className="font-mono text-[12px] text-text-2 truncate max-w-[260px]" title={email}>
            {email}
          </p>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
              role === 'admin'
                ? 'bg-accent/10 text-accent'
                : 'bg-surface-2 text-text-2'
            }`}
          >
            {role}
          </span>
        </div>
      </div>
    </header>
  );
}
