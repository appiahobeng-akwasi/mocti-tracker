import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../AuthGate';
import type { Tables } from '../../../lib/database.types';

type Partner = Tables<'partners'>;
type Stakeholder = Tables<'partner_stakeholders'>;
type Mou = Tables<'partner_mous'>;
type Meeting = Tables<'partner_meetings'>;
type Deliverable = Tables<'partner_deliverables'>;
type Commitment = Tables<'funding_commitments'>;

type TabKey = 'overview' | 'money' | 'stakeholders' | 'mous' | 'meetings' | 'deliverables';

interface PartnerDetailPanelProps {
  partner: Partner | null;
  onClose: () => void;
  onEdit?: () => void;
}

const STAKEHOLDER_ROLE_LABELS: Record<string, string> = {
  champion: 'Champion',
  decision_maker: 'Decision-maker',
  operational: 'Operational',
  board_liaison: 'Board liaison',
  technical_lead: 'Technical lead',
  other: 'Other',
};

const MOU_STATUS_TONES: Record<string, string> = {
  draft: 'bg-surface-3 text-text-2',
  negotiating: 'bg-status-at-risk/15 text-status-at-risk',
  signed: 'bg-status-on-track/15 text-status-on-track',
  active: 'bg-accent/15 text-accent',
  expired: 'bg-status-blocked/15 text-status-blocked',
  terminated: 'bg-surface-3 text-muted',
};

const DELIVERABLE_TONES: Record<string, string> = {
  pending: 'bg-surface-3 text-text-2',
  in_progress: 'bg-accent/15 text-accent',
  completed: 'bg-status-done/15 text-status-done',
  overdue: 'bg-status-blocked/15 text-status-blocked',
  cancelled: 'bg-surface-3 text-muted',
};

