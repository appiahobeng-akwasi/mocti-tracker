import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../AuthGate';
import type { Tables } from '../../lib/database.types';
import { StatusStrip, SectionHeader, type StatusKpi } from './StatusStrip';
import { TabBar, TabPanel, readTabFromUrl } from './TabBar';
import { OutcomesRisksTab } from './OutcomesRisksTab';
import { withViewTransition } from './DrillPanel';
import { MessageDetailPanel } from './comms/MessageDetailPanel';
import { SpokespersonDetailPanel } from './comms/SpokespersonDetailPanel';
import { PressContactDetailPanel } from './comms/PressContactDetailPanel';

type Pillar = Tables<'pillars'>;
type Message = Tables<'comms_messages'>;
type Spokesperson = Tables<'comms_spokespersons'>;
type PressContact = Tables<'comms_press_contacts'>;
type Asset = Tables<'comms_assets'>;
type Audience = Tables<'comms_audiences'>;
type AudienceMessage = Tables<'comms_audience_messages'>;
type MediaMention = Tables<'comms_media_mentions'>;
type ReachKpi = Tables<'comms_reach_kpis'>;

type TabKey =
  | 'messages'
  | 'spokespersons'
  | 'matrix'
  | 'assets'
  | 'press'
  | 'monitoring'
  | 'outcomes';

const TAB_KEYS: TabKey[] = [
  'messages',
  'spokespersons',
  'matrix',
  'assets',
  'press',
  'monitoring',
  'outcomes',
];

const STATUS_TONES: Record<string, string> = {
  draft: 'bg-surface-3 text-text-2',
  approved: 'bg-status-on-track/15 text-status-on-track',
  retired: 'bg-surface-3 text-muted',
  review: 'bg-status-at-risk/15 text-status-at-risk',
};

