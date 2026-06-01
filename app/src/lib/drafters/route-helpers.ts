import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';

/*
  Shared head for server routes that authenticate the caller with their
  Supabase JWT. Lifted from api/proposals/notify.ts so the drafts route
  and the notify endpoints share one copy.
*/

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export interface VerifiedCaller {
  userId: string;
  userEmail: string | undefined;
  user: SupabaseClient<Database>;
}

/*
  Verify the Bearer JWT and return the caller + a user-scoped client.
  Returns null when the token is missing/invalid or the server is
  misconfigured (caller should respond 401/500 accordingly).
*/
export async function verifyCaller(request: Request): Promise<VerifiedCaller | null> {
  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return null;

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnon = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnon) return null;

  const user = createClient<Database>(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data } = await user.auth.getUser(jwt);
  if (!data.user) return null;
  return { userId: data.user.id, userEmail: data.user.email, user };
}

/*
  Publishers for a pillar: admins + super_admins (any pillar) plus the
  sub_admins assigned to that pillar via profile_workstreams. Uses the
  service-role client because it reads across profiles.
*/
export async function publishersForPillar(
  admin: SupabaseClient<Database>,
  pillarId: string,
): Promise<Array<{ id: string; email: string; full_name: string | null }>> {
  const [adminProfilesR, subAssignR] = await Promise.all([
    admin.from('profiles').select('id, email, full_name, role').in('role', ['admin', 'super_admin']),
    admin.from('profile_workstreams').select('profile_id').eq('pillar_id', pillarId),
  ]);
  const adminProfiles = adminProfilesR.data ?? [];
  const subIds = (subAssignR.data ?? []).map((r) => r.profile_id);
  const subProfilesR =
    subIds.length > 0
      ? await admin.from('profiles').select('id, email, full_name, role').in('id', subIds).eq('role', 'sub_admin')
      : { data: [] as typeof adminProfiles };
  const merged = [...adminProfiles, ...((subProfilesR.data ?? []) as typeof adminProfiles)];
  return merged.map((p) => ({ id: p.id, email: p.email, full_name: p.full_name }));
}

/*
  True if userId is a publisher of the pillar (admin/super_admin or an
  assigned sub_admin). Used by Drafter.authorize.
*/
export async function isPublisherOfPillar(
  admin: SupabaseClient<Database>,
  userId: string,
  pillarId: string,
): Promise<boolean> {
  const publishers = await publishersForPillar(admin, pillarId);
  return publishers.some((p) => p.id === userId);
}
