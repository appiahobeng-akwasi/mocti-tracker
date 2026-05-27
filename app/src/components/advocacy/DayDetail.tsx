import { useCallback, useEffect, useState } from 'react';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import {
  alertState,
  daysRemaining,
  type AlertState,
  type LeadTimeTier,
  type ProductionStatus,
} from './leadTime';
import { AlertDot } from './LeadTimeBadge';
import { RecognisedDayEditModal } from '../admin/RecognisedDayEditModal';
import { StatusChip } from '../ui/StatusChip';

type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;

const FORMAT_LABELS: Record<string, string> = {
  short_video: 'Short video',
  info_pack: 'Info pack',
  info_bubble: 'Info bubble',
  news_card: 'News card',
};

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not started',
  in_production: 'In production',
  ready: 'Ready',
  published: 'Published',
  skipped: 'Skipped',
};

const TIER_LABELS: Record<string, string> = {
  big: 'Big',
  medium: 'Medium',
  small: 'Small',
};

const PRIORITY_LABELS: Record<string, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export function DayDetailPage() {
  return (
    <PageShell active="advocacy">
      <DayDetail />
    </PageShell>
  );
}

function DayDetail() {
  const { can } = useAuth();
  // Edits to existing recognised days are restricted to publishers of the
  // advocacy domain (p4). Proposing new rows happens from the calendar.
  const isAdmin = can.editAdvocacy();
  const [day, setDay] = useState<RecognisedDay | null>(null);
  const [related, setRelated] = useState<PrincipalMoment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async (dayId: string) => {
    const { data, error } = await supabase
      .from('recognised_days')
      .select('*')
      .eq('id', dayId)
      .maybeSingle();
    if (error) {
      setError(error.message);
      return;
    }
    if (!data) {
      setNotFound(true);
      return;
    }
    setDay(data);

    // Related principal moments within +/- 7 days.
    const from = format(subDays(parseISO(data.date), 7), 'yyyy-MM-dd');
    const to = format(addDays(parseISO(data.date), 7), 'yyyy-MM-dd');
    const momentsR = await supabase
      .from('principal_moments')
      .select('*')
      .gte('date', from)
      .lte('date', to)
      .order('date');
    setRelated(momentsR.data ?? []);
  }, []);

  useEffect(() => {
    const id = new URL(window.location.href).searchParams.get('id');
    if (!id) {
      setNotFound(true);
      return;
    }
    load(id);
  }, [load]);

  function handleSaved(savedId?: string) {
    if (!savedId) {
      // Day was deleted; bounce back to the calendar.
      window.location.href = '/advocacy/calendar';
      return;
    }
    load(savedId);
  }

  if (notFound) {
    return (
      <div className="px-8 py-12">
        <p className="kicker mb-2">404</p>
        <h1 className="mb-3 text-[24px] font-extrabold text-text">Recognised day not found</h1>
        <p className="mb-6 text-[13.5px] text-text-2">
          The id in the URL did not match any recognised day in the database.
        </p>
        <a href="/advocacy/calendar" className="kicker text-accent hover:opacity-80">
          Back to calendar →
        </a>
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-8 py-12">
        <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      </div>
    );
  }

  if (!day) {
    return (
      <div className="px-8 py-12">
        <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />
      </div>
    );
  }

  const remaining = daysRemaining(day.date);
  const remainingLabel =
    remaining === 0
      ? 'today'
      : remaining > 0
        ? `${remaining} day${remaining === 1 ? '' : 's'} away`
        : `${Math.abs(remaining)} day${Math.abs(remaining) === 1 ? '' : 's'} ago`;

  const state: AlertState = alertState({
    date: day.date,
    tier: day.lead_time_tier as LeadTimeTier,
    status: day.production_status as ProductionStatus,
  });

  return (
    <div className="px-8 py-8">
      <a
        href="/advocacy/calendar"
        className="kicker mb-3 inline-block text-muted transition-colors hover:text-accent"
      >
        ← Calendar
      </a>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-accent">
              {format(parseISO(day.date), 'EEEE · d MMMM yyyy')}
            </p>
            {day.publish_status !== 'published' && <StatusChip status={day.publish_status} />}
          </div>
          <h1 className="mt-2 text-[34px] font-extrabold leading-tight tracking-[-0.02em] text-text">
            {day.name}
          </h1>
          <p className="mt-1 font-mono text-[11px] text-muted">{remainingLabel}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="card flex items-center gap-3 px-4 py-3">
            <AlertDot state={state} />
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-2">
              {state === 'green'
                ? 'Ready'
                : state === 'amber'
                  ? 'In production'
                  : state === 'red'
                    ? 'Action needed'
                    : 'Watching'}
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2.5 text-[13.5px] font-semibold text-surface shadow-sm shadow-accent/30 transition-opacity hover:opacity-90"
            >
              <PencilIcon />
              Edit
            </button>
          )}
        </div>
      </div>

      <RecognisedDayEditModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mode="edit"
        day={day}
        onSaved={handleSaved}
      />

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <div className="card p-6">
            <p className="kicker mb-2">Why it matters</p>
            <p className="text-[14px] leading-relaxed text-text">
              {day.why_it_matters ?? 'No description on file yet.'}
            </p>
          </div>

          <div className="card p-6">
            <p className="kicker mb-2">Suggested messaging angle</p>
            {day.messaging_angle ? (
              <p className="text-[14px] leading-relaxed text-text">{day.messaging_angle}</p>
            ) : (
              <p className="text-[13.5px] italic text-muted">
                Not yet drafted. An admin can fill this in from the day editor (Step 7).
              </p>
            )}
          </div>

          <div className="card p-6">
            <p className="kicker mb-3">Recommended product formats</p>
            {(day.product_formats ?? []).length === 0 ? (
              <p className="text-[13.5px] italic text-muted">No formats selected.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(day.product_formats ?? []).map((f) => (
                  <span
                    key={f}
                    className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-[12.5px] text-text-2"
                  >
                    {FORMAT_LABELS[f] ?? f}
                  </span>
                ))}
              </div>
            )}
          </div>

          {day.notes && (
            <div className="card p-6">
              <p className="kicker mb-2">Notes</p>
              <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-text-2">
                {day.notes}
              </p>
            </div>
          )}

          {day.drive_folder_url && (
            <div className="card p-6">
              <p className="kicker mb-3">Documents</p>
              <a
                href={day.drive_folder_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2 text-[13px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 4h5l2 2.5h9a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
                </svg>
                Open Drive folder
              </a>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card p-5">
            <p className="kicker mb-3">At a glance</p>
            <DetailRow label="Lead time tier" value={TIER_LABELS[day.lead_time_tier]} />
            <DetailRow label="Priority" value={PRIORITY_LABELS[day.priority]} />
            <DetailRow
              label="Production status"
              value={STATUS_LABELS[day.production_status] ?? day.production_status}
            />
            <DetailRow label="Owner" value={day.owner ?? 'TBC'} muted={!day.owner} />
            <DetailRow label="Source" value={day.source ?? '—'} muted={!day.source} />
          </div>

          {related.length > 0 && (
            <div className="card p-5">
              <p className="kicker mb-3">Related principal moments</p>
              <ul className="space-y-2">
                {related.map((m) => (
                  <li key={m.id}>
                    <a
                      href={`/advocacy/moment?id=${m.id}`}
                      className="block rounded-md border border-border-soft px-3 py-2.5 transition-colors hover:border-accent/40 hover:bg-surface-2"
                    >
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                        {format(parseISO(m.date), 'd MMM')}
                      </p>
                      <p className="mt-0.5 text-[13px] font-medium text-text">
                        {m.principal} · {m.event_name}
                      </p>
                      {m.location && (
                        <p className="font-mono text-[11px] text-text-2">{m.location}</p>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-border-soft py-2 text-[12.5px] first:border-t-0 first:pt-0">
      <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted">
        {label}
      </span>
      <span className={`text-right leading-snug ${muted ? 'text-muted' : 'text-text'}`}>
        {value}
      </span>
    </div>
  );
}

function PencilIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  );
}
