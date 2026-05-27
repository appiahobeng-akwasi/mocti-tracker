import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { fetchAssignedWorkstreams, fetchProfile, signOut, type Role } from '../lib/auth';
import { makePermissions, type Permissions } from '../lib/rbac';

interface AuthState {
  session: Session;
  role: Role;
  fullName: string | null;
  onboardedAt: string | null;
  workstreams: string[];
  managesMinisterCalendar: boolean;
  can: Permissions;
  refreshWorkstreams: () => Promise<void>;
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

interface CoreAuth {
  session: Session;
  role: Role;
  fullName: string | null;
  onboardedAt: string | null;
  workstreams: string[];
  managesMinisterCalendar: boolean;
}

/*
  AuthGate is the top-level wrapper for every protected page. On mount it
  checks the Supabase session, redirects unauthenticated users to /login,
  fetches their profile from public.profiles, and exposes session + role +
  workstream assignments via AuthContext.

  Whitelist enforcement lives here: the handle_new_user trigger only creates
  a profile for emails listed in public.allowed_emails, so a signed-in user
  without a profile is treated as "not allowed". They see a friendly screen
  and are signed out.
*/
export function AuthGate({ children, requireAdmin = false }: AuthGateProps) {
  const [loading, setLoading] = useState(true);
  const [core, setCore] = useState<CoreAuth | null>(null);
  const [denied, setDenied] = useState<{ email: string } | null>(null);

  const refreshWorkstreams = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const ws = await fetchAssignedWorkstreams(data.session.user.id);
    setCore((prev) => (prev ? { ...prev, workstreams: ws } : prev));
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;

      if (!data.session) {
        window.location.href = '/login';
        return;
      }

      const profile = await fetchProfile(data.session.user.id);
      if (cancelled) return;

      if (!profile) {
        setDenied({ email: data.session.user.email ?? '' });
        setLoading(false);
        return;
      }

      const workstreams = await fetchAssignedWorkstreams(data.session.user.id);
      if (cancelled) return;

      const r = profile.role;
      const resolvedRole: Role =
        r === 'super_admin' ? 'super_admin' :
        r === 'admin'       ? 'admin' :
        r === 'sub_admin'   ? 'sub_admin' : 'user';
      const managesMinisterCalendar = profile.manages_minister_calendar === true;

      setCore({
        session: data.session,
        role: resolvedRole,
        fullName: profile.full_name,
        onboardedAt: profile.onboarded_at,
        workstreams,
        managesMinisterCalendar,
      });
      setLoading(false);

      /*
        Step-up auth + admin MFA enforcement.

        Rules:
          - Anyone with a verified TOTP factor must have an AAL2 session;
            AAL1 bounces them to /mfa. (Applies to every protected page.)
          - Admins must additionally HAVE a TOTP factor — but the bounce
            to enrolment fires ONLY when they hit an /admin/* page.
            Browsing /tracker, /chat, /calendar etc. works without MFA;
            an unmissable banner there reminds them to enrol.

        Skips both checks when the user is already on /mfa, /account,
        or /welcome to avoid redirect loops.
      */
      if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        const inExempt =
          path.startsWith('/mfa') ||
          path.startsWith('/welcome') ||
          path.startsWith('/account');

        if (!inExempt) {
          const { data: factors } = await supabase.auth.mfa.listFactors();
          const hasVerified = (factors?.all ?? []).some(
            (f) => f.factor_type === 'totp' && f.status === 'verified',
          );

          if (hasVerified) {
            const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            if (aal?.currentLevel === 'aal1') {
              const next = encodeURIComponent(path + window.location.search);
              window.location.href = `/mfa?next=${next}`;
              return;
            }
          } else if ((resolvedRole === 'admin' || resolvedRole === 'super_admin') && path.startsWith('/admin')) {
            // Admin without a verified TOTP factor is bounced to enrolment
            // — but only when they try to reach an admin-only page. The
            // rest of the app stays usable so they can finish set-up at
            // their own pace.
            const next = encodeURIComponent(path + window.location.search);
            window.location.href = `/account?force-mfa=1&next=${next}`;
            return;
          }
        }

        // Redirect unfinished onboarders to /welcome.
        if (!profile.onboarded_at && !path.startsWith('/welcome')) {
          window.location.href = '/welcome';
        }
      }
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

  // IMPORTANT: this hook must be called on every render, BEFORE any of the
  // conditional early returns below. React's rules of hooks otherwise blow
  // up the moment `loading` or `denied` flips and the hook count changes.
  // We feed it a 'user' role when core is still null so the memo can run;
  // its result isn't consumed in that branch anyway.
  const permissions = useMemo(
    () =>
      makePermissions(
        core?.role ?? 'user',
        core?.workstreams ?? [],
        { managesMinisterCalendar: core?.managesMinisterCalendar ?? false },
      ),
    [core?.role, core?.workstreams, core?.managesMinisterCalendar],
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <p className="kicker text-muted">Loading</p>
      </div>
    );
  }

  if (denied) {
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
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </div>
          <p className="kicker mb-2">No access</p>
          <h1 className="mb-3 text-[22px] font-extrabold text-text">This email isn't on the list</h1>
          <p className="mb-7 text-[13px] leading-relaxed text-text-2">
            You signed in with{' '}
            <span className="font-mono text-text">{denied.email}</span>, but that address has not
            been added to the MOCTI Tracker whitelist. Ask Akwasi to add you.
          </p>
          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={signOut}
              className="kicker text-muted transition-colors hover:text-accent"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!core) return null;

  if (requireAdmin && core.role !== 'admin' && core.role !== 'super_admin') {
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
            <span className="font-mono text-text">{core.session.user.email}</span>{' '}
            with the <span className="font-mono text-text">{core.role}</span> role.
            Ask a super-admin to elevate your account, or sign out below to switch users.
          </p>
          <div className="flex items-center justify-center gap-5">
            <a href="/tracker" className="kicker text-accent transition-opacity hover:opacity-80">
              Back to tracker
            </a>
            <button
              type="button"
              onClick={signOut}
              className="kicker text-muted transition-colors hover:text-accent"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const value: AuthState = {
    ...core,
    can: permissions,
    refreshWorkstreams,
    signOut,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
