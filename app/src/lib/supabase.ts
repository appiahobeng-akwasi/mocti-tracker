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
  Remember-me storage adapter.

  Routes the Supabase session to one of two browser storages depending on
  the user's "Keep me signed in" preference, set by LoginForm before the
  magic-link request:

    - localStorage  → session survives tab close / browser restart
    - sessionStorage → session evaporates when the tab closes

  The preference itself ALWAYS lives in localStorage so that the choice
  persists across sessions. Default: sessionStorage (ephemeral) — better
  for a sensitive tool.

  Reads check both storages so that a user who flipped the preference
  doesn't get stranded with a session in the "old" bucket.
*/
const REMEMBER_KEY = 'mocti-remember-device';

export function setRememberPreference(remember: boolean) {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? 'true' : 'false');
  } catch {
    // private mode etc. — ignore
  }
}

export function getRememberPreference(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) === 'true';
  } catch {
    return false;
  }
}

const isBrowser = typeof window !== 'undefined';

const rememberMeStorage = {
  getItem(key: string): string | null {
    if (!isBrowser) return null;
    try {
      return (
        window.localStorage.getItem(key) ??
        window.sessionStorage.getItem(key)
      );
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (!isBrowser) return;
    try {
      if (getRememberPreference()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
  removeItem(key: string): void {
    if (!isBrowser) return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
};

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
    storage: isBrowser ? rememberMeStorage : undefined,
  },
});
