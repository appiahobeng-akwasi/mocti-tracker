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
      <div className="min-h-screen flex items-center justify-center">
        <p className="kicker text-muted">Loading</p>
      </div>
    );
  }

  if (requireAdmin && authState.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center px-8">
        <div className="max-w-md text-center">
          <p className="kicker mb-3">403 / RESTRICTED</p>
          <h1 className="text-3xl font-semibold mb-3 text-text">Admin access required</h1>
          <p className="text-text-2 mb-8 text-sm">
            You are signed in as {authState.session.user.email} with the viewer role.
            Ask an admin to elevate your account, or sign out below to switch users.
          </p>
          <div className="flex items-center justify-center gap-4">
            <a href="/tracker" className="kicker text-accent hover:underline">
              Back to tracker
            </a>
            <button
              type="button"
              onClick={() => authState.signOut()}
              className="kicker text-muted hover:text-accent transition-colors"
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
