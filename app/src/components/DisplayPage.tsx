import { useEffect, useState } from 'react';
import { differenceInDays, format, parseISO } from 'date-fns';
import { AuthGate, useAuth } from './AuthGate';
import { supabase } from '../lib/supabase';
import type { Tables } from '../lib/database.types';

/*
  TV / kiosk display.

  Wired into a TV in the delivery unit office. Fills the screen, no sidebar,
  no edit affordances. Cycles through four panels every ~25 seconds; arrow
  keys, space (toggle play), and dot indicators allow manual nav. Designed
  to read across the room at 1080p / 4K.

  Dark navy backdrop deliberately matches the sidebar; the same chrome looks
  good in both light and dark UI modes and is easy on the eyes from a
  distance.
*/

const ROTATION_MS = 25_000;

type Pillar = Tables<'pillars'>;
type Activity = Tables<'workstreams'>;
type PipelineRow = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;
type RecognisedDay = Tables<'recognised_days'>;

interface SnapshotData {
  pillars: Pillar[];
  activities: Activity[];
  pipeline: PipelineRow[];
  partners: Partner[];
  upcomingDays: RecognisedDay[];
  partnerCount: number;
}

interface PanelDef {
  key: string;
  kicker: string;
  title: string;
  render: (d: SnapshotData) => JSX.Element;
}

export function DisplayPage() {
  return (
    <AuthGate>
      <Display />
    </AuthGate>
  );
}

