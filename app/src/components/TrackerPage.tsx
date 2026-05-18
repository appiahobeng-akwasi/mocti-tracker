import { useEffect, useState } from 'react';
import { differenceInDays } from 'date-fns';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import { KanbanBoard } from './tracker/KanbanBoard';
import { PipelineTable } from './tracker/PipelineTable';
import { PartnerNetwork } from './tracker/PartnerNetwork';
import { SectionHead } from './tracker/StatusPill';

/*
  Read-only tracker page (Step 4). Three sections from the prototype, now
  fed by live Supabase data. Editing affordances are deliberately absent;
  they land in Step 5 behind the admin role check.
*/
export function TrackerPage() {
  return (
    <PageShell active="tracker">
      <div className="mx-auto max-w-[1320px] px-8">
        <Hero />
        <SectionWrap id="pillars">
          <SectionHead
            kicker="01 · Pillar Workplan"
            title="Active workstreams across the four pillars"
            meta="17 workstreams · weekly review"
          />
          <KanbanBoard />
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
            kicker="03 · Partner Network"
            title="Who is connected to what"
            meta="Click any node for details"
          />
          <PartnerNetwork />
        </SectionWrap>

        <Footer />
      </div>
    </PageShell>
  );
}

function SectionWrap({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="border-b border-border py-14">
      {children}
    </section>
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

  // Soft target: end of 2027 (the "Target outcome window" referenced in the prototype).
  const daysToTarget = Math.max(0, differenceInDays(new Date('2027-12-31'), new Date()));

  return (
    <div className="border-b border-border py-12">
      <h1 className="mb-3 text-[44px] font-bold leading-[1.05] tracking-[-0.025em] text-text">
        Where the work stands. <span className="font-light text-muted">Who's moving it. What's next.</span>
      </h1>
      <p className="max-w-[720px] text-[15px] leading-[1.55] text-text-2">
        One view across the four pillars, the fundraising pipeline, and the partner network.
        Updated as the team works. Built to be opened during stand-ups and shared in briefings.
      </p>

      <div className="mt-9 grid grid-cols-2 gap-px overflow-hidden rounded border border-border bg-border md:grid-cols-4">
        <Kpi
          label="Active Funders"
          value={kpis?.activeFunders ?? null}
          delta={kpis ? `${kpis.activeFunders} on the books` : undefined}
        />
        <Kpi
          label="Workstreams in Flight"
          value={kpis?.workstreamsInFlight ?? null}
          delta={
            kpis ? `${kpis.atRisk} at risk · ${kpis.blocked} blocked` : undefined
          }
          deltaTone="flat"
        />
        <Kpi
          label="Pipeline Engagements"
          value={kpis?.pipelineRows ?? null}
          delta={
            kpis
              ? `${kpis.pipelineActive} active · ${kpis.pipelineEngaged} engaged · ${kpis.pipelineMapped} mapped`
              : undefined
          }
        />
        <Kpi
          label="Days to Dec 2027"
          value={daysToTarget}
          unit="days"
          delta="Target outcome window"
          deltaTone="flat"
        />
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  unit,
  delta,
  deltaTone,
}: {
  label: string;
  value: number | null;
  unit?: string;
  delta?: string;
  deltaTone?: 'flat' | 'live';
}) {
  return (
    <div className="bg-surface px-5 py-5">
      <p className="kicker mb-3">{label}</p>
      <p className="text-[34px] font-bold leading-none tracking-[-0.02em] text-text">
        {value === null ? '—' : value}
        {unit && (
          <span className="ml-1.5 text-[14px] font-normal text-muted">{unit}</span>
        )}
      </p>
      {delta && (
        <p
          className={`mt-2.5 font-mono text-[11px] ${
            deltaTone === 'flat' ? 'text-muted' : 'text-accent'
          }`}
        >
          {delta}
        </p>
      )}
    </div>
  );
}

function Footer() {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-4 py-8 font-mono text-[11px] text-muted">
      <div>MOCTI / TBI · Digital Delivery Tracker · v0.2</div>
      <div>Working document · Step 4 of 10</div>
    </footer>
  );
}
