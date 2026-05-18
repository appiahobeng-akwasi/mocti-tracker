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
  We use the implicit flow rather than PKCE. PKCE is the more secure default
  but requires that the user click the magic link in the same browser
  context that requested it (because PKCE stores a code_verifier in
  localStorage at request time and reads it back at callback time). For an
  internal tool where the email link might open in the system default
  browser even when sign-in was started in a different browser, the
  friction is not worth the marginal security gain. Implicit flow places
  the access and refresh tokens in the URL fragment, which is read on the
  callback page by the supabase client with detectSessionInUrl: true.
*/
export const supabase: SupabaseClient<Database> = createClient<Database>(url, publishableKey, {
  auth: {
    flowType: 'implicit',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