function Display() {
  const { session } = useAuth();
  const [data, setData] = useState<SnapshotData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [tick, setTick] = useState(0); // re-renders the timer ring
  const [now, setNow] = useState(() => new Date());

  // Initial load + refresh every 5 minutes so the TV stays current without
  // anyone having to touch it.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const todayIso = format(new Date(), 'yyyy-MM-dd');
      const in14Iso = format(new Date(Date.now() + 14 * 86_400_000), 'yyyy-MM-dd');
      const [pillarsR, activitiesR, pipelineR, partnersR, daysR, allPartnersR] =
        await Promise.all([
          supabase.from('pillars').select('*').order('id'),
          supabase
            .from('workstreams')
            .select('*')
            .order('pillar_id')
            .order('sort_order'),
          supabase
            .from('pipeline_engagements')
            .select('*')
            .order('partner_id'),
          supabase
            .from('partners')
            .select('*')
            .order('name')
            .limit(80),
          supabase
            .from('recognised_days')
            .select('*')
            .gte('date', todayIso)
            .lte('date', in14Iso)
            .order('date')
            .limit(8),
          supabase.from('partners').select('id', { count: 'exact', head: true }),
        ]);
      if (cancelled) return;
      const firstError =
        pillarsR.error ??
        activitiesR.error ??
        pipelineR.error ??
        partnersR.error ??
        daysR.error;
      if (firstError) {
        setError(firstError.message);
        return;
      }
      setData({
        pillars: pillarsR.data ?? [],
        activities: activitiesR.data ?? [],
        pipeline: pipelineR.data ?? [],
        partners: partnersR.data ?? [],
        upcomingDays: daysR.data ?? [],
        partnerCount: allPartnersR.count ?? (partnersR.data?.length ?? 0),
      });
    }
    load();
    const refresh = setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(refresh);
    };
  }, []);

  // Wall clock for the header strip.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Auto-rotate. The tick increments every 250ms so we can draw a smooth
  // progress ring; the panel advances when tick * 250ms hits ROTATION_MS.
  useEffect(() => {
    if (!playing) return;
    setTick(0);
    const interval = setInterval(() => {
      setTick((t) => {
        const next = t + 1;
        if (next * 250 >= ROTATION_MS) {
          setIndex((i) => (i + 1) % panels.length);
          return 0;
        }
        return next;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [playing, index]);

  // Keyboard nav.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight') {
        setIndex((i) => (i + 1) % panels.length);
        setTick(0);
      } else if (e.key === 'ArrowLeft') {
        setIndex((i) => (i - 1 + panels.length) % panels.length);
        setTick(0);
      } else if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'f') {
        // Convenience: toggle browser fullscreen.
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => null);
        } else {
          document.exitFullscreen?.();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-sidebar text-sidebar-text">
        <div className="card max-w-md px-8 py-10 text-center">
          <p className="kicker mb-2 text-status-blocked">Display error</p>
          <p className="text-[15px] leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-screen items-center justify-center bg-sidebar text-sidebar-text">
        <p className="kicker text-sidebar-muted">Loading delivery snapshot…</p>
      </div>
    );
  }

  const panel = panels[index];
  const progress = Math.min(1, (tick * 250) / ROTATION_MS);

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden bg-sidebar text-sidebar-text"
      onMouseMove={() => {
        // Light interactive: pause auto-rotate for 4 seconds after movement,
        // so someone walking up can read without it advancing.
        setTick(0);
      }}
    >
      <HeaderStrip
        now={now}
        userEmail={session.user.email ?? ''}
        kicker={panel.kicker}
        title={panel.title}
        index={index}
        total={panels.length}
      />

      <main className="flex-1 overflow-hidden px-10 pb-8 pt-2">
        <div key={panel.key} className="display-fade h-full">
          {panel.render(data)}
        </div>
      </main>

      <FooterStrip
        index={index}
        total={panels.length}
        playing={playing}
        progress={progress}
        onJump={(i) => {
          setIndex(i);
          setTick(0);
        }}
        onTogglePlay={() => setPlaying((p) => !p)}
      />

      <style>{`
        .display-fade {
          animation: fade-in 600ms ease-out;
        }
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: none; }
        }
      `}</style>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Header + footer chrome
// -----------------------------------------------------------------------------

function HeaderStrip({
  now,
  userEmail,
  kicker,
  title,
  index,
  total,
}: {
  now: Date;
  userEmail: string;
  kicker: string;
  title: string;
  index: number;
  total: number;
}) {
  return (
    <header className="flex items-center justify-between border-b border-white/10 px-10 py-5">
      <div className="flex items-center gap-5">
        <div className="rounded-md bg-white/10 px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-sidebar-text-2">
          MOCTI · Delivery Tracker
        </div>
        <div>
          <p className="font-mono text-[11.5px] uppercase tracking-[0.16em] text-accent-2">
            {kicker}
          </p>
          <h1 className="mt-1 text-[34px] font-extrabold leading-none tracking-[-0.02em] text-sidebar-text">
            {title}
          </h1>
        </div>
      </div>
      <div className="text-right">
        <p className="font-mono text-[36px] font-bold leading-none tabular-nums tracking-[-0.01em] text-sidebar-text">
          {format(now, 'HH:mm')}
        </p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-sidebar-muted">
          {format(now, 'EEEE · d MMM yyyy')} · panel {index + 1} of {total}
        </p>
        <p className="mt-0.5 font-mono text-[10px] text-sidebar-muted/80">
          {userEmail}
        </p>
      </div>
    </header>
  );
}

function FooterStrip({
  index,
  total,
  playing,
  progress,
  onJump,
  onTogglePlay,
}: {
  index: number;
  total: number;
  playing: boolean;
  progress: number;
  onJump: (i: number) => void;
  onTogglePlay: () => void;
}) {
  return (
    <footer className="flex items-center justify-between border-t border-white/10 px-10 py-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause auto-rotate' : 'Resume auto-rotate'}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-sidebar-text transition-colors hover:bg-white/20"
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-accent-2 transition-[width] duration-[250ms] linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-sidebar-muted">
          {playing ? 'Auto-rotating' : 'Paused'}
        </p>
      </div>

      <div className="flex items-center gap-2">
        {Array.from({ length: total }).map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onJump(i)}
            aria-label={`Go to panel ${i + 1}`}
            className={`h-2.5 rounded-full transition-all ${
              i === index
                ? 'w-8 bg-accent-2'
                : 'w-2.5 bg-white/20 hover:bg-white/40'
            }`}
          />
        ))}
      </div>

      <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-sidebar-muted">
        ← / →  navigate · space  play/pause · f  fullscreen
      </p>
    </footer>
  );
}

// -----------------------------------------------------------------------------
// Panel definitions
// -----------------------------------------------------------------------------

