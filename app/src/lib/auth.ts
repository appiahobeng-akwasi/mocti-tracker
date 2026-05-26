import { supabase } from './supabase';

/*
  Four-role ladder per docs/superpowers/specs/2026-05-26-rbac-and-minister-calendar-design.md.
  The legacy 'viewer' value is gone — the closest equivalent is 'user'.
  Code that previously checked role === 'viewer' should now check role === 'user'.
*/
export type Role = 'super_admin' | 'admin' | 'sub_admin' | 'user';

/*
  Magic-link sign in. Supabase will email the user a one-time link that, when
  clicked, redirects to /auth/callback?code=... where we exchange the code for
  a session. The redirect URL must be in the Supabase project's "Additional
  Redirect URLs" allow list (or match the Site URL). See README setup notes.
*/
export async function signInWithMagicLink(email: string) {
  return supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

/*
  Google OAuth sign in. Supabase redirects the user to Google's consent
  screen, then back to /auth/callback with the session in the URL fragment.
  The callback page's SIGNED_IN handler picks it up and redirects to
  /tracker — same path as magic-link.

  The Google provider must be enabled in the Supabase Auth dashboard with
  a Client ID + Secret from Google Cloud Console. Sign-in is gated to the
  whitelist (allowed_emails) via the handle_new_user trigger — a Google
  user whose email isn't on the whitelist gets a profile-less session and
  AuthGate denies them.
*/
export async function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      // Ask for openid + email + profile (the defaults) explicitly so the
      // consent screen lists them. Later we'll widen this with Drive scopes
      // when we wire the folder auto-create flow.
      scopes: 'openid email profile',
      queryParams: {
        // Force account chooser so users on shared machines aren't
        // silently signed in with the wrong Google account.
        prompt: 'select_account',
      },
    },
  });
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  window.location.href = '/login';
}

/*
  Reads the calling user's role from public.profiles. RLS lets a signed-in
  user read their own row (init migration, profiles "self read or admin"
  policy), so this works for both roles. Returns 'viewer' as a safe default
  if the row is missing for any reason.
*/
export async function fetchRole(userId: string): Promise<Role> {
  const { data, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return 'user';
  const r = data.role;
  if (r === 'super_admin' || r === 'admin' || r === 'sub_admin' || r === 'user') {
    return r;
  }
  return 'user';
}

/*
  Looks up the calling user's profile row. Returns null if no profile exists,
  which is the signal that the email is not on the whitelist (the
  handle_new_user trigger only creates a profile for allowed emails).
*/
export async function fetchProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, onboarded_at, manages_minister_calendar')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

/*
  Pulls the workstreams (pillar ids) assigned to a profile. Returns an empty
  array if none are assigned; callers can use that to show the first-sign-in
  nag.
*/
export async function fetchAssignedWorkstreams(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('profile_workstreams')
    .select('pillar_id')
    .eq('profile_id', userId);

  if (error || !data) return [];
  return data.map((r) => r.pillar_id);
}
