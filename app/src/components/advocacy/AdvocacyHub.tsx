import { useEffect, useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import { UpcomingPanel } from './UpcomingPanel';

/*
  /advocacy hub: hero + upcoming panel + CTA to the calendar. Brief 2.2.
*/
export function AdvocacyHub() {
  return (
    <PageShell active="advocacy">
      <AdvocacyContent />
    </PageShell>
  );
}

function AdvocacyContent() {
  const { session } = useAuth();
  const firstName = (session.user.email ?? '').split('@')[0].split(/[.\-_]/)[0];
  const greetingName = firstName
    ? firstName.charAt(0).toUpperCase() + firstName.slice(1)
    : 'team';

  return (
    <div className="px-8 py-8">
      <p className="text-[14px] text-text-2">Welcome back, {greetingName},</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Advocacy
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Recognised days for digital development, plus the principal speech
            moments alongside them. Plan campaigns around the dates that matter.
          </p>
        </div>
        <a
          href="/advocacy/calendar"
          className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-sm shadow-accent/30 transition-opacity hover:opacity-90"
        >
          Open calendar
          <ArrowRight />
        </a>
      </div>

      <div className="mt-8">
        <UpcomingPanel />
      </div>

      <div className="mt-10">
        <YearStats />
      </div>
    </div>
  );
}

interface Stats {
  totalDays: number;
  bigDays: number;
  highPriority: number;
  inProduction: number;
  ready: number;
}

function YearStats() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { data } = await supabase
        .from('recognised_days')
        .select('date,lead_time_tier,priority,production_status');
      if (cancelled || !data) return;
      const today = new Date();
      const forward = data.filter((d) => differenceInCalendarDays(parseISO(d.date), today) >= 0);
      setStats({
        totalDays: forward.length,
        bigDays: forward.filter((d) => d.lead_time_tier === 'big').length,
        highPriority: forward.filter((d) => d.priority === 'high').length,
        inProduction: forward.filter((d) => d.production_status === 'in_production').length,
        ready: forward.filter(
          (d) => d.production_status === 'ready' || d.production_status === 'published',
        ).length,
      });
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <StatTile label="Days ahead" value={stats?.totalDays} />
      <StatTile label="Big tier" value={stats?.bigDays} />
      <StatTile label="High priority" value={stats?.highPriority} />
      <StatTile label="In production" value={stats?.inProduction} />
      <StatTile label="Ready / published" value={stats?.ready} />
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="card px-4 py-4">
      <p className="kicker mb-1.5">{label}</p>
      <p className="text-[24px] font-bold leading-none tracking-[-0.02em] text-text">
        {value === undefined ? '—' : value}
      </p>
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
