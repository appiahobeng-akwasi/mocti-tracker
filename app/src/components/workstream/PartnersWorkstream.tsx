import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PartnerDashboard } from '../tracker/PartnerDashboard';
import { PartnerDirectory } from '../tracker/PartnerDirectory';
import { PartnerCoverage } from '../tracker/PartnerCoverage';
import { PartnerNetwork } from '../tracker/PartnerNetwork';
import { StatusStrip, SectionHeader, type StatusKpi } from './StatusStrip';
import { TabBar, TabPanel, readTabFromUrl } from './TabBar';
import { MoUsAggregator } from './partners/MoUsAggregator';
import { EngagementAggregator } from './partners/EngagementAggregator';
import { DeliverablesAggregator } from './partners/DeliverablesAggregator';
import { OutcomesRisksTab } from './OutcomesRisksTab';

type Pillar = Tables<'pillars'>;

type TabKey =
  | 'dashboard'
  | 'directory'
  | 'coverage'
  | 'network'
  | 'mous'
  | 'engagement'
  | 'deliverables'
  | 'outcomes';

const TAB_KEYS: TabKey[] = [
  'dashboard',
  'directory',
  'coverage',
  'network',
  'mous',
  'engagement',
  'deliverables',
  'outcomes',
];

/*
  P2 — Partner coordination workstream hub. Top: status strip showing
  the four headline counts. Below: 7 tabs organising the workflow from
  "who we work with" (Dashboard/Directory/Coverage/Network) through
  "the agreements we have" (MoUs) into "the ongoing operation"
  (Engagement, Deliverables).

  Each tab embeds an existing component where one exists; the three
  cross-partner aggregators (MoUs, Engagement, Deliverables) are new
  here, surfacing data that's currently only reachable through each
  partner's edit modal.
*/
export function PartnersWorkstream({ pillar: _pillar }: { pillar: Pillar }) {
  void _pillar;
  const [tab, setTab] = useState<TabKey>(() => readTabFromUrl(TAB_KEYS, 'dashboard'));
  const [counts, setCounts] = useState({
    partners: 0,
    mous: 0,
    districts: 0,
    overdue: 0,
    contacts: 0,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [partnersR, mousR, stakeholdersR, deliverablesR] = await Promise.all([
        supabase.from('partners').select('id, status, districts'),
        supabase.from('partner_mous').select('id, status').in('status', ['signed', 'active']),
        supabase.from('partner_stakeholders').select('id'),
        supabase
          .from('partner_deliverables')
          .select('id, status, due_date')
          .in('status', ['pending', 'in_progress', 'overdue']),
      ]);
      if (cancelled) return;
      const partners = partnersR.data ?? [];
      const activePartners = partners.filter(
        (p: { status: string | null }) =>
          (p.status ?? '').toLowerCase() !== 'paused',
      ).length;
      const districtSet = new Set<string>();
      for (const p of partners) {
        for (const d of (p as { districts: string[] | null }).districts ?? []) {
          districtSet.add(d);
        }
      }
      const today = new Date().toISOString().slice(0, 10);
      const overdue = (deliverablesR.data ?? []).filter(
        (d: { status: string; due_date: string | null }) =>
          d.status !== 'completed' && d.due_date && d.due_date < today,
      ).length;
      setCounts({
        partners: activePartners,
        mous: mousR.data?.length ?? 0,
        districts: districtSet.size,
        overdue,
        contacts: stakeholdersR.data?.length ?? 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const kpis: StatusKpi[] = [
    { label: 'Active partners', value: counts.partners, tone: 'accent' },
    {
      label: 'Active MoUs',
      value: counts.mous,
      hint: 'Signed or active',
      tone: 'positive',
    },
    {
      label: 'Districts covered',
      value: `${counts.districts} / 16`,
      tone: counts.districts >= 13 ? 'positive' : 'warning',
    },
    {
      label: 'Stakeholders mapped',
      value: counts.contacts,
    },
    {
      label: 'Overdue deliverables',
      value: counts.overdue,
      tone: counts.overdue > 0 ? 'blocked' : 'positive',
    },
  ];

  return (
    <div>
      <StatusStrip kpis={kpis} />
      <TabBar
        tabs={[
          { key: 'dashboard', label: 'Dashboard' },
          { key: 'directory', label: 'Directory', badge: counts.partners },
          { key: 'coverage', label: 'Coverage' },
          { key: 'network', label: 'Network' },
          { key: 'mous', label: 'MoUs', badge: counts.mous },
          { key: 'engagement', label: 'Engagement log' },
          { key: 'deliverables', label: 'Deliverables', badge: counts.overdue },
          { key: 'outcomes', label: 'Outcomes & risks' },
        ]}
        active={tab}
        onChange={setTab}
      />

      <TabPanel tabKey={tab}>
        {tab === 'dashboard' && (
          <>
            <SectionHeader
              title="Minister-facing dashboard"
              description="Active partners with funding flow, geography, and engagement status. Tap a card to drill into the partner."
            />
            <PartnerDashboard />
          </>
        )}
        {tab === 'directory' && (
          <>
            <SectionHeader
              title="Partner directory"
              description="Filterable, sortable register of every partner with funding, pillar, and contact details."
            />
            <PartnerDirectory />
          </>
        )}
        {tab === 'coverage' && (
          <>
            <SectionHeader
              title="Geographic coverage"
              description="Sierra Leone district heatmap. Click a tile to see which partners cover that district."
            />
            <PartnerCoverage />
          </>
        )}
        {tab === 'network' && (
          <>
            <SectionHeader
              title="Partner network"
              description="D3 force-directed graph of partners and the themes connecting them."
            />
            <PartnerNetwork />
          </>
        )}
        {tab === 'mous' && (
          <>
            <SectionHeader
              title="MoUs & agreements"
              description="Cross-partner view of every Memorandum of Understanding — lifecycle, renewal dates, document links."
            />
            <MoUsAggregator />
          </>
        )}
        {tab === 'engagement' && (
          <>
            <SectionHeader
              title="Engagement log"
              description="Every meeting, call, email, workshop, and site visit across the partner roster, latest first."
            />
            <EngagementAggregator />
          </>
        )}
        {tab === 'deliverables' && (
          <>
            <SectionHeader
              title="Bidirectional deliverables"
              description="What we owe partners and what they owe us, sorted by due date."
            />
            <DeliverablesAggregator />
          </>
        )}
        {tab === 'outcomes' && (
          <>
            <SectionHeader
              title="Outcomes & risks"
              description="P2-specific delivery layer: quarterly targets, risk register, decisions, and weekly highlights."
            />
            <OutcomesRisksTab pillarId="p2" />
          </>
        )}
      </TabPanel>
    </div>
  );
}