/*
  P3 — Strategic comms workstream hub. Read-only mirror of the admin
  /admin/comms surface, presented as a workstream-organised set of tabs
  with a status-at-a-glance strip on top. Editing still happens at
  /admin/comms; this is the team's daily reference view.
*/
export function CommsWorkstream({ pillar: _pillar }: { pillar: Pillar }) {
  void _pillar;
  const { role } = useAuth();
  const isAdmin = role === 'admin';
  const [tab, setTab] = useState<TabKey>(() => readTabFromUrl(TAB_KEYS, 'messages'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [spokes, setSpokes] = useState<Spokesperson[]>([]);
  const [press, setPress] = useState<PressContact[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [matrix, setMatrix] = useState<AudienceMessage[]>([]);
  const [mentions, setMentions] = useState<MediaMention[]>([]);
  const [kpis, setKpis] = useState<ReachKpi[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Drill panels — only one open at a time.
  const [drillMessage, setDrillMessage] = useState<Message | null>(null);
  const [drillSpokesperson, setDrillSpokesperson] = useState<Spokesperson | null>(null);
  const [drillPressContact, setDrillPressContact] = useState<PressContact | null>(null);
  const openMessage = withViewTransition((m: Message) => setDrillMessage(m));
  const closeMessage = withViewTransition(() => setDrillMessage(null));
  const openSpokesperson = withViewTransition((s: Spokesperson) => setDrillSpokesperson(s));
  const closeSpokesperson = withViewTransition(() => setDrillSpokesperson(null));
  const openPress = withViewTransition((p: PressContact) => setDrillPressContact(p));
  const closePress = withViewTransition(() => setDrillPressContact(null));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [m, s, p, a, au, am, me, k] = await Promise.all([
        supabase.from('comms_messages').select('*').order('tier').order('created_at'),
        supabase.from('comms_spokespersons').select('*').order('name'),
        supabase
          .from('comms_press_contacts')
          .select('*')
          .order('last_contacted_at', { ascending: false, nullsFirst: false }),
        supabase.from('comms_assets').select('*').order('status').order('title'),
        supabase.from('comms_audiences').select('*').order('sort_order'),
        supabase.from('comms_audience_messages').select('*'),
        supabase
          .from('comms_media_mentions')
          .select('*')
          .order('published_at', { ascending: false, nullsFirst: false })
          .limit(50),
        supabase
          .from('comms_reach_kpis')
          .select('*')
          .order('quarter', { ascending: false })
          .order('metric'),
      ]);
      if (cancelled) return;
      setMessages((m.data ?? []) as Message[]);
      setSpokes((s.data ?? []) as Spokesperson[]);
      setPress((p.data ?? []) as PressContact[]);
      setAssets((a.data ?? []) as Asset[]);
      setAudiences((au.data ?? []) as Audience[]);
      setMatrix((am.data ?? []) as AudienceMessage[]);
      setMentions((me.data ?? []) as MediaMention[]);
      setKpis((k.data ?? []) as ReachKpi[]);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const approvedMessages = messages.filter((m) => m.status === 'approved').length;
  const briefedSpokes = spokes.filter((s) => s.briefing_status === 'briefed').length;
  const thisQuarterMentions = useMemo(() => {
    const q = currentQuarter();
    return mentions.filter((m) => {
      if (!m.published_at) return false;
      return quarterOf(m.published_at) === q;
    }).length;
  }, [mentions]);
  const matrixCoverage = audiences.length > 0 && messages.filter((m) => m.tier === 'key_message' && m.status === 'approved').length > 0
    ? Math.round(
        (matrix.length /
          (audiences.length * messages.filter((m) => m.tier === 'key_message' && m.status === 'approved').length)) *
          100,
      )
    : 0;

  const kpisStrip: StatusKpi[] = [
    { label: 'Approved messages', value: approvedMessages, tone: 'accent' },
    { label: 'Briefed spokespersons', value: briefedSpokes, hint: `${spokes.length} total`, tone: 'positive' },
    {
      label: 'Press contacts',
      value: press.length,
      hint: press.length > 0 ? 'In CRM' : undefined,
    },
    {
      label: 'Mentions this quarter',
      value: thisQuarterMentions,
      tone: thisQuarterMentions > 0 ? 'accent' : 'default',
    },
    {
      label: 'Audience matrix',
      value: `${matrixCoverage}%`,
      hint: 'Cells assigned',
      tone: matrixCoverage > 75 ? 'positive' : matrixCoverage > 40 ? 'warning' : 'blocked',
    },
  ];

  return (
    <div>
      <StatusStrip kpis={kpisStrip} />

      {isAdmin && (
        <a
          href="/admin/comms"
          className="mb-4 inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
        >
          Edit at /admin/comms
          <ExternalIcon />
        </a>
      )}

      <TabBar
        tabs={[
          { key: 'messages', label: 'Messages', badge: approvedMessages },
          { key: 'spokespersons', label: 'Spokespersons', badge: spokes.length },
          { key: 'matrix', label: 'Audience matrix' },
          { key: 'assets', label: 'Assets', badge: assets.length },
          { key: 'press', label: 'Press CRM', badge: press.length },
          { key: 'monitoring', label: 'Monitoring' },
          { key: 'outcomes', label: 'Outcomes & risks' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {!loaded ? (
        <div className="card h-[280px] animate-pulse" />
      ) : (
        <TabPanel tabKey={tab}>
          {tab === 'messages' && (
            <>
              <SectionHeader
                title="Narrative hierarchy"
                description="Pillar narrative → key message → proof point. Click any message to drill into its audience framings, parent narrative, and tagged media mentions."
              />
              <MessagesView messages={messages} onOpen={openMessage} />
            </>
          )}
          {tab === 'spokespersons' && (
            <>
              <SectionHeader
                title="Spokesperson register"
                description="Who can speak on what. Click a card to see their audience × message assignments and contact."
              />
              <SpokespersonsView rows={spokes} pillars={[]} onOpen={openSpokesperson} />
            </>
          )}
          {tab === 'matrix' && (
            <>
              <SectionHeader
                title="Audience × message matrix"
                description="How each approved key message is framed for each stakeholder group and who delivers it."
              />
              <MatrixView audiences={audiences} messages={messages} matrix={matrix} spokes={spokes} />
            </>
          )}
          {tab === 'assets' && (
            <>
              <SectionHeader
                title="Asset library"
                description="Decks, talking points, factsheets, Q&As, videos. Status, version, and Drive links."
              />
              <AssetsView rows={assets} />
            </>
          )}
          {tab === 'press' && (
            <>
              <SectionHeader
                title="Press CRM"
                description="Journalists and outlets we work with. Click a row to see notes, next action, and contact."
              />
              <PressView rows={press} onOpen={openPress} />
            </>
          )}
          {tab === 'monitoring' && (
            <>
              <SectionHeader
                title="Media monitoring + reach KPIs"
                description="Earned-media log and quarterly snapshots of the metrics we report on."
              />
              <MonitoringView mentions={mentions} kpis={kpis} />
            </>
          )}
          {tab === 'outcomes' && (
            <>
              <SectionHeader
                title="Outcomes & risks"
                description="P3-specific delivery layer: quarterly targets, risk register, decisions, and weekly highlights."
              />
              <OutcomesRisksTab pillarId="p3" />
            </>
          )}
        </TabPanel>
      )}

      <MessageDetailPanel
        message={drillMessage}
        onClose={closeMessage}
        isAdmin={isAdmin}
      />
      <SpokespersonDetailPanel
        spokesperson={drillSpokesperson}
        onClose={closeSpokesperson}
        isAdmin={isAdmin}
      />
      <PressContactDetailPanel
        contact={drillPressContact}
        onClose={closePress}
        isAdmin={isAdmin}
      />
    </div>
  );
}

// --- Tab views (read-only) ---------------------------------------------

function MessagesView({
  messages,
  onOpen,
}: {
  messages: Message[];
  onOpen: (m: Message) => void;
}) {
  if (messages.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No messages drafted yet.</p>;
  }
  const narratives = messages.filter((m) => m.tier === 'pillar_narrative');
  const keys = messages.filter((m) => m.tier === 'key_message');
  const proofs = messages.filter((m) => m.tier === 'proof_point');
  return (
    <div className="card divide-y divide-border-soft overflow-hidden">
      {narratives.map((n) => (
        <div key={n.id} className="px-5 py-3">
          <MessageRow row={n} onOpen={() => onOpen(n)} />
          {keys
            .filter((k) => k.parent_id === n.id)
            .map((k) => (
              <div key={k.id} className="mt-3" style={{ paddingLeft: 20 }}>
                <MessageRow row={k} onOpen={() => onOpen(k)} />
                {proofs
                  .filter((p) => p.parent_id === k.id)
                  .map((p) => (
                    <div key={p.id} className="mt-2" style={{ paddingLeft: 20 }}>
                      <MessageRow row={p} onOpen={() => onOpen(p)} />
                    </div>
                  ))}
              </div>
            ))}
        </div>
      ))}
      {narratives.length === 0 && (
        <div className="px-5 py-3">
          {keys.map((k) => (
            <MessageRow key={k.id} row={k} onOpen={() => onOpen(k)} />
          ))}
        </div>
      )}
    </div>
  );
}

function MessageRow({ row, onOpen }: { row: Message; onOpen: () => void }) {
  const tierLabel =
    row.tier === 'pillar_narrative'
      ? 'Pillar narrative'
      : row.tier === 'key_message'
        ? 'Key message'
        : 'Proof point';
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      className="-mx-2 cursor-pointer rounded-md px-2 py-1.5 transition-colors hover:bg-surface-2 focus:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/30"
      aria-label={`Open ${row.title}`}
    >
      <div className="flex items-center gap-2">
        <span className="kicker text-accent">{tierLabel}</span>
        <span
          className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
            STATUS_TONES[row.status] ?? 'bg-surface-3 text-text-2'
          }`}
        >
          {row.status}
        </span>
      </div>
      <p
        className="mt-1 text-[13.5px] font-bold text-text"
        style={{ viewTransitionName: `message-title-${row.id}` } as React.CSSProperties}
      >
        {row.title}
      </p>
      {row.body && (
        <p className="mt-0.5 line-clamp-3 font-mono text-[10.5px] text-text-2">{row.body}</p>
      )}
    </div>
  );
}

function SpokespersonsView({
  rows,
  pillars: _pillars,
  onOpen,
}: {
  rows: Spokesperson[];
  pillars: Tables<'pillars'>[];
  onOpen: (s: Spokesperson) => void;
}) {
  void _pillars;
  if (rows.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No spokespersons registered yet.</p>;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((s) => (
        <div
          key={s.id}
          role="button"
          tabIndex={0}
          onClick={() => onOpen(s)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpen(s);
            }
          }}
          aria-label={`Open ${s.name}`}
          className="card cursor-pointer p-4 text-left transition-all hover:border-accent/40 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p
                className="truncate text-[14px] font-extrabold text-text"
                style={
                  {
                    viewTransitionName: `spokesperson-name-${s.id}`,
                  } as React.CSSProperties
                }
              >
                {s.name}
              </p>
              {s.title && <p className="truncate font-mono text-[10.5px] text-text-2">{s.title}</p>}
            </div>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                s.briefing_status === 'briefed'
                  ? 'bg-status-on-track/15 text-status-on-track'
                  : s.briefing_status === 'needs_refresh'
                    ? 'bg-status-blocked/15 text-status-blocked'
                    : 'bg-status-at-risk/15 text-status-at-risk'
              }`}
            >
              {s.briefing_status.replace('_', ' ')}
            </span>
          </div>
          {s.topics && s.topics.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {s.topics.slice(0, 5).map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-text-2"
                >
                  {t}
                </span>
              ))}
            </div>
          )}
          {s.availability && (
            <p className="mt-2 font-mono text-[10.5px] text-text-2">{s.availability}</p>
          )}
        </div>
      ))}
    </div>
  );
}