const panels: PanelDef[] = [
  {
    key: 'overview',
    kicker: '01 · Daily Snapshot',
    title: 'Across the four workstreams',
    render: (d) => <OverviewPanel data={d} />,
  },
  {
    key: 'workstreams',
    kicker: '02 · Workstreams',
    title: 'Active activities by workstream',
    render: (d) => <WorkstreamsPanel data={d} />,
  },
  {
    key: 'pipeline',
    kicker: '03 · Fundraising Pipeline',
    title: 'Funder engagements by stage',
    render: (d) => <PipelinePanel data={d} />,
  },
  {
    key: 'partners',
    kicker: '04 · Partner Ecosystem',
    title: 'Who is working with us',
    render: (d) => <PartnersPanel data={d} />,
  },
];

// -----------------------------------------------------------------------------
// Panel 1 — Overview
// -----------------------------------------------------------------------------

function OverviewPanel({ data }: { data: SnapshotData }) {
  const activeFunders = data.partners.filter(
    (p) => p.status === 'Active' || p.status === 'TA Live' || p.status === 'TA Scoping',
  ).length;
  const inFlight = data.activities.filter((w) => w.status !== 'done').length;
  const atRisk = data.activities.filter((w) => w.status === 'at_risk').length;
  const blocked = data.activities.filter((w) => w.status === 'blocked').length;
  const pipelineActive = data.pipeline.filter((p) => p.stage === 'Active').length;
  const daysToTarget = Math.max(
    0,
    differenceInDays(new Date('2027-12-31'), new Date()),
  );

  return (
    <div className="grid h-full grid-cols-12 grid-rows-6 gap-5">
      <BigKpi
        gradient="from-sky-400 to-blue-600"
        label="Active funders"
        value={activeFunders}
        sub={`${data.partnerCount} partners mapped`}
        className="col-span-3 row-span-2"
      />
      <BigKpi
        gradient="from-emerald-400 to-green-600"
        label="Activities in flight"
        value={inFlight}
        sub={`${atRisk} at risk · ${blocked} blocked`}
        className="col-span-3 row-span-2"
      />
      <BigKpi
        gradient="from-fuchsia-400 to-violet-600"
        label="Pipeline engagements"
        value={data.pipeline.length}
        sub={`${pipelineActive} active`}
        className="col-span-3 row-span-2"
      />
      <BigKpi
        gradient="from-amber-400 to-orange-500"
        label="Days to Dec 2027"
        value={daysToTarget}
        sub="Target outcome window"
        className="col-span-3 row-span-2"
      />

      <div className="col-span-12 row-span-4 flex flex-col overflow-hidden rounded-2xl bg-white/5 p-6">
        <div className="mb-3 flex items-baseline justify-between">
          <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-accent-2">
            Recognised days · next 14 days
          </p>
          <p className="font-mono text-[11px] text-sidebar-muted">
            {data.upcomingDays.length} on the calendar
          </p>
        </div>
        {data.upcomingDays.length === 0 ? (
          <p className="mt-4 text-[18px] text-sidebar-text-2">
            Nothing on the calendar in the next 14 days.
          </p>
        ) : (
          <ul className="grid flex-1 grid-cols-2 gap-x-10 gap-y-3 overflow-hidden">
            {data.upcomingDays.slice(0, 8).map((day) => (
              <li
                key={day.id}
                className="flex items-center justify-between border-b border-white/5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[22px] font-bold text-sidebar-text">
                    {day.name}
                  </p>
                  <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-sidebar-muted">
                    {day.lead_time_tier} tier · {day.priority} priority
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[26px] font-bold tabular-nums text-accent-2">
                    {format(parseISO(day.date), 'd MMM')}
                  </p>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-sidebar-muted">
                    {format(parseISO(day.date), 'EEE')}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function BigKpi({
  gradient,
  label,
  value,
  sub,
  className = '',
}: {
  gradient: string;
  label: string;
  value: number | string;
  sub?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col justify-between rounded-2xl bg-gradient-to-br p-5 text-white shadow-lg ${gradient} ${className}`}
    >
      <p className="font-mono text-[11.5px] uppercase tracking-[0.16em] text-white/85">
        {label}
      </p>
      <div>
        <p className="text-[64px] font-extrabold leading-none tabular-nums tracking-[-0.02em]">
          {value}
        </p>
        {sub && (
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-white/85">
            {sub}
          </p>
        )}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Panel 2 — Workstreams (active activities grouped by pillar)
// -----------------------------------------------------------------------------

const STATUS_BG: Record<string, string> = {
  on_track: 'bg-status-on-track',
  at_risk: 'bg-status-at-risk',
  blocked: 'bg-status-blocked',
  done: 'bg-status-done',
};

const STATUS_LABEL: Record<string, string> = {
  on_track: 'On Track',
  at_risk: 'At Risk',
  blocked: 'Blocked',
  done: 'Done',
};

function WorkstreamsPanel({ data }: { data: SnapshotData }) {
  const columns = data.pillars.map((p) => {
    const cards = data.activities
      .filter((a) => a.pillar_id === p.id && a.status !== 'done')
      .sort((a, b) => statusWeight(a.status) - statusWeight(b.status));
    const counts = {
      total: cards.length,
      blocked: cards.filter((c) => c.status === 'blocked').length,
      at_risk: cards.filter((c) => c.status === 'at_risk').length,
    };
    return { pillar: p, cards, counts };
  });

  return (
    <div className="grid h-full grid-cols-4 gap-4">
      {columns.map(({ pillar, cards, counts }) => (
        <div
          key={pillar.id}
          className="flex flex-col overflow-hidden rounded-2xl bg-white/5"
        >
          <div className="border-b border-white/10 px-5 py-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-accent-2">
              {pillar.num}
            </p>
            <h2 className="mt-1 text-[24px] font-extrabold leading-tight tracking-[-0.01em] text-sidebar-text">
              {pillar.name}
            </h2>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-sidebar-muted">
              {counts.total} active
              {counts.blocked > 0 && (
                <span className="ml-2 text-status-blocked">· {counts.blocked} blocked</span>
              )}
              {counts.at_risk > 0 && (
                <span className="ml-2 text-status-at-risk">· {counts.at_risk} at risk</span>
              )}
            </p>
          </div>
          <ul className="flex-1 space-y-2 overflow-hidden px-3 py-3">
            {cards.length === 0 ? (
              <li className="px-2 py-3 font-mono text-[11.5px] text-sidebar-muted">
                Nothing in flight.
              </li>
            ) : (
              cards.slice(0, 6).map((card) => (
                <li
                  key={card.id}
                  className={`rounded-md px-3 py-2.5 text-white shadow-sm ${STATUS_BG[card.status] ?? 'bg-white/15'}`}
                >
                  <p className="text-[15px] font-bold leading-snug">
                    {card.title}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-white/85">
                    <span>{card.owner ?? 'TBC'}</span>
                    <span>{STATUS_LABEL[card.status] ?? card.status}</span>
                  </div>
                </li>
              ))
            )}
            {cards.length > 6 && (
              <li className="px-2 py-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-sidebar-muted">
                +{cards.length - 6} more
              </li>
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

function statusWeight(s: string) {
  switch (s) {
    case 'blocked':
      return 0;
    case 'at_risk':
      return 1;
    case 'on_track':
      return 2;
    case 'done':
      return 3;
    default:
      return 4;
  }
}

// -----------------------------------------------------------------------------
// Panel 3 — Pipeline (stages as columns)
// -----------------------------------------------------------------------------

const STAGES = ['Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'] as const;

function PipelinePanel({ data }: { data: SnapshotData }) {
  const partnerById = new Map(data.partners.map((p) => [p.id, p]));
  const byStage = STAGES.map((s) => ({
    stage: s,
    rows: data.pipeline.filter((r) => r.stage === s),
  }));
  const total = data.pipeline.length;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-center gap-4 font-mono text-[12px] uppercase tracking-[0.14em] text-sidebar-muted">
        <span>Mapped → Engaged → Pitched → Committed → Active</span>
        <span className="ml-auto text-accent-2">{total} engagements</span>
      </div>
      <div className="grid flex-1 grid-cols-5 gap-3">
        {byStage.map(({ stage, rows }) => (
          <div
            key={stage}
            className="flex flex-col overflow-hidden rounded-2xl bg-white/5"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <p className="text-[18px] font-bold text-sidebar-text">{stage}</p>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[12px] text-sidebar-text">
                {rows.length}
              </span>
            </div>
            <ul className="flex-1 space-y-2 overflow-hidden p-3">
              {rows.length === 0 ? (
                <li className="px-2 py-3 font-mono text-[11px] text-sidebar-muted">
                  —
                </li>
              ) : (
                rows.slice(0, 8).map((row) => {
                  const partner = partnerById.get(row.partner_id);
                  return (
                    <li
                      key={row.id}
                      className="rounded-md bg-white/10 px-3 py-2"
                    >
                      <p className="text-[14.5px] font-bold leading-snug text-sidebar-text">
                        {partner?.name ?? 'Unknown'}
                      </p>
                      <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-sidebar-text-2">
                        {row.track_or_theme}
                      </p>
                    </li>
                  );
                })
              )}
              {rows.length > 8 && (
                <li className="px-2 py-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-sidebar-muted">
                  +{rows.length - 8} more
                </li>
              )}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Panel 4 — Partners
// -----------------------------------------------------------------------------

const CATEGORY_COLOURS: Record<string, string> = {
  AI: '#a855f7',
  DPG: '#10b981',
  DPI: '#38bdf8',
  'Youth and Jobs': '#f59e0b',
  Infrastructure: '#ec4899',
};

function PartnersPanel({ data }: { data: SnapshotData }) {
  // Group by category. Each partner can list multiple focus areas; we take the
  // first one for the colour band.
  const active = data.partners.filter(
    (p) =>
      p.status === 'Active' ||
      p.status === 'TA Live' ||
      p.status === 'TA Scoping' ||
      p.status === 'Exploratory',
  );

  const byCategory = new Map<string, Partner[]>();
  for (const p of active) {
    const cat = p.focus_areas?.[0] ?? 'Uncategorised';
    const list = byCategory.get(cat) ?? [];
    list.push(p);
    byCategory.set(cat, list);
  }
  const ordered = [...byCategory.entries()].sort(
    (a, b) => b[1].length - a[1].length,
  );

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex items-center gap-5 font-mono text-[11.5px] uppercase tracking-[0.12em] text-sidebar-muted">
        <span>{active.length} active across {ordered.length} categories</span>
        <div className="flex flex-wrap items-center gap-3">
          {Object.entries(CATEGORY_COLOURS).map(([name, colour]) => (
            <span key={name} className="flex items-center gap-1.5">
              <span
                className="block h-2.5 w-2.5 rounded-full"
                style={{ background: colour }}
              />
              {name}
            </span>
          ))}
        </div>
      </div>
      <div
        className="grid flex-1 gap-3 overflow-hidden"
        style={{
          gridTemplateColumns: `repeat(${Math.min(ordered.length, 5)}, minmax(0, 1fr))`,
        }}
      >
        {ordered.slice(0, 5).map(([cat, partners]) => {
          const colour = CATEGORY_COLOURS[cat] ?? '#8d97ac';
          return (
            <div
              key={cat}
              className="flex flex-col overflow-hidden rounded-2xl bg-white/5"
            >
              <div
                className="border-b border-white/10 px-4 py-3"
                style={{ borderLeft: `4px solid ${colour}` }}
              >
                <p className="text-[18px] font-bold leading-tight text-sidebar-text">
                  {cat}
                </p>
                <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-sidebar-muted">
                  {partners.length} partners
                </p>
              </div>
              <ul className="flex-1 overflow-hidden p-3">
                {partners.slice(0, 12).map((p) => (
                  <li
                    key={p.id}
                    className="border-b border-white/5 py-1.5 text-[13.5px] font-medium text-sidebar-text last:border-b-0"
                  >
                    {p.name}
                  </li>
                ))}
                {partners.length > 12 && (
                  <li className="pt-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-sidebar-muted">
                    +{partners.length - 12} more
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Icons
// -----------------------------------------------------------------------------

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
    </svg>
  );
}
