import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';
import { DrillPanel } from '../DrillPanel';

type Message = Tables<'comms_messages'>;
type Audience = Tables<'comms_audiences'>;
type AudienceMessage = Tables<'comms_audience_messages'>;
type Spokesperson = Tables<'comms_spokespersons'>;
type MediaMention = Tables<'comms_media_mentions'>;

const TIER_LABELS: Record<string, string> = {
  pillar_narrative: 'Pillar narrative',
  key_message: 'Key message',
  proof_point: 'Proof point',
};

const STATUS_TONES: Record<string, string> = {
  draft: 'bg-surface-3 text-text-2',
  approved: 'bg-status-on-track/15 text-status-on-track',
  retired: 'bg-surface-3 text-muted',
};

/*
  Drill panel for a single message. Shows the message body, its place
  in the hierarchy (parent narrative + child proof points), and every
  audience cell that uses this message — so the team can see at a
  glance who the message is for and who delivers it.
*/
export function MessageDetailPanel({
  message,
  onClose,
  isAdmin,
}: {
  message: Message | null;
  onClose: () => void;
  isAdmin: boolean;
}) {
  const [data, setData] = useState<{
    parent: Message | null;
    children: Message[];
    audiences: Audience[];
    assignments: AudienceMessage[];
    spokes: Spokesperson[];
    mentions: MediaMention[];
  } | null>(null);

  useEffect(() => {
    if (!message) {
      setData(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [parentR, childrenR, audR, asgR, spkR, mR] = await Promise.all([
        message.parent_id
          ? supabase.from('comms_messages').select('*').eq('id', message.parent_id).maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.from('comms_messages').select('*').eq('parent_id', message.id),
        supabase.from('comms_audiences').select('*').order('sort_order'),
        supabase.from('comms_audience_messages').select('*').eq('message_id', message.id),
        supabase.from('comms_spokespersons').select('*'),
        supabase
          .from('comms_media_mentions')
          .select('*')
          .eq('related_message_id', message.id)
          .order('published_at', { ascending: false, nullsFirst: false })
          .limit(20),
      ]);
      if (cancelled) return;
      setData({
        parent: (parentR.data as Message | null) ?? null,
        children: (childrenR.data ?? []) as Message[],
        audiences: (audR.data ?? []) as Audience[],
        assignments: (asgR.data ?? []) as AudienceMessage[],
        spokes: (spkR.data ?? []) as Spokesperson[],
        mentions: (mR.data ?? []) as MediaMention[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [message]);

  if (!message) return null;
  const tierLabel = TIER_LABELS[message.tier] ?? message.tier;

  return (
    <DrillPanel
      open={true}
      onClose={onClose}
      header={
        <>
          <p className="kicker mb-1 text-text-2">
            {tierLabel}
            <span className="mx-2 text-muted">·</span>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                STATUS_TONES[message.status] ?? 'bg-surface-3 text-text-2'
              }`}
            >
              {message.status}
            </span>
          </p>
          <h2
            className="text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-text"
            style={{ viewTransitionName: `message-title-${message.id}` } as React.CSSProperties}
          >
            {message.title}
          </h2>
          {message.approved_at && (
            <p className="mt-1 font-mono text-[10.5px] text-muted">
              Approved {format(parseISO(message.approved_at), 'd MMM yyyy')}
            </p>
          )}
        </>
      }
      headerActions={
        isAdmin ? (
          <a
            href="/admin/comms?tab=messages"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
          >
            Edit
          </a>
        ) : null
      }
    >
      <div className="px-6 py-5">
        {!data ? (
          <div className="h-[200px] animate-pulse rounded-md bg-surface-2" />
        ) : (
          <div className="space-y-6">
            {/* Full body */}
            {message.body && (
              <section>
                <p className="kicker mb-2 text-text-2">Full statement</p>
                <p className="rounded-md border border-border-soft bg-surface-2 p-4 text-[14px] leading-relaxed text-text">
                  {message.body}
                </p>
              </section>
            )}

            {/* Parent + children */}
            {(data.parent || data.children.length > 0) && (
              <section>
                <p className="kicker mb-2 text-text-2">Position in narrative</p>
                {data.parent && (
                  <div className="mb-2 rounded-md border border-border-soft bg-surface-2 px-4 py-3">
                    <p className="kicker text-accent">↑ Parent · {TIER_LABELS[data.parent.tier] ?? data.parent.tier}</p>
                    <p className="mt-0.5 text-[13px] font-bold text-text">{data.parent.title}</p>
                  </div>
                )}
                {data.children.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10.5px] text-muted">
                      ↓ {data.children.length} child {data.children.length === 1 ? 'message' : 'messages'}
                    </p>
                    {data.children.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-md border border-border-soft bg-surface-2 px-4 py-2"
                      >
                        <p className="kicker text-accent">{TIER_LABELS[c.tier] ?? c.tier}</p>
                        <p className="mt-0.5 text-[13px] font-bold text-text">{c.title}</p>
                        {c.body && (
                          <p className="mt-0.5 line-clamp-2 font-mono text-[11px] text-text-2">{c.body}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Audience assignments */}
            <section>
              <p className="kicker mb-2 text-text-2">
                Audience framings ({data.assignments.length})
              </p>
              {data.assignments.length === 0 ? (
                <p className="rounded-md border border-border-soft bg-surface-2 px-4 py-6 text-center text-[12.5px] text-muted">
                  This message isn't yet mapped to any audience. Set it up on{' '}
                  <a href="/admin/comms?tab=audiences" className="text-accent hover:underline">
                    /admin/comms · Audiences
                  </a>
                  .
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.assignments.map((a) => {
                    const audience = data.audiences.find((au) => au.id === a.audience_id);
                    const spk = a.primary_spokesperson_id
                      ? data.spokes.find((s) => s.id === a.primary_spokesperson_id)
                      : null;
                    if (!audience) return null;
                    return (
                      <li
                        key={a.id}
                        className="rounded-md border border-border-soft bg-surface-2 px-4 py-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-[13.5px] font-bold text-text">{audience.name}</p>
                          {spk && (
                            <p className="font-mono text-[11px] text-accent">
                              ✱ {spk.name}
                              {spk.title ? ` · ${spk.title}` : ''}
                            </p>
                          )}
                        </div>
                        {a.framing ? (
                          <p className="mt-1.5 text-[12.5px] leading-relaxed text-text">
                            {a.framing}
                          </p>
                        ) : (
                          <p className="mt-1.5 font-mono text-[10.5px] text-muted">No framing set.</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Media mentions */}
            <section>
              <p className="kicker mb-2 text-text-2">
                Media mentions ({data.mentions.length})
              </p>
              {data.mentions.length === 0 ? (
                <p className="rounded-md border border-border-soft bg-surface-2 px-4 py-6 text-center text-[12.5px] text-muted">
                  No media mentions tagged to this message yet.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {data.mentions.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-md border border-border-soft bg-surface-2 px-4 py-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13px] font-bold text-text">{m.headline}</p>
                        <p className="font-mono text-[10.5px] text-muted">
                          {m.published_at ? format(parseISO(m.published_at), 'd MMM yyyy') : '—'}
                        </p>
                      </div>
                      <p className="mt-0.5 font-mono text-[10.5px] text-text-2">
                        {m.outlet}
                        <span className="mx-1.5">·</span>
                        <span
                          className={
                            m.sentiment === 'positive'
                              ? 'text-status-on-track'
                              : m.sentiment === 'negative'
                                ? 'text-status-blocked'
                                : 'text-text-2'
                          }
                        >
                          {m.sentiment}
                        </span>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </DrillPanel>
  );
}
