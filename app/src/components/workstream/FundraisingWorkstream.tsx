import { useEffect, useMemo, useState } from 'react';
import { addMonths, format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PipelineTable } from '../tracker/PipelineTable';
import { StatusStrip, SectionHeader, type StatusKpi } from './StatusStrip';
import { TabBar, TabPanel, readTabFromUrl } from './TabBar';
import { OutcomesRisksTab } from './OutcomesRisksTab';
import { MoneyFlowAggregator } from './fundraising/MoneyFlowAggregator';
import { CyclesAggregator } from './fundraising/CyclesAggregator';
import { ClosuresAggregator } from './fundraising/ClosuresAggregator';

type Pillar = Tables<'pillars'>;
type Engagement = Tables<'pipeline_engagements'>;
type Commitment = Tables<'funding_commitments'>;
type GrantCycle = Tables<'grant_cycles'>;
type Closure = Tables<'engagement_closures'>;

type TabKey =
  | 'pipeline'
  | 'money'
  | 'cycles'
  | 'lessons'
  | 'outcomes';

const TAB_KEYS: TabKey[] = ['pipeline', 'money', 'cycles', 'lessons', 'outcomes'];

/*
  P1 — Fundraising workstream hub. The pipeline lives at /tracker too,
  but here it sits inside a status-strip + tab-organised workflow that
  matches the other three pillars' hubs.
*/
export function FundraisingWorkstream({ pillar: _pillar }: { pillar: Pillar }) {
  void _pillar;
  const [tab, setTab] = useState<TabKey>(() => readTabFromUrl(TAB_KEYS, 'pipeline'));
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [cycles, setCycles] = useState<GrantCycle[]>([]);
  const [closures, setClosures] = useState<Closure[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [e, c, g, cl] = await Promise.all([
        supabase.from('pipeline_engagements').select('*'),
        supabase.from('funding_commitments').select('*'),
        supabase.from('grant_cycles').select('*'),
        supabase.from('engagement_closures').select('*'),
      ]);
      if (cancelled) return;
      setEngagements((e.data ?? []) as Engagement[]);
      setCommitments((c.data ?? []) as Commitment[]);
      setCycles((g.data ?? []) as GrantCycle[]);
      setClosures((cl.data ?? []) as Closure[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    // Total committed = sum of funding_commitments with status=committed|received
    const committed = commitments
      .filter((c) => c.status === 'committed' || c.status === 'received')
      .reduce((sum, c) => sum + Number(c.amount_usd ?? 0), 0);

    // Weighted forecast = sum(expected_amount × probability/100) of open engagements
    const open = engagements.filter((e) => (e.status ?? '').toLowerCase() !== 'closed');
    const weighted = open.reduce((sum, e) => {
      const amount = Number(e.expected_amount_usd ?? 0);
      const prob = Number(e.probability_pct ?? 0) / 100;
      return sum + amount * prob;
    }, 0);

    // Closing this quarter (engagements with expected_close_date in next 90d)
    const today = new Date();
    const ninety = addMonths(today, 3).toISOString().slice(0, 10);
    const todayStr = today.toISOString().slice(0, 10);
    const closingSoon = open.filter(
      (e) => e.expected_close_date && e.expected_close_date >= todayStr && e.expected_close_date <= ninety,
    ).length;

    // Cycles closing in next 60d (still-open application windows)
    const sixty = addMonths(today, 2).toISOString().slice(0, 10);
    const cyclesClosing = cycles.filter(
      (c) => c.application_close >= todayStr && c.application_close <= sixty,
    ).length;

    return {
      committed,
      weighted,
      closingSoon,
      activeEngagements: open.length,
      cyclesClosing,
    };
  }, [engagements, commitments, cycles]);

  const kpis: StatusKpi[] = [
    {
      label: 'Active engagements',
      value: stats.activeEngagements,
      tone: 'accent',
    },
    {
      label: 'Weighted forecast',
      value: formatUsdCompact(stats.weighted),
      hint: 'Σ expected × probability',
      tone: 'positive',
    },
    {
      label: 'Committed + received',
      value: formatUsdCompact(stats.committed),
      hint: 'All tranches',
      tone: 'positive',
    },
    {
      label: 'Closing this quarter',
      value: stats.closingSoon,
      hint: 'Next 90 days',
      tone: stats.closingSoon > 0 ? 'warning' : 'default',
    },
    {
      label: 'Cycles closing soon',
      value: stats.cyclesClosing,
      hint: 'Next 60 days',
      tone: stats.cyclesClosing > 0 ? 'warning' : 'default',
    },
  ];

  return (
    <div>
      <StatusStrip kpis={kpis} />
      <TabBar
        tabs={[
          { key: 'pipeline', label: 'Pipeline', badge: stats.activeEngagements },
          { key: 'money', label: 'Money flow' },
          { key: 'cycles', label: 'Grant cycles', badge: stats.cyclesClosing },
          { key: 'lessons', label: 'Lessons (closures)' },
          { key: 'outcomes', label: 'Outcomes & risks' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {!loaded ? (
        <div className="card h-[280px] animate-pulse" />
      ) : (
        <TabPanel tabKey={tab}>
          {tab === 'pipeline' && (
            <>
              <SectionHeader
                title="Funding pipeline"
                description="Every active engagement, stage-progressed and probability-weighted. Click a row to edit (admins) or drill into context."
              />
              <PipelineTable />
            </>
          )}
          {tab === 'money' && (
            <>
              <SectionHeader
                title="Money flow"
                description="Tranches across the whole partner roster — expected → committed → received → spent."
              />
              <MoneyFlowAggregator />
            </>
          )}
          {tab === 'cycles' && (
            <>
              <SectionHeader
                title="Grant cycles"
                description="Funder application windows across all partners, with open / close / decision dates. Soonest-closing first."
              />
              <CyclesAggregator />
            </>
          )}
          {tab === 'lessons' && (
            <>
              <SectionHeader
                title="Lessons learned"
                description="Win / loss / withdrawn / paused engagement closures. The learning system."
              />
              <ClosuresAggregator />
            </>
          )}
          {tab === 'outcomes' && (
            <>
              <SectionHeader
                title="Outcomes & risks"
                description="P1-specific delivery layer: quarterly targets, risk register, decisions, and weekly highlights."
              />
              <OutcomesRisksTab pillarId="p1" />
            </>
          )}
        </TabPanel>
      )}
    </div>
  );
}

function formatUsdCompact(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}