function MatrixView({
  audiences,
  messages,
  matrix,
  spokes,
}: {
  audiences: Audience[];
  messages: Message[];
  matrix: AudienceMessage[];
  spokes: Spokesperson[];
}) {
  const cols = messages.filter((m) => m.tier === 'key_message' && m.status === 'approved');
  const cellMap = useMemo(() => {
    const m = new Map<string, AudienceMessage>();
    for (const a of matrix) m.set(`${a.audience_id}::${a.message_id}`, a);
    return m;
  }, [matrix]);

  if (audiences.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No audiences defined yet.</p>;
  }
  if (cols.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No approved key messages yet.</p>;
  }

  return (
    <div className="card overflow-x-auto">
      <table className="min-w-full border-collapse">
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-[180px] border-b border-r border-border bg-surface-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.1em] text-text-2"
            >
              Audience ↓ / Message →
            </th>
            {cols.map((m) => (
              <th
                key={m.id}
                scope="col"
                className="min-w-[200px] border-b border-r border-border bg-surface-2 px-3 py-2 text-left text-[11.5px] font-bold text-text"
              >
                {m.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {audiences.map((a) => (
            <tr key={a.id}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-b border-r border-border-soft bg-surface px-3 py-2 text-left align-top text-[12.5px] font-bold text-text"
              >
                {a.name}
              </th>
              {cols.map((m) => {
                const cell = cellMap.get(`${a.id}::${m.id}`);
                const spk = cell?.primary_spokesperson_id
                  ? spokes.find((s) => s.id === cell.primary_spokesperson_id)
                  : null;
                return (
                  <td
                    key={m.id}
                    className="border-b border-r border-border-soft p-2 align-top"
                  >
                    {cell ? (
                      <>
                        <p className="line-clamp-3 text-[11.5px] leading-snug text-text">
                          {cell.framing ?? <em className="text-muted">No framing set</em>}
                        </p>
                        {spk && (
                          <p className="mt-1 font-mono text-[10px] text-accent">✱ {spk.name}</p>
                        )}
                      </>
                    ) : (
                      <p className="font-mono text-[11px] text-muted">—</p>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssetsView({ rows }: { rows: Asset[] }) {
  if (rows.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No assets in the library yet.</p>;
  }
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[2fr_140px_120px_100px_120px_80px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <div>Title</div>
            <div>Kind</div>
            <div>Version</div>
            <div>Last reviewed</div>
            <div>Status</div>
            <div>Drive</div>
          </div>
          {rows.map((r) => (
            <div
              key={r.id}
              className="grid grid-cols-[2fr_140px_120px_100px_120px_80px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0"
            >
              <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
              <p className="font-mono text-[11px] text-text-2">{r.kind.replace('_', ' ')}</p>
              <p className="font-mono text-[11px] text-text-2">{r.version ?? '—'}</p>
              <p className="font-mono text-[10.5px] text-text-2">
                {r.last_reviewed_at ? format(parseISO(r.last_reviewed_at), 'd MMM yyyy') : '—'}
              </p>
              <span
                className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                  STATUS_TONES[r.status] ?? 'bg-surface-3 text-text-2'
                }`}
              >
                {r.status}
              </span>
              {r.drive_url ? (
                <a
                  href={r.drive_url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] text-accent hover:underline"
                >
                  Open ↗
                </a>
              ) : (
                <span className="font-mono text-[11px] text-muted">—</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PressView({
  rows,
  onOpen,
}: {
  rows: PressContact[];
  onOpen: (p: PressContact) => void;
}) {
  if (rows.length === 0) {
    return <p className="card px-5 py-8 text-center text-[13px] text-muted">No press contacts logged yet.</p>;
  }
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          <div className="grid grid-cols-[1.4fr_1.2fr_1fr_100px_140px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <div>Name</div>
            <div>Outlet</div>
            <div>Beat</div>
            <div>Sentiment</div>
            <div>Last contacted</div>
          </div>
          {rows.map((r) => (
            <div
              key={r.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(r)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(r);
                }
              }}
              aria-label={`Open ${r.name}`}
              className="grid cursor-pointer grid-cols-[1.4fr_1.2fr_1fr_100px_140px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0 transition-colors hover:bg-surface-2 focus:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/30"
            >
              <div className="min-w-0">
                <p
                  className="truncate text-[13px] font-bold text-text"
                  style={
                    {
                      viewTransitionName: `press-contact-name-${r.id}`,
                    } as React.CSSProperties
                  }
                >
                  {r.name}
                </p>
                {r.email && <p className="truncate font-mono text-[10.5px] text-muted">{r.email}</p>}
              </div>
              <p className="truncate font-mono text-[11.5px] text-text-2">{r.outlet ?? '—'}</p>
              <p className="truncate font-mono text-[11.5px] text-text-2">{r.beat ?? '—'}</p>
              <span
                className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                  r.sentiment === 'friendly'
                    ? 'bg-status-on-track/15 text-status-on-track'
                    : r.sentiment === 'critical'
                      ? 'bg-status-blocked/15 text-status-blocked'
                      : 'bg-surface-3 text-text-2'
                }`}
              >
                {r.sentiment}
              </span>
              <p className="font-mono text-[10.5px] text-text-2">
                {r.last_contacted_at ? format(parseISO(r.last_contacted_at), 'd MMM yyyy') : '—'}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MonitoringView({ mentions, kpis }: { mentions: MediaMention[]; kpis: ReachKpi[] }) {
  const kpisByQuarter = useMemo(() => {
    const m = new Map<string, ReachKpi[]>();
    for (const k of kpis) {
      if (!m.has(k.quarter)) m.set(k.quarter, []);
      m.get(k.quarter)!.push(k);
    }
    return m;
  }, [kpis]);

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-3 text-[15px] font-extrabold text-text">Recent media mentions</h3>
        {mentions.length === 0 ? (
          <p className="card px-5 py-8 text-center text-[13px] text-muted">No mentions logged yet.</p>
        ) : (
          <div className="card overflow-hidden">
            {mentions.slice(0, 20).map((m) => (
              <div
                key={m.id}
                className="grid grid-cols-[140px_2fr_1fr_120px] items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0"
              >
                <p className="font-mono text-[10.5px] text-text-2">
                  {m.published_at ? format(parseISO(m.published_at), 'd MMM yyyy') : '—'}
                </p>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-text">{m.headline}</p>
                  {m.url && (
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-mono text-[10.5px] text-accent hover:underline"
                    >
                      {m.url}
                    </a>
                  )}
                </div>
                <p className="truncate font-mono text-[11.5px] text-text-2">{m.outlet}</p>
                <span
                  className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${
                    m.sentiment === 'positive'
                      ? 'bg-status-on-track/15 text-status-on-track'
                      : m.sentiment === 'negative'
                        ? 'bg-status-blocked/15 text-status-blocked'
                        : m.sentiment === 'mixed'
                          ? 'bg-status-at-risk/15 text-status-at-risk'
                          : 'bg-surface-3 text-text-2'
                  }`}
                >
                  {m.sentiment}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-3 text-[15px] font-extrabold text-text">Reach KPIs</h3>
        {kpis.length === 0 ? (
          <p className="card px-5 py-8 text-center text-[13px] text-muted">No KPIs logged yet.</p>
        ) : (
          <div className="space-y-4">
            {Array.from(kpisByQuarter.entries()).map(([quarter, list]) => (
              <div key={quarter} className="card overflow-hidden">
                <div className="border-b border-border-soft bg-surface-2 px-5 py-2">
                  <p className="kicker text-accent">{quarter}</p>
                </div>
                <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((k) => {
                    const pct =
                      k.target != null && k.target > 0
                        ? Math.min(1, Number(k.value) / Number(k.target))
                        : null;
                    return (
                      <div key={k.id} className="rounded-md border border-border-soft bg-surface-2 p-3">
                        <p className="text-[13px] font-bold text-text">{k.metric}</p>
                        <p className="mt-1 flex items-baseline gap-2">
                          <span className="text-[20px] font-extrabold tabular-nums text-text">
                            {new Intl.NumberFormat('en-US').format(Number(k.value))}
                          </span>
                          {k.unit && <span className="font-mono text-[11px] text-text-2">{k.unit}</span>}
                        </p>
                        {pct != null && (
                          <>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border-soft">
                              <div
                                className="h-full rounded-full bg-accent"
                                style={{ width: `${pct * 100}%` }}
                              />
                            </div>
                            <p className="mt-1 font-mono text-[10.5px] text-text-2">
                              {Math.round(pct * 100)}% of target
                            </p>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ExternalIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="opacity-60"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function currentQuarter(): string {
  const d = new Date();
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()} Q${q}`;
}

function quarterOf(dateStr: string): string {
  const d = parseISO(dateStr);
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()} Q${q}`;
}
