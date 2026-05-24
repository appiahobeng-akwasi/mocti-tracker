import { useEffect, useState, type ReactNode } from 'react';
import { differenceInDays } from 'date-fns';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import { WorkplanView } from './tracker/workplan/WorkplanView';
import { PipelineTable } from './tracker/PipelineTable';
import { PartnerSection } from './tracker/PartnerSection';
import { SectionHead } from './tracker/StatusPill';
import { UpcomingPanel } from './advocacy/UpcomingPanel';
import { useAuth } from './AuthGate';

/*
  Read-only tracker (Step 4) on the new Logistix-style light theme. Hero +
  gradient KPI pill cards up top, then the three section components fed by
  Supabase. Editing affordances are still out; they land in Step 5.
*/
export function TrackerPage() {
  return (
    <PageShell active="tracker">
      <div className="px-8 py-8">
        <AssignmentNag />
        <Hero />

        <div className="mt-8">
          <UpcomingPanel />
        </div>

        <SectionWrap id="pillars">
          <SectionHead
            kicker="01 · Workstreams"
            title="Active activities across the four workstreams"
            meta="Switch views: workstream · status · list · timeline · owner"
          />
          <WorkplanView />
        </SectionWrap>

        <SectionWrap id="pipeline">
          <SectionHead
            kicker="02 · Fundraising Pipeline"
            title="Funder engagements by sub-track"
            meta="Stages: Mapped → Engaged → Pitched → Committed → Active"
          />
          <PipelineTable />
        </SectionWrap>

        <SectionWrap id="network">
          <SectionHead
            kicker="03 · Partner Ecosystem"
            title="Who is connected to what"
            meta="65 partners across the four workstreams"
          />
          <PartnerSection />
        </SectionWrap>

        <footer className="flex flex-wrap items-center justify-between gap-3 py-6 font-mono text-[11px] text-muted">
          <span>MOCTI · TBI · Digital Delivery Tracker · v0.3</span>
          <span>Working document</span>
        </footer>
      </div>
    </PageShell>
  );
}

function SectionWrap({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-12 first:mt-0">
      {children}
    </section>
  );
}

