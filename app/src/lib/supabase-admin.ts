import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

/*
  Server-side Supabase client with the service role key. Bypasses RLS, so
  it must NEVER be imported from a client-side component. Use only inside
  API routes (app/src/pages/api/**) and other server-only files.
*/

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const serviceRoleKey = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceRoleKey) {
  throw new Error(
    'Server Supabase credentials missing. Set PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the deployment env.',
  );
}

export const supabaseAdmin: SupabaseClient<Database> = createClient<Database>(
  url,
  serviceRoleKey,
  {
    auth: { autoRefreshToken: false, persistSession: false },
  },
);
