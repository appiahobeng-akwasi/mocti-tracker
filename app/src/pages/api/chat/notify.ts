import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { rateLimitOrReject } from '../../../lib/rate-limit';
import type { Database } from '../../../lib/database.types';

/*
  POST /api/chat/notify  { "messageId": "<uuid>" }

  Fired and forgotten by lib/chat.ts after a successful message insert.
  For each recipient (the DM partner if the channel is a DM, plus every
  @-mentioned profile in `mentions[]`), check their user_email_prefs and
  send a single email via Resend.

  We deliberately keep this endpoint best-effort:
   - if the message can't be loaded we just return ok=false
   - if Resend isn't configured we silently no-op
   - we log nothing chatty (chat traffic + email volume could be high)
*/

export const prerender = false;

const MENTION_RE = /@\[([^\]]+)\]\(([0-9a-f-]{36})\)/gi;

function siteUrl(): string {
  return import.meta.env.PUBLIC_SITE_URL ?? 'http://localhost:4321';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/*
  Convert the raw body into a clean plain-text version for the email —
  mentions become "@Full Name", everything else as-is.
*/
function bodyForEmail(body: string): string {
  return body.replace(MENTION_RE, (_, name) => `@${name}`);
}

export const POST: APIRoute = async ({ request }) => {
  // Rate limit FIRST — before any auth lookups — so a hot loop of
  // unauthenticated calls also hits the throttle.
  const limited = await rateLimitOrReject(request, 'chat-notify', {
    windowSecs: 60,
    maxHits: 60, // a normal human can't type 60 messages a minute
  });
  if (limited) return limited;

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
  const caller = userResp.user;
  if (!caller) return json({ ok: false, error: 'unauthorized' }, 401);

  let body: { messageId?: string };
  try {
    body = (await request.json()) as { messageId?: string };
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400);
  }
  if (!body.messageId) return json({ ok: false, error: 'messageId required' }, 400);

  // Load message (service role — caller already verified above).
  const { data: message, error: msgErr } = await supabaseAdmin
    .from('chat_messages')
    .select('*')
    .eq('id', body.messageId)
    .maybeSingle();
  if (msgErr || !message) {
    return json({ ok: false, error: 'message not found' }, 404);
  }
  // Refuse to fan out for someone else's message — the caller must be
  // the sender, since the notify ping comes from the client immediately
  // after their own insert.
  if (message.sender_id !== caller.id) {
    return json({ ok: false, error: 'not your message' }, 403);
  }
  if (message.deleted_at) {
    return json({ ok: true, skipped: 'deleted' });
  }

  // Load channel + members + sender profile.
  const [channelR, membersR, senderR] = await Promise.all([
    supabaseAdmin.from('chat_channels').select('*').eq('id', message.channel_id).maybeSingle(),
    supabaseAdmin
      .from('chat_channel_members')
      .select('user_id')
      .eq('channel_id', message.channel_id),
    supabaseAdmin.from('profiles').select('id, email, full_name').eq('id', caller.id).maybeSingle(),
  ]);
  if (!channelR.data || !senderR.data) {
    return json({ ok: false, error: 'channel or sender missing' }, 404);
  }
  const channel = channelR.data;
  const memberIds = (membersR.data ?? []).map((m) => m.user_id);
  const sender = senderR.data;

  // Compute the recipient set:
  //   - DM: the other member of the channel
  //   - Group/all: only @-mentioned users (skip broadcast noise)
  // In all cases, never email the sender themselves.
  const recipientIds = new Set<string>();
  if (channel.kind === 'dm') {
    for (const id of memberIds) {
      if (id !== caller.id) recipientIds.add(id);
    }
  }
  for (const mid of message.mentions ?? []) {
    if (mid !== caller.id && memberIds.includes(mid)) recipientIds.add(mid);
  }
  if (recipientIds.size === 0) {
    return json({ ok: true, sent: 0, reason: 'no recipients' });
  }

  // Resolve recipients + their email prefs.
  const ids = [...recipientIds];
  const [recipR, prefsR] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, email, full_name').in('id', ids),
    supabaseAdmin
      .from('user_email_prefs')
      .select('profile_id, chat_dms_enabled, chat_mentions_enabled')
      .in('profile_id', ids),
  ]);
  const recipientProfiles = recipR.data ?? [];
  const prefsByProfile = new Map(
    (prefsR.data ?? []).map((p) => [
      p.profile_id,
      {
        chat_dms_enabled: p.chat_dms_enabled ?? true,
        chat_mentions_enabled: p.chat_mentions_enabled ?? true,
      },
    ]),
  );

  const resendKey = import.meta.env.RESEND_API_KEY;
  const fromAddress = import.meta.env.RESEND_FROM_EMAIL ?? 'onboarding@resend.dev';

  if (!resendKey) {
    return json({
      ok: true,
      dryRun: true,
      reason: 'RESEND_API_KEY not set; alerts not sent.',
      recipients: ids,
    });
  }

  const resend = new Resend(resendKey);
  const senderName = sender.full_name ?? sender.email;
  const cleanBody = bodyForEmail(message.body);
  const deepLink = `${siteUrl()}/chat`;
  const isDm = channel.kind === 'dm';

  let sentCount = 0;
  await Promise.all(
    recipientProfiles.map(async (r) => {
      if (!r.email) return;
      const prefs = prefsByProfile.get(r.id) ?? {
        chat_dms_enabled: true,
        chat_mentions_enabled: true,
      };
      // Respect prefs: DM emails gated on chat_dms_enabled; channel
      // @-mentions gated on chat_mentions_enabled.
      if (isDm ? !prefs.chat_dms_enabled : !prefs.chat_mentions_enabled) return;

      const channelLabel = channel.name ?? (isDm ? 'Direct message' : 'Channel');
      const subject = isDm
        ? `MOCTI · New message from ${senderName}`
        : `MOCTI · ${senderName} mentioned you in ${channelLabel}`;
      const html = renderHtml({
        recipientName: r.full_name ?? r.email,
        senderName,
        channelLabel,
        isDm,
        bodyText: cleanBody,
        deepLink,
      });
      const text = renderText({
        senderName,
        channelLabel,
        isDm,
        bodyText: cleanBody,
        deepLink,
      });

      const { error: sendErr } = await resend.emails.send({
        from: fromAddress,
        to: r.email,
        subject,
        html,
        text,
      });
      if (sendErr) {
        console.error('[chat notify] resend failed for', r.email, sendErr);
        return;
      }
      sentCount++;
    }),
  );

  return json({ ok: true, sent: sentCount });
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// ---------- Email template ----------

