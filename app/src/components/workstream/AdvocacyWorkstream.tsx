import { useEffect, useMemo, useState } from 'react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { StatusStrip, SectionHeader, type StatusKpi } from './StatusStrip';
import { TabBar, TabPanel, readTabFromUrl } from './TabBar';
import { OutcomesRisksTab } from './OutcomesRisksTab';

type Pillar = Tables<'pillars'>;
type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;

type TabKey = 'days' | 'moments' | 'calendar' | 'outcomes';
const TAB_KEYS: TabKey[] = ['days', 'moments', 'calendar', 'outcomes'];

const TIER_LABELS: Record<string, { label: string; tone: string }> = {
  big: { label: '●●● Big', tone: 'text-status-blocked' },
  medium: { label: '●● Medium', tone: 'text-status-at-risk' },
  small: { label: '● Small', tone: 'text-text-2' },
};

const PRODUCTION_TONES: Record<string, string> = {
  not_started: 'bg-surface-3 text-text-2',
  in_production: 'bg-status-at-risk/15 text-status-at-risk',
  ready: 'bg-status-on-track/15 text-status-on-track',
  published: 'bg-accent/15 text-accent',
  skipped: 'bg-surface-3 text-muted',
};

/*
  P4 — Advocacy workstream hub. Recognised days and principal moments
  are the two timelines this pillar plans against; the calendar tab
  routes straight to the existing /calendar surface. Status strip
  surfaces the headline counts for the next 30 days.
*/
export function AdvocacyWorkstream({ pillar: _pillar }: { pillar: Pillar }) {
  void _pillar;
  const [tab, setTab] = useState<TabKey>(() => readTabFromUrl(TAB_KEYS, 'days'));
  const [days, setDays] = useState<RecognisedDay[]>([]);
  const [moments, setMoments] = useState<PrincipalMoment[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [d, m] = await Promise.all([
        supabase.from('recognised_days').select('*').order('date'),
        supabase.from('principal_moments').select('*').order('date'),
      ]);
      if (cancelled) return;
      setDays((d.data ?? []) as RecognisedDay[]);
      setMoments((m.data ?? []) as PrincipalMoment[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    const today = new Date();
    const forwardDays = days.filter(
      (d) => differenceInCalendarDays(parseISO(d.date), today) >= 0,
    );
    const next30 = forwardDays.filter(
      (d) => differenceInCalendarDays(parseISO(d.date), today) <= 30,
    );
    return {
      ahead: forwardDays.length,
      next30: next30.length,
      big: forwardDays.filter((d) => d.lead_time_tier === 'big').length,
      inProduction: forwardDays.filter((d) => d.production_status === 'in_production').length,
      ready: forwardDays.filter(
        (d) => d.production_status === 'ready' || d.production_status === 'published',
      ).length,
      momentsAhead: moments.filter(
        (m) => differenceInCalendarDays(parseISO(m.date), today) >= 0,
      ).length,
    };
  }, [days, moments]);

  const kpis: StatusKpi[] = [
    { label: 'Days ahead', value: stats.ahead, hint: `${stats.next30} in next 30d`, tone: 'accent' },
    { label: 'Big-tier days', value: stats.big, hint: 'High visibility', tone: stats.big > 0 ? 'warning' : 'default' },
    {
      label: 'In production',
      value: stats.inProduction,
      tone: stats.inProduction > 0 ? 'warning' : 'default',
    },
    {
      label: 'Ready / published',
      value: stats.ready,
      tone: 'positive',
    },
    {
      label: 'Principal moments',
      value: stats.momentsAhead,
      hint: 'Upcoming',
    },
  ];

  return (
    <div>
      <StatusStrip kpis={kpis} />
      <TabBar
        tabs={[
          { key: 'days', label: 'Recognised days', badge: stats.next30 },
          { key: 'moments', label: 'Principal moments', badge: stats.momentsAhead },
          { key: 'calendar', label: 'Calendar' },
          { key: 'outcomes', label: 'Outcomes & risks' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {!loaded ? (
        <div className="card h-[280px] animate-pulse" />
      ) : (
        <TabPanel tabKey={tab}>
          {tab === 'days' && (
            <>
              <SectionHeader
                title="Recognised days"
                description="UN, ITU, AU, and national observance days the ministry plans around. Sorted by date, with production status."
              />
              <DaysView days={days} />
            </>
          )}
          {tab === 'moments' && (
            <>
              <SectionHeader
                title="Principal moments"
                description="High-stakes speeches and appearances by the Minister, DM, and other principals. Talking-points status shown."
              />
              <MomentsView moments={moments} />
            </>
          )}
          {tab === 'calendar' && <CalendarCTA />}
          {tab === 'outcomes' && (
            <>
              <SectionHeader
                title="Outcomes & risks"
                description="P4-specific delivery layer: quarterly targets, risk register, decisions, and weekly highlights."
              />
              <OutcomesRisksTab pillarId="p4" />
            </>
          )}
        </TabPanel>
      )}
    </div>
  );
}

function DaysView({ days }: { days: RecognisedDay[] }) {
  const today = new Date();
  const ahead = days.filter((d) => differenceInCalendarDays(parseISO(d.date), today) >= 0);

  if (ahead.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No recognised days ahead.</p>;
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[860px]">
          <div className="grid grid-cols-[120px_2fr_120px_140px_140px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <div>Date</div>
            <div>Name</div>
            <div>Tier</div>
            <div>Production</div>
            <div>Owner</div>
          </div>
          {ahead.map((d) => {
            const date = parseISO(d.date);
            const daysOut = differenceInCalendarDays(date, today);
            const tier = TIER_LABELS[d.lead_time_tier] ?? { label: d.lead_time_tier, tone: 'text-text-2' };
            return (
              <a
                key={d.id}
                href={`/advocacy/day?id=${d.id}`}
                className="grid grid-cols-[120px_2fr_120px_140px_140px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0 transition-colors hover:bg-surface-2"
              >
                <div>
                  <p className="font-mono text-[10.5px] text-text-2">
                    {format(date, 'd MMM yyyy')}
                  </p>
                  <p className="font-mono text-[10.5px] text-muted">
                    {daysOut === 0 ? 'today' : daysOut === 1 ? 'tomorrow' : `in ${daysOut}d`}
                  </p>
                </div>
                <p className="truncate text-[13px] font-bold text-text">{d.name}</p>
                <p className={`font-mono text-[11px] ${tier.tone}`}>{tier.label}</p>
                <span
                  className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                    PRODUCTION_TONES[d.production_status] ?? 'bg-surface-3 text-text-2'
                  }`}
                >
                  {d.production_status.replace('_', ' ')}
                </span>
                <p className="truncate font-mono text-[11px] text-text-2">{d.owner ?? '—'}</p>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MomentsView({ moments }: { moments: PrincipalMoment[] }) {
  const today = new Date();
  const ahead = moments.filter(
    (m) => differenceInCalendarDays(parseISO(m.date), today) >= 0,
  );

  if (ahead.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No principal moments ahead.</p>;
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          <div className="grid grid-cols-[140px_1.6fr_1.4fr_1fr_140px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <div>Date</div>
            <div>Event</div>
            <div>Principal</div>
            <div>Location</div>
            <div>Talking points</div>
          </div>
          {ahead.map((m) => {
            const date = parseISO(m.date);
            const daysOut = differenceInCalendarDays(date, today);
            return (
              <a
                key={m.id}
                href={`/advocacy/moment?id=${m.id}`}
                className="grid grid-cols-[140px_1.6fr_1.4fr_1fr_140px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0 transition-colors hover:bg-surface-2"
              >
                <div>
                  <p className="font-mono text-[10.5px] text-text-2">{format(date, 'd MMM yyyy')}</p>
                  <p className="font-mono text-[10.5px] text-muted">
                    {daysOut === 0 ? 'today' : daysOut === 1 ? 'tomorrow' : `in ${daysOut}d`}
                  </p>
                </div>
                <p className="truncate text-[13px] font-bold text-text">{m.event_name}</p>
                <p className="truncate font-mono text-[11.5px] text-text-2">{m.principal}</p>
                <p className="truncate font-mono text-[11px] text-text-2">{m.location ?? '—'}</p>
                <span
                  className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                    m.talking_points_status === 'ready' || m.talking_points_status === 'published'
                      ? 'bg-status-on-track/15 text-status-on-track'
                      : m.talking_points_status === 'in_production'
                        ? 'bg-status-at-risk/15 text-status-at-risk'
                        : 'bg-surface-3 text-text-2'
                  }`}
                >
                  {m.talking_points_status.replace('_', ' ')}
                </span>
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CalendarCTA() {
  return (
    <div className="card flex flex-col items-center justify-center px-8 py-12 text-center">
      <p className="kicker mb-2 text-accent">Unified surface</p>
      <h3 className="text-[20px] font-bold text-text">The full calendar lives at /calendar</h3>
      <p className="mt-2 max-w-md text-[13px] text-text-2">
        Days, moments, activity due-dates, and grant cycles in one calendar. Four
        views: Calendar / List / Gantt / Tasks, with a free-text search.
      </p>
      <a
        href="/calendar"
        className="mt-5 inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-sm shadow-accent/30 transition-opacity hover:opacity-90"
      >
        Open calendar
        <ArrowRight />
      </a>
    </div>
  );
}

function ArrowRight() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