/*
  Drill-in side sheet for a partner. Slides in from the right when a
  partner card is tapped; closes on backdrop click, Escape key, or the
  X button. Six tabs covering every dimension of the partner's data —
  Overview, Money flow, Stakeholders, MoUs, Meetings, Deliverables —
  so the team can drill from the dashboard into full context without a
  full-page navigation.

  Continuity transition: the partner name in the panel header carries
  view-transition-name="partner-name-{id}". When the corresponding card
  in PartnerDashboard sets the same view-transition-name (and the open
  is wrapped in document.startViewTransition), browsers that support
  the View Transitions API (Chrome 111+, Edge, Safari 18+) morph the
  name from card position to header position. Graceful no-op otherwise.
*/
export function PartnerDetailPanel({ partner, onClose, onEdit }: PartnerDetailPanelProps) {
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const [tab, setTab] = useState<TabKey>('overview');
  const [data, setData] = useState<{
    stakeholders: Stakeholder[];
    mous: Mou[];
    meetings: Meeting[];
    deliverables: Deliverable[];
    commitments: Commitment[];
  } | null>(null);

  // Lock body scroll while the panel is open.
  useEffect(() => {
    if (!partner) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [partner, onClose]);

  // Reset tab + refetch when the partner changes.
  useEffect(() => {
    if (!partner) {
      setData(null);
      return;
    }
    setTab('overview');
    let cancelled = false;
    (async () => {
      const [s, m, t, d, c] = await Promise.all([
        supabase.from('partner_stakeholders').select('*').eq('partner_id', partner.id),
        supabase.from('partner_mous').select('*').eq('partner_id', partner.id),
        supabase
          .from('partner_meetings')
          .select('*')
          .eq('partner_id', partner.id)
          .order('occurred_at', { ascending: false })
          .limit(20),
        supabase.from('partner_deliverables').select('*').eq('partner_id', partner.id),
        supabase.from('funding_commitments').select('*').eq('partner_id', partner.id),
      ]);
      if (cancelled) return;
      setData({
        stakeholders: (s.data ?? []) as Stakeholder[],
        mous: (m.data ?? []) as Mou[],
        meetings: (t.data ?? []) as Meeting[],
        deliverables: (d.data ?? []) as Deliverable[],
        commitments: (c.data ?? []) as Commitment[],
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [partner]);

  if (!partner) return null;

  const counts = data
    ? {
        stakeholders: data.stakeholders.length,
        mous: data.mous.filter((m) => m.status === 'signed' || m.status === 'active').length,
        meetings: data.meetings.length,
        deliverables: data.deliverables.filter((d) => d.status === 'pending' || d.status === 'in_progress' || d.status === 'overdue').length,
      }
    : { stakeholders: 0, mous: 0, meetings: 0, deliverables: 0 };

  return (
    <>
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close partner details"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-text/40 backdrop-blur-sm"
        style={{ animation: 'pdp-fade-in 180ms ease-out' }}
      />

      {/* Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${partner.name} details`}
        className="fixed inset-y-0 right-0 z-50 flex h-screen w-full max-w-3xl flex-col bg-surface shadow-2xl"
        style={{ animation: 'pdp-slide-in 220ms ease-out' }}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
          <div className="min-w-0">
            <p className="kicker mb-1 text-text-2">
              {partner.is_ta ? 'Technical assistance' : 'Funding partner'} ·{' '}
              <span className="text-accent">{partner.status}</span>
            </p>
            <h2
              className="truncate text-[24px] font-extrabold leading-tight tracking-[-0.01em] text-text"
              style={
                {
                  // Continuity transition target — paired with the card's
                  // matching view-transition-name in PartnerDashboard.
                  viewTransitionName: `partner-name-${partner.id}`,
                } as React.CSSProperties
              }
            >
              {partner.name}
            </h2>
            {partner.description && (
              <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-text-2">
                {partner.description}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isAdmin && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
              >
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
            >
              <CloseIcon />
            </button>
          </div>
        </header>

        {/* Tab nav */}
        <nav
          role="tablist"
          aria-label="Partner sections"
          className="flex gap-1 overflow-x-auto border-b border-border bg-surface-2 px-4 py-2"
        >
          <TabButton active={tab === 'overview'} onClick={() => setTab('overview')}>
            Overview
          </TabButton>
          <TabButton active={tab === 'money'} onClick={() => setTab('money')}>
            Money flow
          </TabButton>
          <TabButton
            active={tab === 'stakeholders'}
            onClick={() => setTab('stakeholders')}
            badge={counts.stakeholders}
          >
            Stakeholders
          </TabButton>
          <TabButton active={tab === 'mous'} onClick={() => setTab('mous')} badge={counts.mous}>
            MoUs
          </TabButton>
          <TabButton active={tab === 'meetings'} onClick={() => setTab('meetings')}>
            Meetings
          </TabButton>
          <TabButton
            active={tab === 'deliverables'}
            onClick={() => setTab('deliverables')}
            badge={counts.deliverables}
          >
            Deliverables
          </TabButton>
        </nav>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {!data ? (
            <div className="h-[200px] animate-pulse rounded-md bg-surface-2" />
          ) : tab === 'overview' ? (
            <OverviewTab partner={partner} commitments={data.commitments} />
          ) : tab === 'money' ? (
            <MoneyTab commitments={data.commitments} />
          ) : tab === 'stakeholders' ? (
            <StakeholdersTab rows={data.stakeholders} />
          ) : tab === 'mous' ? (
            <MousTab rows={data.mous} />
          ) : tab === 'meetings' ? (
            <MeetingsTab rows={data.meetings} />
          ) : (
            <DeliverablesTab rows={data.deliverables} />
          )}
        </div>

        <style>{`
          @keyframes pdp-fade-in {
            from { opacity: 0; }
            to   { opacity: 1; }
          }
          @keyframes pdp-slide-in {
            from { transform: translateX(100%); }
            to   { transform: translateX(0); }
          }
          @media (prefers-reduced-motion: reduce) {
            [data-pdp] { animation: none !important; }
          }
        `}</style>
      </aside>
    </>
  );
}

function TabButton({
  active,
  onClick,
  badge,
  children,
}: {
  active: boolean;
  onClick: () => void;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-semibold transition-colors ${
        active
          ? 'bg-accent text-white shadow-sm shadow-accent/30'
          : 'text-text-2 hover:bg-surface-3 hover:text-text'
      }`}
    >
      <span>{children}</span>
      {badge !== undefined && badge > 0 && (
        <span
          className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] ${
            active ? 'bg-white/20 text-white' : 'bg-surface-3 text-text-2'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

// --- Tabs --------------------------------------------------------------

function OverviewTab({ partner, commitments }: { partner: Partner; commitments: Commitment[] }) {
  const totals = commitments.reduce(
    (acc, c) => {
      const key = c.status as keyof typeof acc;
      if (key in acc) acc[key] += Number(c.amount_usd ?? 0);
      return acc;
    },
    { expected: 0, committed: 0, received: 0, spent: 0 },
  );
  const grandTotal = totals.expected + totals.committed + totals.received + totals.spent;

  return (
    <div className="space-y-6">
      {/* Quick facts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FactTile label="Country" value={partner.country ?? '—'} />
        <FactTile label="Location" value={partner.location ?? '—'} />
        <FactTile label="Stage" value={partner.stage ?? '—'} />
        <FactTile label="Organization type" value={partner.organization_type ?? '—'} />
        <FactTile
          label="Contact"
          value={partner.contact_person ?? '—'}
        />
        <FactTile
          label="Internal lead"
          value={partner.lead ?? '—'}
        />
      </div>

      {/* Money totals */}
      {grandTotal > 0 && (
        <section>
          <p className="kicker mb-2 text-text-2">Money on the books</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="Expected" value={formatUsdShort(totals.expected)} tone="text-text-2" />
            <Tile label="Committed" value={formatUsdShort(totals.committed)} tone="text-accent" />
            <Tile label="Received" value={formatUsdShort(totals.received)} tone="text-status-on-track" />
            <Tile label="Spent" value={formatUsdShort(totals.spent)} tone="text-status-done" />
          </div>
        </section>
      )}

      {/* Districts */}
      {partner.districts && partner.districts.length > 0 && (
        <section>
          <p className="kicker mb-2 text-text-2">Sierra Leone districts</p>
          <div className="flex flex-wrap gap-1.5">
            {partner.districts.map((d) => (
              <span
                key={d}
                className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[11px] text-accent"
              >
                {d}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Focus areas */}
      {partner.focus_areas && partner.focus_areas.length > 0 && (
        <section>
          <p className="kicker mb-2 text-text-2">Focus areas</p>
          <div className="flex flex-wrap gap-1.5">
            {partner.focus_areas.map((f) => (
              <span
                key={f}
                className="rounded-full bg-surface-2 px-3 py-1 font-mono text-[11px] text-text-2"
              >
                {f}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Notes */}
      {partner.note && (
        <section>
          <p className="kicker mb-2 text-text-2">Note</p>
          <p className="text-[13px] leading-relaxed text-text">{partner.note}</p>
        </section>
      )}

      {/* Risk flag */}
      {partner.risk_flag && (
        <section className="rounded-md border border-status-blocked/30 bg-status-blocked/5 p-4">
          <p className="kicker mb-1 text-status-blocked">Risk flag</p>
          <p className="text-[13px] text-status-blocked">{partner.risk_flag}</p>
        </section>
      )}

      {/* External links */}
      <div className="flex flex-wrap gap-2">
        {partner.drive_folder_url && (
          <a
            href={partner.drive_folder_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
          >
            Drive folder ↗
          </a>
        )}
        {partner.website && (
          <a
            href={partner.website}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
          >
            Website ↗
          </a>
        )}
      </div>
    </div>
  );
}

function MoneyTab({ commitments }: { commitments: Commitment[] }) {
  if (commitments.length === 0) {
    return <EmptyHint label="No funding tranches logged for this partner." />;
  }
  const sorted = [...commitments].sort((a, b) => {
    const ad = a.committed_date ?? a.created_at;
    const bd = b.committed_date ?? b.created_at;
    return bd.localeCompare(ad);
  });
  return (
    <ul className="space-y-2">
      {sorted.map((c) => (
        <li key={c.id} className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-text">{c.label}</p>
              <p className="font-mono text-[10.5px] text-muted">
                {c.committed_date && `committed ${format(parseISO(c.committed_date), 'd MMM yyyy')}`}
                {c.committed_date && c.received_date && ' · '}
                {c.received_date && `received ${format(parseISO(c.received_date), 'd MMM yyyy')}`}
              </p>
            </div>
            <p className="font-mono text-[14px] font-bold tabular-nums text-text">
              {formatUsdShort(Number(c.amount_usd))}
            </p>
          </div>
          <p
            className={`mt-1 inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] ${
              c.status === 'received'
                ? 'bg-status-on-track/15 text-status-on-track'
                : c.status === 'spent'
                  ? 'bg-status-done/15 text-status-done'
                  : c.status === 'committed'
                    ? 'bg-accent/15 text-accent'
                    : c.status === 'cancelled'
                      ? 'bg-status-blocked/15 text-status-blocked'
                      : 'bg-surface-3 text-text-2'
            }`}
          >
            {c.status}
          </p>
        </li>
      ))}
    </ul>
  );
}

function StakeholdersTab({ rows }: { rows: Stakeholder[] }) {
  if (rows.length === 0) {
    return <EmptyHint label="No stakeholders mapped for this partner yet." />;
  }
  const byRole = rows.reduce(
    (acc, r) => {
      (acc[r.role] ??= []).push(r);
      return acc;
    },
    {} as Record<string, Stakeholder[]>,
  );
  const order = ['champion', 'decision_maker', 'operational', 'board_liaison', 'technical_lead', 'other'];
  return (
    <div className="space-y-5">
      {order
        .filter((r) => (byRole[r]?.length ?? 0) > 0)
        .map((roleKey) => (
          <section key={roleKey}>
            <p className="kicker mb-2 text-accent">{STAKEHOLDER_ROLE_LABELS[roleKey] ?? roleKey}</p>
            <ul className="space-y-1.5">
              {byRole[roleKey].map((s) => (
                <li key={s.id} className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
                  <p className="text-[13px] font-bold text-text">{s.name}</p>
                  {(s.title || s.email || s.phone) && (
                    <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                      {[s.title, s.email, s.phone].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {s.notes && (
                    <p className="mt-1 font-mono text-[10.5px] text-text-2">{s.notes}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

function MousTab({ rows }: { rows: Mou[] }) {
  if (rows.length === 0) {
    return <EmptyHint label="No MoUs recorded for this partner." />;
  }
  const sorted = [...rows].sort((a, b) => {
    const av = a.signed_date ?? '';
    const bv = b.signed_date ?? '';
    return bv.localeCompare(av);
  });
  return (
    <ul className="space-y-3">
      {sorted.map((m) => {
        const renewal = m.renewal_date ? parseISO(m.renewal_date) : null;
        const daysToRenewal = renewal
          ? Math.ceil((renewal.getTime() - Date.now()) / 86_400_000)
          : null;
        return (
          <li key={m.id} className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[13.5px] font-bold text-text">{m.title}</p>
              <span
                className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                  MOU_STATUS_TONES[m.status] ?? 'bg-surface-3 text-text-2'
                }`}
              >
                {m.status}
              </span>
            </div>
            <p className="mt-1 font-mono text-[10.5px] text-muted">
              {m.signed_date && `signed ${format(parseISO(m.signed_date), 'd MMM yyyy')}`}
              {m.signed_date && m.end_date && ' · '}
              {m.end_date && `expires ${format(parseISO(m.end_date), 'd MMM yyyy')}`}
              {m.amount_usd != null && ` · ${formatUsdShort(Number(m.amount_usd))}`}
            </p>
            {renewal && (
              <p
                className={`mt-1 font-mono text-[10.5px] ${
                  daysToRenewal !== null && daysToRenewal < 0
                    ? 'text-status-blocked'
                    : daysToRenewal !== null && daysToRenewal <= 30
                      ? 'text-status-at-risk'
                      : 'text-text-2'
                }`}
              >
                Renewal: {format(renewal, 'd MMM yyyy')}
                {daysToRenewal !== null &&
                  ` · ${
                    daysToRenewal < 0
                      ? `${-daysToRenewal}d expired`
                      : daysToRenewal === 0
                        ? 'today'
                        : `in ${daysToRenewal}d`
                  }`}
              </p>
            )}
            {m.key_clauses && (
              <p className="mt-1.5 font-mono text-[11px] text-text-2">{m.key_clauses}</p>
            )}
            {m.document_url && (
              <a
                href={m.document_url}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-block font-mono text-[10.5px] text-accent hover:underline"
              >
                Document ↗
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function MeetingsTab({ rows }: { rows: Meeting[] }) {
  if (rows.length === 0) {
    return <EmptyHint label="No meetings logged for this partner yet." />;
  }
  return (
    <ol className="space-y-3">
      {rows.map((m) => (
        <li key={m.id} className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13px] font-bold text-text">
              <span className="kicker mr-2 text-accent">{m.kind.replace('_', ' ')}</span>
              {m.summary}
            </p>
            <p className="font-mono text-[10.5px] text-muted">
              {format(parseISO(m.occurred_at), 'd MMM yyyy · HH:mm')}
            </p>
          </div>
          {(m.attendees || m.outcomes || m.action_items) && (
            <div className="mt-1.5 space-y-0.5 font-mono text-[10.5px] text-text-2">
              {m.attendees && (
                <p>
                  <span className="text-muted">Attendees: </span>
                  {m.attendees}
                </p>
              )}
              {m.outcomes && (
                <p>
                  <span className="text-muted">Outcomes: </span>
                  {m.outcomes}
                </p>
              )}
              {m.action_items && (
                <p>
                  <span className="text-muted">Actions: </span>
                  {m.action_items}
                </p>
              )}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function DeliverablesTab({ rows }: { rows: Deliverable[] }) {
  if (rows.length === 0) {
    return <EmptyHint label="No deliverables recorded for this partner." />;
  }
  const usOwes = rows.filter((d) => d.owed_by === 'us');
  const theyOwe = rows.filter((d) => d.owed_by === 'partner');

  return (
    <div className="space-y-5">
      <DeliverableGroup heading="We owe them" rows={usOwes} />
      <DeliverableGroup heading="They owe us" rows={theyOwe} />
    </div>
  );
}

function DeliverableGroup({ heading, rows }: { heading: string; rows: Deliverable[] }) {
  if (rows.length === 0) {
    return (
      <section>
        <p className="kicker mb-2 text-text-2">{heading}</p>
        <p className="font-mono text-[10.5px] text-muted">—</p>
      </section>
    );
  }
  const sorted = [...rows].sort((a, b) => {
    const ad = a.due_date ?? '9999-99-99';
    const bd = b.due_date ?? '9999-99-99';
    return ad.localeCompare(bd);
  });
  return (
    <section>
      <p className="kicker mb-2 text-text-2">{heading}</p>
      <ul className="space-y-1.5">
        {sorted.map((d) => {
          const due = d.due_date ? parseISO(d.due_date) : null;
          const daysOut = due ? Math.ceil((due.getTime() - Date.now()) / 86_400_000) : null;
          return (
            <li key={d.id} className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[13px] font-bold text-text">{d.title}</p>
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] ${
                    DELIVERABLE_TONES[d.status] ?? 'bg-surface-3 text-text-2'
                  }`}
                >
                  {d.status.replace('_', ' ')}
                </span>
              </div>
              {d.description && (
                <p className="mt-1 font-mono text-[10.5px] text-text-2">{d.description}</p>
              )}
              {due && (
                <p
                  className={`mt-1 font-mono text-[10.5px] ${
                    daysOut !== null && daysOut < 0 && d.status !== 'completed' && d.status !== 'cancelled'
                      ? 'text-status-blocked'
                      : daysOut !== null && daysOut <= 7 && d.status !== 'completed' && d.status !== 'cancelled'
                        ? 'text-status-at-risk'
                        : 'text-text-2'
                  }`}
                >
                  Due {format(due, 'd MMM yyyy')}
                  {daysOut !== null &&
                    d.status !== 'completed' &&
                    d.status !== 'cancelled' &&
                    ` · ${
                      daysOut < 0
                        ? `${-daysOut}d overdue`
                        : daysOut === 0
                          ? 'today'
                          : `in ${daysOut}d`
                    }`}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function FactTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-3 py-2.5">
      <p className="kicker text-text-2">{label}</p>
      <p className="mt-0.5 truncate text-[12.5px] font-bold text-text">{value}</p>
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-3 py-2.5">
      <p className="kicker text-text-2">{label}</p>
      <p className={`mt-0.5 text-[15px] font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function EmptyHint({ label }: { label: string }) {
  return (
    <p className="rounded-md border border-border-soft bg-surface-2 px-4 py-8 text-center text-[13px] text-muted">
      {label}
    </p>
  );
}

function formatUsdShort(value: number): string {
  if (!value) return '$0';
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}
