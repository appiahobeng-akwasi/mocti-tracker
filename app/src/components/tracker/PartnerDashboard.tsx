import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { useAuth } from '../AuthGate';
import { FilterDropdown } from './FilterDropdown';
import { ManagePartnersLink } from './ManagePartnersLink';
import { PartnerEditModal } from '../admin/PartnerEditModal';
import { PartnerDetailPanel } from '../workstream/partners/PartnerDetailPanel';

type Partner = Tables<'partners'>;
type Pillar = Tables<'pillars'>;
type NetworkLink = Tables<'network_links'>;

const STATUS_BG: Record<string, string> = {
  Active: 'bg-status-on-track',
  'Needs validation': 'bg-status-at-risk',
  Potential: 'bg-status-done',
  Exploratory: 'bg-status-at-risk',
  'TA Live': 'bg-status-done',
  'TA Scoping': 'bg-status-done',
  Paused: 'bg-dim',
};

const CATEGORY_COLOURS: Record<string, string> = {
  AI: 'bg-violet-500',
  DPG: 'bg-emerald-500',
  DPI: 'bg-sky-500',
  'Youth and Jobs': 'bg-amber-500',
  Infrastructure: 'bg-pink-500',
};

const FUNDING_CATEGORIES = ['AI', 'DPG', 'DPI', 'Youth and Jobs', 'Infrastructure'] as const;

interface FilterState {
  status: Set<string>;
  funding: Set<string>;
  pillar: Set<string>;
  country: Set<string>;
}

interface MoneyFlow {
  expected: number;
  committed: number;
  received: number;
  spent: number;
}

function emptyFilters(): FilterState {
  return {
    status: new Set(),
    funding: new Set(),
    pillar: new Set(),
    country: new Set(),
  };
}

