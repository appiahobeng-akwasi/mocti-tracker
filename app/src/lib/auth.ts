import { supabase } from './supabase';

export type Role = 'admin' | 'viewer';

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

  if (error || !data) return 'viewer';
  return data.role === 'admin' ? 'admin' : 'viewer';
}
