import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { fetchRole, signOut, type Role } from '../lib/auth';

interface AuthState {
  session: Session;
  role: Role;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthGate>');
  }
  return ctx;
}

interface AuthGateProps {
  children: ReactNode;
  requireAdmin?: boolean;
}

/*
  AuthGate is the top-level wrapper for every protected page. On mount it
  checks the Supabase session, redirects unauthenticated users to /login,
  fetches their role from public.profiles, and provides the {session, role,
  signOut} tuple to the page via the AuthContext.

  Pass requireAdmin to show a friendly 403 to viewer-role users (used on
  /admin and on admin-only sub-routes in later steps).
*/
export function AuthGate({ children, requireAdmin = false }: AuthGateProps) {
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<AuthState | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;

      if (!data.session) {
        window.location.href = '/login';
        return;
      }

      const role = await fetchRole(data.session.user.id);
      if (cancelled) return;

      setAuthState({ session: data.session, role, signOut });
      setLoading(false);
    }

    init();

    // Redirect to /login if the session is lost mid-page (token revoked,
    // user signed out from another tab, etc).
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        window.location.href = '/login';
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  if (loading || !authState) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <p className="kicker text-muted">Loading</p>
      </div>
    );
  }

  if (requireAdmin && authState.role !== 'admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-8">
        <div className="card max-w-md px-10 py-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-status-blocked/10 text-status-blocked">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M12 3 4 6v6c0 5 3.5 8.5 8 9 4.5-.5 8-4 8-9V6l-8-3Z" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
          </div>
          <p className="kicker mb-2">403 · Restricted</p>
          <h1 className="mb-3 text-[22px] font-extrabold text-text">Admin access required</h1>
          <p className="mb-7 text-[13px] leading-relaxed text-text-2">
            You are signed in as{' '}
            <span className="font-mono text-text">{authState.session.user.email}</span>{' '}
            with the viewer role. Ask an admin to elevate your account, or sign out below to
            switch users.
          </p>
          <div className="flex items-center justify-center gap-5">
            <a href="/tracker" className="kicker text-accent transition-opacity hover:opacity-80">
              Back to tracker
            </a>
            <button
              type="button"
              onClick={() => authState.signOut()}
              className="kicker text-muted transition-colors hover:text-accent"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <AuthContext.Provider value={authState}>{children}</AuthContext.Provider>;
}