/*
  Minister-facing partner dashboard. Header KPIs across the top, then a
  grid of richer partner cards. Each card surfaces the data the minister
  asked for at a glance: who, where, when, how much, and how connected.
*/
export function PartnerDashboard() {
  const { role } = useAuth();
  const isAdmin = role === 'admin';

  const [partners, setPartners] = useState<Partner[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [partnerPillars, setPartnerPillars] = useState<Map<string, string[]>>(new Map());
  const [partnerTracks, setPartnerTracks] = useState<Map<string, string[]>>(new Map());
  const [moneyByPartner, setMoneyByPartner] = useState<Map<string, MoneyFlow>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [editing, setEditing] = useState<Partner | null>(null);
  // Drill panel: opens on any card click, for everyone (not just admins).
  // Admin can still flip to the edit modal from inside the panel.
  const [drillPartner, setDrillPartner] = useState<Partner | null>(null);

  // Wrap state changes in document.startViewTransition when available so
  // the partner-name view-transition-name (set on both the card and the
  // panel header) gets the continuity morph for free on Chrome/Edge/Safari.
  function openDrill(p: Partner) {
    if (typeof document !== 'undefined' && 'startViewTransition' in document) {
      (document as { startViewTransition: (cb: () => void) => void }).startViewTransition(() => {
        setDrillPartner(p);
      });
    } else {
      setDrillPartner(p);
    }
  }
  function closeDrill() {
    if (typeof document !== 'undefined' && 'startViewTransition' in document) {
      (document as { startViewTransition: (cb: () => void) => void }).startViewTransition(() => {
        setDrillPartner(null);
      });
    } else {
      setDrillPartner(null);
    }
  }

  const load = useCallback(async () => {
    const [partnersR, pillarsR, linksR, commitmentsR] = await Promise.all([
      supabase.from('partners').select('*').order('name'),
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('network_links')
        .select('source_id, target_id, target_type')
        .eq('source_type', 'partner')
        .in('target_type', ['pillar', 'track']),
      supabase
        .from('funding_commitments')
        .select('partner_id, amount_usd, status'),
    ]);
    if (partnersR.error || pillarsR.error || linksR.error || commitmentsR.error) {
      setError(
        partnersR.error?.message ??
          pillarsR.error?.message ??
          linksR.error?.message ??
          commitmentsR.error?.message ??
          'Unknown',
      );
      return;
    }
    const pp = new Map<string, string[]>();
    const pt = new Map<string, string[]>();
    for (const l of (linksR.data ?? []) as Pick<
      NetworkLink,
      'source_id' | 'target_id' | 'target_type'
    >[]) {
      const map = l.target_type === 'pillar' ? pp : pt;
      const arr = map.get(l.source_id) ?? [];
      arr.push(l.target_id);
      map.set(l.source_id, arr);
    }
    // Roll up commitments by partner into a money-flow summary.
    const money = new Map<string, MoneyFlow>();
    for (const c of (commitmentsR.data ?? []) as Array<{
      partner_id: string | null;
      amount_usd: number;
      status: string;
    }>) {
      if (!c.partner_id) continue;
      const m = money.get(c.partner_id) ?? {
        expected: 0,
        committed: 0,
        received: 0,
        spent: 0,
      };
      if (c.status === 'expected') m.expected += Number(c.amount_usd);
      else if (c.status === 'committed') m.committed += Number(c.amount_usd);
      else if (c.status === 'received') m.received += Number(c.amount_usd);
      else if (c.status === 'spent') m.spent += Number(c.amount_usd);
      money.set(c.partner_id, m);
    }
    setMoneyByPartner(money);
    setPartners(partnersR.data ?? []);
    setPillars(pillarsR.data ?? []);
    setPartnerPillars(pp);
    setPartnerTracks(pt);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Build a set of "connected partners" per partner (sharing any track or pillar)
  const connectedCount = useMemo(() => {
    const result = new Map<string, number>();
    // Build inverted index: for each track/pillar, which partners link to it?
    const byTarget = new Map<string, Set<string>>();
    for (const [partnerId, targets] of partnerTracks.entries()) {
      for (const t of targets) {
        const s = byTarget.get(`track:${t}`) ?? new Set();
        s.add(partnerId);
        byTarget.set(`track:${t}`, s);
      }
    }
    for (const [partnerId, targets] of partnerPillars.entries()) {
      for (const t of targets) {
        const s = byTarget.get(`pillar:${t}`) ?? new Set();
        s.add(partnerId);
        byTarget.set(`pillar:${t}`, s);
      }
    }
    for (const partner of partners) {
      const connected = new Set<string>();
      for (const t of partnerTracks.get(partner.id) ?? []) {
        for (const peer of byTarget.get(`track:${t}`) ?? []) {
          if (peer !== partner.id) connected.add(peer);
        }
      }
      for (const p of partnerPillars.get(partner.id) ?? []) {
        for (const peer of byTarget.get(`pillar:${p}`) ?? []) {
          if (peer !== partner.id) connected.add(peer);
        }
      }
      result.set(partner.id, connected.size);
    }
    return result;
  }, [partners, partnerTracks, partnerPillars]);

  const distinct = useMemo(() => {
    const statuses = new Set<string>();
    const countries = new Set<string>();
    for (const p of partners) {
      statuses.add(p.status);
      if (p.country) countries.add(p.country);
    }
    return {
      statuses: [...statuses].sort(),
      fundings: [...FUNDING_CATEGORIES],
      pillars: pillars.map((p) => p.id),
      countries: [...countries].sort(),
    };
  }, [partners, pillars]);

  const pillarLabel = useCallback(
    (id: string) => {
      const p = pillars.find((x) => x.id === id);
      return p ? `${p.num} ${p.name}` : id;
    },
    [pillars],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partners.filter((p) => {
      if (filters.status.size > 0 && !filters.status.has(p.status)) return false;
      if (filters.funding.size > 0) {
        const has = (p.focus_areas ?? []).some((f) => filters.funding.has(f));
        if (!has) return false;
      }
      if (filters.pillar.size > 0) {
        const linked = partnerPillars.get(p.id) ?? [];
        const has = linked.some((pid) => filters.pillar.has(pid));
        if (!has) return false;
      }
      if (filters.country.size > 0) {
        if (!p.country || !filters.country.has(p.country)) return false;
      }
      if (q) {
        const hay =
          `${p.name} ${(p.focus_areas ?? []).join(' ')} ${p.status} ${p.country ?? ''} ${p.location ?? ''} ${p.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [partners, filters, search, partnerPillars]);

  const stats = useMemo(() => {
    const active = visible.filter((p) => p.status === 'Active');
    const countries = new Set<string>();
    for (const p of visible) if (p.country) countries.add(p.country);
    let totalFundingUsd = 0;
    for (const p of visible) if (p.funding_size_usd) totalFundingUsd += Number(p.funding_size_usd);
    const inFlight = visible.filter((p) => {
      if (p.status !== 'Active') return false;
      if (p.project_start_date) {
        const start = parseISO(p.project_start_date);
        if (start > new Date()) return false;
      }
      if (p.project_end_date) {
        const end = parseISO(p.project_end_date);
        if (end < new Date()) return false;
      }
      return true;
    });
    return {
      total: visible.length,
      active: active.length,
      countries: countries.size,
      totalFundingUsd,
      inFlight: inFlight.length,
    };
  }, [visible]);

  const activeFilterCount =
    filters.status.size +
    filters.funding.size +
    filters.pillar.size +
    filters.country.size +
    (search.trim() ? 1 : 0);

  function clearAll() {
    setFilters(emptyFilters());
    setSearch('');
  }

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load partner dashboard: {error}
      </p>
    );
  }

  return (
    <>
      {/* KPIs */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="Partners" value={String(stats.total)} hint={`of ${partners.length} total`} />
        <StatTile label="Active" value={String(stats.active)} hint="status = Active" />
        <StatTile label="Projects in flight" value={String(stats.inFlight)} hint="active within dates" />
        <StatTile label="Countries" value={String(stats.countries)} hint="distinct locations" />
        <StatTile
          label="Funding tracked"
          value={stats.totalFundingUsd > 0 ? formatUsd(stats.totalFundingUsd) : '—'}
          hint="sum of funding_size_usd"
        />
      </div>

      {/* Filter bar */}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <SearchIcon />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, focus, location, description"
            className="w-full rounded-md border border-border bg-surface py-1.5 pl-8 pr-3 text-[13px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        <FilterDropdown
          label="Status"
          options={distinct.statuses}
          selected={filters.status}
          onChange={(s) => setFilters((f) => ({ ...f, status: s }))}
        />
        <FilterDropdown
          label="Funding"
          options={distinct.fundings}
          selected={filters.funding}
          onChange={(s) => setFilters((f) => ({ ...f, funding: s }))}
        />
        <FilterDropdown
          label="Workstream"
          options={distinct.pillars}
          selected={filters.pillar}
          onChange={(s) => setFilters((f) => ({ ...f, pillar: s }))}
          optionLabel={pillarLabel}
        />
        {distinct.countries.length > 0 && (
          <FilterDropdown
            label="Country"
            options={distinct.countries}
            selected={filters.country}
            onChange={(s) => setFilters((f) => ({ ...f, country: s }))}
          />
        )}

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearAll}
            className="kicker text-muted transition-colors hover:text-accent"
          >
            Clear all
          </button>
        )}

        <div className="ml-auto flex items-center gap-3">
          <span className="font-mono text-[11px] text-muted">
            {visible.length} of {partners.length}
          </span>
          {role === 'admin' && <ManagePartnersLink label="Edit dashboard" />}
        </div>
      </div>

      {/* Partner cards */}
      {visible.length === 0 ? (
        <div className="card px-5 py-10 text-center text-[13px] text-muted">
          No partners match the current filters.
        </div>
      ) : (
        <div className="max-h-[640px] overflow-y-auto rounded-lg border border-border bg-bg p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((p) => (
              <PartnerCard
                key={p.id}
                partner={p}
                pillars={pillars}
                pillarsLinked={partnerPillars.get(p.id) ?? []}
                connectedPartners={connectedCount.get(p.id) ?? 0}
                money={moneyByPartner.get(p.id) ?? null}
                isAdmin={isAdmin}
                onOpen={() => openDrill(p)}
                onEdit={() => setEditing(p)}
              />
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <PartnerEditModal
          open={!!editing}
          onClose={() => setEditing(null)}
          mode="edit"
          partner={editing ?? undefined}
          onSaved={load}
        />
      )}

      <PartnerDetailPanel
        partner={drillPartner}
        onClose={closeDrill}
        onEdit={isAdmin && drillPartner ? () => {
          // Hand off from drill panel to the edit modal.
          const p = drillPartner;
          closeDrill();
          setEditing(p);
        } : undefined}
      />
    </>
  );
}

// -----------------------------------------------------------------------------
// Partner card
// -----------------------------------------------------------------------------

const INTENSITY_LABEL: Record<'high' | 'medium' | 'low', string> = {
  high: 'High intensity',
  medium: 'Medium intensity',
  low: 'Low intensity',
};

const INTENSITY_DOT: Record<'high' | 'medium' | 'low', string> = {
  high: 'bg-status-on-track',
  medium: 'bg-status-at-risk',
  low: 'bg-dim',
};

function PartnerCard({
  partner,
  pillars,
  pillarsLinked,
  connectedPartners,
  money,
  isAdmin,
  onOpen,
  onEdit: _onEdit,
}: {
  partner: Partner;
  pillars: Pillar[];
  pillarsLinked: string[];
  connectedPartners: number;
  money: MoneyFlow | null;
  isAdmin: boolean;
  onOpen: () => void;
  // Admin edit is now reached via the "Edit" button inside the drill
  // panel, kept on props for callers that still pass it.
  onEdit: () => void;
}) {
  void _onEdit;
  const intensity = partner.engagement_intensity as 'high' | 'medium' | 'low' | null;
  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = !!partner.logo_url && !logoFailed;
  const initials = partner.name
    .split(/[\s/]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  const detailRows: Array<[string, string]> = [];
  detailRows.push(['Where', formatWhere(partner)]);
  detailRows.push(['Funding', formatFunding(partner)]);
  detailRows.push(['Duration', formatDuration(partner)]);
  if (partner.lead) detailRows.push(['Lead', partner.lead]);
  if (partner.contact_person) detailRows.push(['Contact', partner.contact_person]);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${partner.name} details`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      className="card flex flex-col p-3 text-left cursor-pointer transition-all hover:border-accent/40 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent/40"
    >
      {partner.risk_flag && (
        <div
          className="mb-2 flex items-start gap-1.5 rounded border border-status-blocked/30 bg-status-blocked/5 px-2 py-1.5 text-[11px] leading-snug text-status-blocked"
          title={partner.risk_flag}
        >
          <RiskIcon />
          <span className="line-clamp-2 font-medium">{partner.risk_flag}</span>
        </div>
      )}

      <div className="flex items-start gap-2.5">
        {showLogo ? (
          <img
            src={partner.logo_url!}
            alt={`${partner.name} logo`}
            onError={() => setLogoFailed(true)}
            className="h-8 w-8 shrink-0 rounded border border-border-soft bg-surface object-contain p-0.5"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border-soft bg-surface-2 font-mono text-[11px] font-bold text-text-2">
            {initials || '·'}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p
            className="line-clamp-2 text-[12.5px] font-bold leading-snug text-text"
            title={partner.name}
            style={
              {
                // Continuity transition name — matches the partner panel
                // header so browsers that support View Transitions morph
                // the name when the card is clicked.
                viewTransitionName: `partner-name-${partner.id}`,
              } as React.CSSProperties
            }
          >
            {partner.name}
            {partner.is_ta && (
              <span className="ml-1 inline-block rounded-sm bg-status-done/10 px-1 align-middle font-mono text-[9px] tracking-[0.05em] text-status-done">
                TA
              </span>
            )}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-sm px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-white ${
                STATUS_BG[partner.status] ?? 'bg-dim'
              }`}
            >
              {partner.status}
            </span>
            {intensity && (
              <span
                className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-text-2"
                title={INTENSITY_LABEL[intensity]}
              >
                <span className={`block h-1.5 w-1.5 rounded-full ${INTENSITY_DOT[intensity]}`} />
                {intensity}
              </span>
            )}
          </div>
        </div>
      </div>

      {partner.description && (
        <p className="mt-2 line-clamp-2 text-[11.5px] leading-snug text-text-2" title={partner.description}>
          {partner.description}
        </p>
      )}

      <dl className="mt-2 space-y-0.5 text-[11px]">
        {detailRows.map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dt className="w-14 shrink-0 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">
              {label}
            </dt>
            <dd className="min-w-0 flex-1 truncate text-text" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {money && (money.committed + money.received + money.spent + money.expected > 0) && (
        <MoneyFlowStrip money={money} />
      )}

      {((partner.focus_areas ?? []).length > 0 || pillarsLinked.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {(partner.focus_areas ?? []).map((cat) => (
            <span
              key={`cat:${cat}`}
              className={`rounded-sm px-1 py-px font-mono text-[9px] text-white ${
                CATEGORY_COLOURS[cat] ?? 'bg-dim'
              }`}
              title={cat}
            >
              {cat}
            </span>
          ))}
          {pillarsLinked.map((pid) => {
            const pillar = pillars.find((x) => x.id === pid);
            if (!pillar) return null;
            return (
              <span
                key={`pillar:${pid}`}
                className="inline-block rounded-sm bg-accent/10 px-1 py-px font-mono text-[9px] text-accent"
                title={pillar.name}
              >
                {pillar.num}
              </span>
            );
          })}
        </div>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border-soft pt-2 font-mono text-[9.5px] text-muted">
        <span>
          Linked to <span className="font-bold text-text">{connectedPartners}</span>
        </span>
        {partner.website && (
          <a
            href={partner.website}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-accent transition-opacity hover:opacity-80"
          >
            Visit ↗
          </a>
        )}
      </div>
    </div>
  );
}

function MoneyFlowStrip({ money }: { money: MoneyFlow }) {
  const total = money.expected + money.committed + money.received + money.spent;
  const items: Array<{ label: string; value: number; tone: string; barCls: string }> = [
    { label: 'committed', value: money.committed, tone: 'text-accent', barCls: 'bg-accent' },
    { label: 'received', value: money.received, tone: 'text-status-on-track', barCls: 'bg-status-on-track' },
    { label: 'spent', value: money.spent, tone: 'text-status-done', barCls: 'bg-status-done' },
  ];
  return (
    <div className="mt-2 rounded-md border border-border-soft bg-surface-2/40 px-2 py-1.5">
      <div className="flex items-center justify-between gap-1 font-mono text-[9px] uppercase tracking-[0.06em] text-muted">
        <span>Money flow</span>
        <span>{formatUsdCompact(total)} total</span>
      </div>
      <div className="mt-1 flex h-1 overflow-hidden rounded-full bg-border-soft">
        {items.map((i) =>
          i.value > 0 ? (
            <div
              key={i.label}
              className={i.barCls}
              style={{ width: `${(i.value / total) * 100}%` }}
              title={`${i.label}: ${formatUsdCompact(i.value)}`}
            />
          ) : null,
        )}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[9.5px]">
        {items.map((i) => (
          <span key={i.label} className={i.tone}>
            {formatUsdCompact(i.value)}{' '}
            <span className="text-muted">{i.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function formatUsdCompact(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}

function RiskIcon() {
  return (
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
      className="mt-0.5 shrink-0"
    >
      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function DetailLine({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <p className="kicker mb-0.5">{label}</p>
      <p className={`text-[12.5px] ${muted ? 'text-muted' : 'text-text'}`}>{value}</p>
    </div>
  );
}

// -----------------------------------------------------------------------------
// KPIs
// -----------------------------------------------------------------------------

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="kicker mb-1.5">{label}</p>
      <p className="text-[24px] font-extrabold leading-none tracking-[-0.02em] text-text">{value}</p>
      {hint && <p className="mt-1.5 font-mono text-[10.5px] text-muted">{hint}</p>}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Formatters
// -----------------------------------------------------------------------------

function formatWhere(p: Partner): string {
  if (p.location && p.country) return `${p.location}, ${p.country}`;
  if (p.location) return p.location;
  if (p.country) return p.country;
  return '—';
}

function formatFunding(p: Partner): string {
  if (p.funding_size_usd) return formatUsd(Number(p.funding_size_usd));
  if (p.funding_size_label) return p.funding_size_label;
  return '—';
}

function formatDuration(p: Partner): string {
  const s = p.project_start_date;
  const e = p.project_end_date;
  if (!s && !e) return '—';
  if (s && e) return `${format(parseISO(s), 'MMM yyyy')} → ${format(parseISO(e), 'MMM yyyy')}`;
  if (s) return `From ${format(parseISO(s), 'MMM yyyy')}`;
  if (e) return `Through ${format(parseISO(e), 'MMM yyyy')}`;
  return '—';
}

function formatUsd(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function SearchIcon() {
  return (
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
      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