interface TemplateData {
  recipientName?: string;
  senderName: string;
  channelLabel: string;
  isDm: boolean;
  bodyText: string;
  deepLink: string;
}

function renderHtml(d: TemplateData): string {
  const kickerLabel = d.isDm ? 'Direct message' : `Mention · ${d.channelLabel}`;
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f7f7f5;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f5;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e5e4df;border-radius:12px;overflow:hidden;">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #e5e4df;">
          <p style="margin:0 0 6px;font-family:'JetBrains Mono',monospace;font-size:10.5px;letter-spacing:0.12em;text-transform:uppercase;color:#86878d;">${escapeHtml(kickerLabel)}</p>
          <h1 style="margin:0;font-size:20px;font-weight:600;letter-spacing:-0.01em;color:#18181b;">${escapeHtml(d.senderName)}</h1>
        </td></tr>

        <tr><td style="padding:24px 28px 8px;">
          <p style="margin:0;font-size:15px;line-height:1.55;white-space:pre-wrap;color:#18181b;">${escapeHtml(d.bodyText)}</p>
        </td></tr>

        <tr><td style="padding:20px 28px 28px;">
          <a href="${escapeHtml(d.deepLink)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:#18181b;color:#ffffff;text-decoration:none;font-weight:500;font-size:13.5px;">Open chat</a>
        </td></tr>

        <tr><td style="padding:14px 28px;border-top:1px solid #e5e4df;background:#f4f3ef;font-family:'JetBrains Mono',monospace;font-size:10.5px;color:#86878d;">
          You're receiving this because ${d.isDm ? 'someone sent you a direct message' : 'you were mentioned in a channel'} on MOCTI Tracker. Update preferences in /account.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function renderText(d: TemplateData): string {
  const heading = d.isDm
    ? `MOCTI · DM from ${d.senderName}`
    : `MOCTI · ${d.senderName} mentioned you in ${d.channelLabel}`;
  return [heading, '', d.bodyText, '', `Open chat: ${d.deepLink}`].join('\n');
}
