import { useEffect, useState } from 'react';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';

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
  const [moment, setMoment] = useState<PrincipalMoment | null>(null);
  const [related, setRelated] = useState<RecognisedDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const id = new URL(window.location.href).searchParams.get('id');
    if (!id) {
      setNotFound(true);
      return;
    }
    let cancelled = false;
    async function load(momentId: string) {
      const { data, error } = await supabase
        .from('principal_moments')
        .select('*')
        .eq('id', momentId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        setError(error.message);
        return;
      }
      if (!data) {
        setNotFound(true);
        return;
      }
      setMoment(data);

      // Related recognised days: ±7 days around the moment's start date.
      const from = format(subDays(parseISO(data.date), 7), 'yyyy-MM-dd');
      const to = format(addDays(parseISO(data.date), 7), 'yyyy-MM-dd');
      const daysR = await supabase
        .from('recognised_days')
        .select('*')
        .gte('date', from)
        .lte('date', to)
        .order('date');
      if (cancelled) return;
      setRelated(daysR.data ?? []);
    }
    load(id);
    return () => {
      cancelled = true;
    };
  }, []);

  if (notFound) {
    return (
      <div className="px-8 py-12">
        <p className="kicker mb-2">404</p>
        <h1 className="mb-3 text-[24px] font-semibold text-text">Principal moment not found</h1>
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

      <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-accent">{dateLabel}</p>
      <h1 className="mt-2 text-[34px] font-bold leading-tight tracking-[-0.02em] text-text">
        {moment.event_name}
      </h1>
      <p className="mt-1 text-[15px] text-text-2">{moment.principal}</p>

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
                      className="block rounded-md border border-border-soft px-3 py-2.5 transition-colors hover:border-accent/40 hover:bg-accent/5"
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
