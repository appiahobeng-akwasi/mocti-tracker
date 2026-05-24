import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

/*
  POST /api/drive/create-folder

  Creates a Google Drive sub-folder inside the appropriate parent folder
  (Partners / Recognised days / Activities) and saves the URL back onto the
  matching row in our DB.

  Request:
    Authorization: Bearer <Supabase user JWT>
    X-Google-Token:  <Google OAuth access token with drive.file scope>
    Content-Type:    application/json
    body: { kind: 'partner' | 'day' | 'activity', recordId: string }

  Auth model:
    - The Supabase JWT verifies WHO is calling and that they're admin (RLS
      check via the user client).
    - The X-Google-Token is the OAuth provider_token from Supabase's Google
      provider after sign-in (see /account "Connect Google" once OAuth is
      wired). The user owns the Drive — we just act on their behalf.

  Until Google OAuth is configured in Supabase (Phase 2 of the security
  roll-out), every request will be missing X-Google-Token; the endpoint
  returns 501 with a hint, and the caller falls back to manual folder
  setup.
*/

export const prerender = false;

const PARENT_FOLDER_IDS: Record<'partner' | 'day' | 'activity', string> = {
  // These were created via the Drive MCP on 2026-05-22 and live inside the
  // root "Delivery" folder owned by appiahk4@gmail.com.
  partner: '1SOCYpQPEB6yCqA-BzckyCAHdP7_MgFi1',
  day: '1ahpQP4k--1huiAKP4xPwe_gk5kJk62hA',
  activity: '1QMN7u3Dl9mYksRGCVtDMnEHUDzrTk9at',
};

const TABLE_BY_KIND: Record<'partner' | 'day' | 'activity', string> = {
  partner: 'partners',
  day: 'recognised_days',
  activity: 'workstreams',
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  // 0. Rate limit by IP. Drive folder creation is admin-only but also
  //    talks to Google Drive — keep the budget tight.
  const limited = await rateLimitOrReject(request, 'drive-create-folder', {
    windowSecs: 60,
    maxHits: 10,
  });
  if (limited) return limited;

  // 1. Caller auth via Supabase user JWT.
  const authHeader = request.headers.get('authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return json({ ok: false, error: 'unauthorized' }, 401);

  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const publishableKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return json({ ok: false, error: 'server misconfigured' }, 500);
  }

  const userClient = createClient<Database>(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userResp } = await userClient.auth.getUser();
  if (!userResp.user) return json({ ok: false, error: 'unauthorized' }, 401);

  const { data: profile, error: profileErr } = await userClient
    .from('profiles')
    .select('role')
    .eq('id', userResp.user.id)
    .maybeSingle();
  if (profileErr || !profile || profile.role !== 'admin') {
    return json({ ok: false, error: 'forbidden' }, 403);
  }

  // 2. Google OAuth access token. Sent in X-Google-Token by the client,
  //    which gets it from supabase.auth.getSession().provider_token after a
  //    Google sign-in.
  const googleToken = request.headers.get('x-google-token') ?? '';
  if (!googleToken) {
    return json(
      {
        ok: false,
        error: 'google_not_connected',
        message:
          'No Google access token. Sign in with Google so the app can create folders in your Drive.',
      },
      501,
    );
  }

  // 3. Parse body.
  let body: { kind?: 'partner' | 'day' | 'activity'; recordId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400);
  }
  if (!body.kind || !body.recordId) {
    return json({ ok: false, error: 'kind and recordId required' }, 400);
  }
  if (!(body.kind in PARENT_FOLDER_IDS)) {
    return json({ ok: false, error: 'invalid kind' }, 400);
  }

  // 4. Load the record so we know what to name the folder.
  const table = TABLE_BY_KIND[body.kind];
  const { data: record, error: recordErr } = await supabaseAdmin
    .from(table as 'partners' | 'recognised_days' | 'workstreams')
    .select('*')
    .eq('id', body.recordId)
    .maybeSingle();
  if (recordErr || !record) {
    return json({ ok: false, error: 'record not found' }, 404);
  }
  if ((record as { drive_folder_url: string | null }).drive_folder_url) {
    return json(
      {
        ok: false,
        error: 'folder_already_set',
        url: (record as { drive_folder_url: string }).drive_folder_url,
      },
      409,
    );
  }

  const folderName =
    body.kind === 'partner'
      ? (record as { name: string }).name
      : body.kind === 'day'
        ? `${(record as { date: string }).date} · ${(record as { name: string }).name}`
        : (record as { title: string }).title;

  // 5. Call Google Drive API to create the folder.
  const driveResp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${googleToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [PARENT_FOLDER_IDS[body.kind]],
    }),
  });

  if (!driveResp.ok) {
    const detail = await driveResp.text().catch(() => '');
    console.error('[drive/create-folder] Drive API failed', driveResp.status, detail.slice(0, 400));
    if (driveResp.status === 401 || driveResp.status === 403) {
      return json(
        {
          ok: false,
          error: 'google_auth_failed',
          message:
            'Google rejected the access token. Re-connect Google from /account.',
        },
        401,
      );
    }
    return json({ ok: false, error: 'drive_api_error' }, 502);
  }

  const driveJson = (await driveResp.json()) as { id?: string; webViewLink?: string };
  const folderId = driveJson.id;
  if (!folderId) {
    console.error('[drive/create-folder] Drive returned no id', driveJson);
    return json({ ok: false, error: 'drive_api_error' }, 502);
  }
  const folderUrl =
    driveJson.webViewLink ?? `https://drive.google.com/drive/folders/${folderId}`;

  // 6. Patch the record with the new URL. Use the service role so we don't
  //    need to worry about RLS — we already verified admin above.
  const { error: updateErr } = await supabaseAdmin
    .from(table as 'partners' | 'recognised_days' | 'workstreams')
    .update({ drive_folder_url: folderUrl })
    .eq('id', body.recordId);
  if (updateErr) {
    console.error('[drive/create-folder] DB update failed', updateErr);
    // Folder is created but URL didn't save — return the URL so the caller
    // can show it / let the user paste it manually.
    return json(
      {
        ok: false,
        error: 'db_update_failed',
        url: folderUrl,
        message: 'Folder was created but we could not save the URL. Copy it from here.',
      },
      500,
    );
  }

  return json({ ok: true, url: folderUrl, folderId });
};
