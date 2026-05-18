import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const url = import.meta.env.PUBLIC_SUPABASE_URL;
const publishableKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error(
    'Missing PUBLIC_SUPABASE_URL or PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy app/.env.example to app/.env.local and fill it in.'
  );
}

/*
  PKCE flow is the recommended browser default since supabase-js 2.45. We set
  it explicitly here so the magic link callback (/auth/callback) knows to use
  exchangeCodeForSession on the `code` query parameter rather than reading an
  access_token from the URL fragment.
*/
export const supabase: SupabaseClient<Database> = createClient<Database>(url, publishableKey, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
