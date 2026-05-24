import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';
import { DrillPanel } from '../DrillPanel';

type Spokesperson = Tables<'comms_spokespersons'>;
type Message = Tables<'comms_messages'>;
type Audience = Tables<'comms_audiences'>;
type AudienceMessage = Tables<'comms_audience_messages'>;
type Pillar = Tables<'pillars'>;

const BRIEFING_LABELS: Record<string, { label: string; tone: string }> = {
  briefed: { label: 'Briefed', tone: 'bg-status-on-track/15 text-status-on-track' },
  not_briefed: { label: 'Not briefed', tone: 'bg-status-at-risk/15 text-status-at-risk' },
  needs_refresh: { label: 'Needs refresh', tone: 'bg-status-blocked/15 text-status-blocked' },
};

/*
  Drill panel for a single spokesperson. Surfaces what they're
  briefed on, which audience × message cells they own, contact, and
  topic chips.
*/
export function SpokespersonDetailPanel({
  spokesperson,
  onClose,
  isAdmin,
}: {
  spokesperson: Spokesperson | null;
  onClose: () => void;
  isAdmin: boolean;
}) {
  const [data, setData] = useState<{
    assignments: AudienceMessage[];
    messages: Message[];
    audiences: Audience[];
    pillars: Pillar[];
  } | null>(null);

  useEffect(() => {
    if (!spokesperson) {
      setData(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const [a, m, au, p] = await Promise.all([
        supabase
          .from('comms_audience_messages')
          .select('*')
          .eq('primary_spokesperson_id', spokesperson.id),
        supabase.from('comms_messages').select('*'),
        supabase.from('comms_audiences').select('*'),
        supabase.from('pillars').select('*'),
      ]);
      if (cancelled) return;
      setData({
        assignments: (a.data ?? []) as AudienceMessage[],
        messages: (m.data ?? []) as Message[],
        audiences: (au.data ?? []) as Audience[],
        pillars: (p.data ?? []) as Pillar[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [spokesperson]);

  if (!spokesperson) return null;
  const briefing = BRIEFING_LABELS[spokesperson.briefing_status] ?? {
    label: spokesperson.briefing_status,
    tone: 'bg-surface-3 text-text-2',
  };

  return (
    <DrillPanel
      open={true}
      onClose={onClose}
      header={
        <>
          <p className="kicker mb-1 text-text-2">
            Spokesperson
            <span className="mx-2 text-muted">·</span>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${briefing.tone}`}
            >
              {briefing.label}
            </span>
          </p>
          <h2
            className="text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-text"
            style={
              {
                viewTransitionName: `spokesperson-name-${spokesperson.id}`,
              } as React.CSSProperties
            }
          >
            {spokesperson.name}
          </h2>
          {spokesperson.title && (
            <p className="mt-1 font-mono text-[11.5px] text-text-2">{spokesperson.title}</p>
          )}
        </>
      }
      headerActions={
        isAdmin ? (
          <a
            href="/admin/comms?tab=spokespersons"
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
            {/* Contact + availability */}
            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {spokesperson.contact_email && (
                <FactTile label="Email" value={spokesperson.contact_email} />
              )}
              {spokesperson.contact_phone && (
                <FactTile label="Phone" value={spokesperson.contact_phone} />
              )}
              {spokesperson.availability && (
                <div className="rounded-md border border-border-soft bg-surface-2 px-4 py-3 sm:col-span-2">
                  <p className="kicker text-text-2">Availability</p>
                  <p className="mt-0.5 text-[13px] text-text">{spokesperson.availability}</p>
                </div>
              )}
            </section>

            {/* Topics */}
            {spokesperson.topics && spokesperson.topics.length > 0 && (
              <section>
                <p className="kicker mb-2 text-text-2">Topics they can speak on</p>
                <div className="flex flex-wrap gap-1.5">
                  {spokesperson.topics.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-surface-2 px-3 py-1 font-mono text-[11px] text-text-2"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Pillars covered */}
            {spokesperson.pillar_ids && spokesperson.pillar_ids.length > 0 && (
              <section>
                <p className="kicker mb-2 text-text-2">Pillars covered</p>
                <div className="flex flex-wrap gap-1.5">
                  {spokesperson.pillar_ids.map((pid) => {
                    const pillar = data.pillars.find((p) => p.id === pid);
                    if (!pillar) return null;
                    return (
                      <span
                        key={pid}
                        className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[11px] text-accent"
                      >
                        {pillar.num} · {pillar.name}
                      </span>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Audience × message assignments */}
            <section>
              <p className="kicker mb-2 text-text-2">
                Primary on ({data.assignments.length})
              </p>
              {data.assignments.length === 0 ? (
                <p className="rounded-md border border-border-soft bg-surface-2 px-4 py-6 text-center text-[12.5px] text-muted">
                  Not yet listed as primary for any audience × message cell. Assign on{' '}
                  <a href="/admin/comms?tab=audiences" className="text-accent hover:underline">
                    /admin/comms · Audiences
                  </a>
                  .
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.assignments.map((a) => {
                    const audience = data.audiences.find((au) => au.id === a.audience_id);
                    const message = data.messages.find((m) => m.id === a.message_id);
                    if (!audience || !message) return null;
                    return (
                      <li
                        key={a.id}
                        className="rounded-md border border-border-soft bg-surface-2 px-4 py-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-[13px] font-bold text-text">{audience.name}</p>
                          <p className="font-mono text-[10.5px] text-text-2">
                            ↔ {message.title}
                          </p>
                        </div>
                        {a.framing && (
                          <p className="mt-1 line-clamp-2 font-mono text-[10.5px] text-text-2">
                            {a.framing}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Notes */}
            {spokesperson.notes && (
              <section>
                <p className="kicker mb-2 text-text-2">Notes</p>
                <p className="rounded-md border border-border-soft bg-surface-2 p-4 text-[13px] leading-relaxed text-text">
                  {spokesperson.notes}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </DrillPanel>
  );
}

function FactTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
      <p className="kicker text-text-2">{label}</p>
      <p className="mt-0.5 text-[13px] font-bold text-text">{value}</p>
    </div>
  );
}
