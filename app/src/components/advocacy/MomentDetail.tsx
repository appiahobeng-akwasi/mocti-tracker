import { useCallback, useEffect, useState } from 'react';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PrincipalMomentEditModal } from '../admin/PrincipalMomentEditModal';
import { StatusChip } from '../ui/StatusChip';

type PrincipalMoment = Tables<'principal_moments'>;
type RecognisedDay = Tables<'recognised_days'>;

const TPS_LABELS: Record<string, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  ready: 'Ready',
  delivered: 'Delivered',
};

export function MomentDetailPage() {
  return (
    <PageShell active="advocacy">
      <MomentDetail />
    </PageShell>
  );
}

function MomentDetail() {
  const { can } = useAuth();
  const isAdmin = can.editAdvocacy();
  const [moment, setMoment] = useState<PrincipalMoment | null>(null);
  const [related, setRelated] = useState<RecognisedDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async (momentId: string) => {
    const { data, error } = await supabase
      .from('principal_moments')
      .select('*')
      .eq('id', momentId)
      .maybeSingle();
    if (error) {
      setError(error.message);
      return;
    }
    if (!data) {
      setNotFound(true);
      return;
    }
    setMoment(data);

    // Pull days within +/- 7 days of the moment date, plus any explicitly
    // linked via related_day_ids. Merge and dedupe.
    const from = format(subDays(parseISO(data.date), 7), 'yyyy-MM-dd');
    const to = format(addDays(parseISO(data.date), 7), 'yyyy-MM-dd');
    const ids = data.related_day_ids ?? [];

    const windowR = await supabase
      .from('recognised_days')
      .select('*')
      .gte('date', from)
      .lte('date', to)
      .order('date');
    if (windowR.error) {
      setError(windowR.error.message);
      return;
    }

    let linkedRows: RecognisedDay[] = [];
    if (ids.length > 0) {
      const linkedR = await supabase.from('recognised_days').select('*').in('id', ids);
      if (linkedR.error) {
        setError(linkedR.error.message);
        return;
      }
      linkedRows = linkedR.data ?? [];
    }

    const seen = new Set<string>();
    const merged: RecognisedDay[] = [];
    for (const d of [...(windowR.data ?? []), ...linkedRows]) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      merged.push(d);
    }
    merged.sort((a, b) => a.date.localeCompare(b.date));
    setRelated(merged);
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
      window.location.href = '/advocacy/calendar';
      return;
    }
    load(savedId);
  }

  if (notFound) {
    return (
      <div className="px-8 py-12">
        <p className="kicker mb-2">404</p>
        <h1 className="mb-3 text-[24px] font-extrabold text-text">Principal moment not found</h1>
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

  if (!moment) {
    return (
      <div className="px-8 py-12">
        <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />
      </div>
    );
  }

  const dateLabel =
    moment.end_date && moment.end_date !== moment.date
      ? `${format(parseISO(moment.date), 'd MMM')} – ${format(
          parseISO(moment.end_date),
          'd MMM yyyy',
        )}`
      : format(parseISO(moment.date), 'EEEE · d MMMM yyyy');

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
              {dateLabel}
            </p>
            {moment.publish_status !== 'published' && <StatusChip status={moment.publish_status} />}
          </div>
          <h1 className="mt-2 text-[34px] font-extrabold leading-tight tracking-[-0.02em] text-text">
            {moment.event_name}
          </h1>
          <p className="mt-1 text-[15px] text-text-2">{moment.principal}</p>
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

      <PrincipalMomentEditModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mode="edit"
        moment={moment}
        onSaved={handleSaved}
      />

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          {moment.notes && (
            <div className="card p-6">
              <p className="kicker mb-2">Briefing</p>
              <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-text">
                {moment.notes}
              </p>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card p-5">
            <p className="kicker mb-3">At a glance</p>
            <DetailRow label="Principal" value={moment.principal} />
            <DetailRow label="Location" value={moment.location ?? 'TBC'} muted={!moment.location} />
            <DetailRow
              label="Talking points"
              value={TPS_LABELS[moment.talking_points_status] ?? moment.talking_points_status}
            />
          </div>

          {related.length > 0 && (
            <div className="card p-5">
              <p className="kicker mb-3">Recognised days nearby</p>
              <ul className="space-y-2">
                {related.map((d) => (
                  <li key={d.id}>
                    <a
                      href={`/advocacy/day?id=${d.id}`}
                      className="block rounded-md border border-border-soft px-3 py-2.5 transition-colors hover:border-accent/40 hover:bg-surface-2"
                    >
                      <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                        {format(parseISO(d.date), 'd MMM')}
                      </p>
                      <p className="mt-0.5 text-[13px] font-medium text-text">{d.name}</p>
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