function AssignmentNag() {
  const { workstreams } = useAuth();
  if (workstreams.length > 0) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-accent/30 bg-accent/5 px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
        </span>
        <div>
          <p className="text-[13.5px] font-bold text-text">Pick your workstreams</p>
          <p className="text-[12.5px] leading-relaxed text-text-2">
            Tell us which of the four workstreams you're on, and we'll only alert you
            about activities in those streams.
          </p>
        </div>
      </div>
      <a
        href="/account"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent px-3.5 py-2 text-[12.5px] font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
      >
        Open account
      </a>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Hero
// -----------------------------------------------------------------------------

interface KpiCounts {
  activeFunders: number;
  workstreamsInFlight: number;
  atRisk: number;
  blocked: number;
  pipelineRows: number;
  pipelineActive: number;
  pipelineEngaged: number;
  pipelineMapped: number;
}

function Hero() {
  const { session } = useAuth();
  const [kpis, setKpis] = useState<KpiCounts | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [partnersR, workstreamsR, pipelineR] = await Promise.all([
        supabase.from('partners').select('id,status').not('status', 'in', '("Paused")'),
        supabase.from('workstreams').select('id,status'),
        supabase.from('pipeline_engagements').select('id,stage'),
      ]);
      if (cancelled) return;
      const ws = workstreamsR.data ?? [];
      const pipe = pipelineR.data ?? [];
      setKpis({
        activeFunders: partnersR.data?.length ?? 0,
        workstreamsInFlight: ws.filter((w) => w.status !== 'done').length,
        atRisk: ws.filter((w) => w.status === 'at_risk').length,
        blocked: ws.filter((w) => w.status === 'blocked').length,
        pipelineRows: pipe.length,
        pipelineActive: pipe.filter((p) => p.stage === 'Active').length,
        pipelineEngaged: pipe.filter((p) => p.stage === 'Engaged').length,
        pipelineMapped: pipe.filter((p) => p.stage === 'Mapped').length,
      });
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const daysToTarget = Math.max(0, differenceInDays(new Date('2027-12-31'), new Date()));
  const firstName = (session.user.email ?? '').split('@')[0].split(/[.\-_]/)[0];
  const greetingName = firstName ? firstName.charAt(0).toUpperCase() + firstName.slice(1) : 'team';

  return (
    <div>
      <div className="flex flex-col gap-1">
        <p className="text-[14px] text-text-2">Welcome back, {greetingName},</p>
        <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">Digital Delivery Tracker</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
          One view across the four workstreams, the fundraising pipeline, and the partner
          network. Updated as the team works.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Active funders"
          value={kpis?.activeFunders}
          accent="sky"
          icon={<HandshakeIcon />}
        />
        <KpiCard
          label="Activities in flight"
          value={kpis?.workstreamsInFlight}
          accent="emerald"
          icon={<BriefcaseIcon />}
          footnote={
            kpis
              ? `${kpis.atRisk} at risk · ${kpis.blocked} blocked`
              : undefined
          }
        />
        <KpiCard
          label="Pipeline engagements"
          value={kpis?.pipelineRows}
          accent="violet"
          icon={<PipelineIcon />}
          footnote={
            kpis
              ? `${kpis.pipelineActive} active · ${kpis.pipelineEngaged} engaged · ${kpis.pipelineMapped} mapped`
              : undefined
          }
        />
        <KpiCard
          label="Days to Dec 2027"
          value={daysToTarget}
          accent="amber"
          icon={<CalendarIcon />}
          footnote="Target outcome window"
        />
      </div>
    </div>
  );
}

/*
  Low-tone KPI card. The accent colour shows up only as a small icon
  tile and a thin top-edge stripe — the rest of the card sits on the
  neutral surface so four of these in a row read as a calm dashboard
  strip, not a rainbow. Number is in primary text colour for maximum
  legibility; the label is muted mono caps.
*/
const KPI_ACCENT: Record<string, { stripe: string; tile: string; ink: string }> = {
  sky: { stripe: 'bg-sky-500', tile: 'bg-sky-500/12 text-sky-600 dark:text-sky-300', ink: 'text-sky-600 dark:text-sky-300' },
  emerald: { stripe: 'bg-emerald-500', tile: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300', ink: 'text-emerald-600 dark:text-emerald-300' },
  violet: { stripe: 'bg-violet-500', tile: 'bg-violet-500/12 text-violet-600 dark:text-violet-300', ink: 'text-violet-600 dark:text-violet-300' },
  amber: { stripe: 'bg-amber-500', tile: 'bg-amber-500/12 text-amber-600 dark:text-amber-400', ink: 'text-amber-600 dark:text-amber-400' },
};

function KpiCard({
  label,
  value,
  accent,
  icon,
  footnote,
}: {
  label: string;
  value: number | null | undefined;
  accent: keyof typeof KPI_ACCENT;
  icon: ReactNode;
  footnote?: string;
}) {
  const a = KPI_ACCENT[accent];
  return (
    <div className="card relative overflow-hidden px-5 py-4">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${a.stripe}`} aria-hidden />
      <div className="flex items-center gap-4">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${a.tile}`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className="kicker text-text-2">{label}</p>
          <p className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-text">
            {value === undefined || value === null ? '—' : value}
          </p>
          {footnote && (
            <p className="mt-1.5 font-mono text-[10px] text-text-2">{footnote}</p>
          )}
        </div>
      </div>
    </div>
  );
}

// KPI icons (Lucide-style: 24x24 viewport, 1.75 stroke, round caps + joins).

function HandshakeIcon() {
  // Users group — represents the count of active funders.
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function BriefcaseIcon() {
  // Activity / pulse — activities in flight = work with a heartbeat.
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function PipelineIcon() {
  // Funnel — pipeline stages narrowing from mapped to active.
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
  );
}

function CalendarIcon() {
  // Calendar with a clock — counting down to a target date.
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7.5" />
      <path d="M16 2v4" />
      <path d="M8 2v4" />
      <path d="M3 10h18" />
      <circle cx="17" cy="17" r="5" />
      <path d="M17 14.5v2.5l1.5 1.5" />
    </svg>
  );
}
