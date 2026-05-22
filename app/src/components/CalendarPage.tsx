import { useCallback, useEffect, useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import type { EventInput, EventClickArg } from '@fullcalendar/core';
import {
  addDays,
  differenceInCalendarDays,
  format,
  parseISO,
  startOfDay,
  startOfMonth,
  endOfMonth,
  addMonths,
} from 'date-fns';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;
type Activity = Tables<'workstreams'>;
type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;

/*
  Unified delivery calendar at /calendar. Three views over the same dataset:

    - Calendar  : FullCalendar dayGridMonth — minimal Google-style grid.
    - List      : FullCalendar listMonth   — chronological list of events.
    - Gantt     : Custom horizontal swim-lane timeline. One row per
                  workstream (activities), plus rows for recognised days
                  and principal moments. Spans ~6 months from today.

  Pulls activities (workstreams.due_date), recognised days, and principal
  moments. Clicking an event jumps to its detail page (or scrolls to the
  workstream section on /tracker for activities).
*/

type ViewKey = 'calendar' | 'list' | 'gantt';

const VIEW_BUTTONS: Array<{ key: ViewKey; label: string }> = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'list', label: 'List' },
  { key: 'gantt', label: 'Gantt' },
];

// Colours used in both FullCalendar and the Gantt swim lanes.
const COLOURS = {
  activity_on_track: { bg: '#16a34a', text: '#ffffff' },
  activity_at_risk: { bg: '#f59e0b', text: '#ffffff' },
  activity_blocked: { bg: '#ef4444', text: '#ffffff' },
  activity_done: { bg: '#3b82f6', text: '#ffffff' },
  day: { bg: '#8b5cf6', text: '#ffffff' },
  moment: { bg: '#2563eb', text: '#ffffff' },
};

function activityColour(status: string) {
  switch (status) {
    case 'on_track':
      return COLOURS.activity_on_track;
    case 'at_risk':
      return COLOURS.activity_at_risk;
    case 'blocked':
      return COLOURS.activity_blocked;
    case 'done':
      return COLOURS.activity_done;
    default:
      return COLOURS.activity_on_track;
  }
}

export function CalendarPage() {
  return (
    <PageShell active="calendar">
      <CalendarContent />
    </PageShell>
  );
}

function CalendarContent() {
  const [view, setView] = useState<ViewKey>('calendar');
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [days, setDays] = useState<RecognisedDay[]>([]);
  const [moments, setMoments] = useState<PrincipalMoment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [pillarsR, activitiesR, daysR, momentsR] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('workstreams')
        .select('*')
        .not('due_date', 'is', null)
        .order('due_date'),
      supabase.from('recognised_days').select('*').order('date'),
      supabase.from('principal_moments').select('*').order('date'),
    ]);
    const err =
      pillarsR.error ??
      activitiesR.error ??
      daysR.error ??
      momentsR.error;
    if (err) {
      setError(err.message);
      return;
    }
    setPillars(pillarsR.data ?? []);
    setActivities(activitiesR.data ?? []);
    setDays(daysR.data ?? []);
    setMoments(momentsR.data ?? []);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <div className="px-8 py-8">
        <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
          Could not load calendar: {error}
        </p>
      </div>
    );
  }

  return (
    <div className="px-4 py-8 sm:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[14px] text-text-2">Calendar</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Across the delivery
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Activities, recognised days, and principal moments on a single timeline.
            Click any event to jump to its detail page.
          </p>
        </div>

        <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
          {VIEW_BUTTONS.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setView(b.key)}
              className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
                view === b.key
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-text-2 hover:bg-surface-2 hover:text-text'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <Legend />

      {!loaded ? (
        <div className="card mt-4 h-[520px] animate-pulse" />
      ) : view === 'calendar' || view === 'list' ? (
        <FullCalendarPanel
          fcView={view === 'calendar' ? 'dayGridMonth' : 'listMonth'}
          pillars={pillars}
          activities={activities}
          days={days}
          moments={moments}
        />
      ) : (
        <GanttPanel
          pillars={pillars}
          activities={activities}
          days={days}
          moments={moments}
        />
      )}
    </div>
  );
}

function Legend() {
  const items: Array<{ colour: string; label: string }> = [
    { colour: COLOURS.activity_on_track.bg, label: 'Activity · on track' },
    { colour: COLOURS.activity_at_risk.bg, label: 'Activity · at risk' },
    { colour: COLOURS.activity_blocked.bg, label: 'Activity · blocked' },
    { colour: COLOURS.activity_done.bg, label: 'Activity · done' },
    { colour: COLOURS.day.bg, label: 'Recognised day' },
    { colour: COLOURS.moment.bg, label: 'Principal moment' },
  ];
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span
            className="block h-2.5 w-2.5 rounded-full"
            style={{ background: i.colour }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------------
// FullCalendar (Calendar + List views)
// -----------------------------------------------------------------------------

function FullCalendarPanel({
  fcView,
  pillars,
  activities,
  days,
  moments,
}: {
  fcView: 'dayGridMonth' | 'listMonth';
  pillars: Pillar[];
  activities: Activity[];
  days: RecognisedDay[];
  moments: PrincipalMoment[];
}) {
  const pillarById = useMemo(() => new Map(pillars.map((p) => [p.id, p])), [pillars]);

  const events = useMemo<EventInput[]>(() => {
    const activityEvents: EventInput[] = activities
      .filter((a) => a.due_date)
      .map((a) => {
        const c = activityColour(a.status);
        const pillar = pillarById.get(a.pillar_id);
        return {
          id: `activity:${a.id}`,
          title: `${pillar?.num ?? ''} ${a.title}`.trim(),
          start: a.due_date ?? undefined,
          allDay: true,
          backgroundColor: c.bg,
          borderColor: c.bg,
          textColor: c.text,
          extendedProps: { kind: 'activity' as const, id: a.id },
        };
      });

    const dayEvents: EventInput[] = days.map((d) => ({
      id: `day:${d.id}`,
      title: `🗓️ ${d.name}`,
      start: d.date,
      allDay: true,
      backgroundColor: COLOURS.day.bg,
      borderColor: COLOURS.day.bg,
      textColor: COLOURS.day.text,
      extendedProps: { kind: 'day' as const, id: d.id },
    }));

    const momentEvents: EventInput[] = moments.map((m) => ({
      id: `moment:${m.id}`,
      title: `🎤 ${m.principal} · ${m.event_name}`,
      start: m.date,
      end: m.end_date
        ? format(addDays(parseISO(m.end_date), 1), 'yyyy-MM-dd')
        : undefined,
      allDay: true,
      backgroundColor: COLOURS.moment.bg,
      borderColor: COLOURS.moment.bg,
      textColor: COLOURS.moment.text,
      extendedProps: { kind: 'moment' as const, id: m.id },
    }));

    return [...activityEvents, ...dayEvents, ...momentEvents];
  }, [activities, days, moments, pillarById]);

  function handleEventClick(arg: EventClickArg) {
    const kind = arg.event.extendedProps.kind as 'activity' | 'day' | 'moment';
    const id = arg.event.extendedProps.id as string;
    arg.jsEvent.preventDefault();
    if (kind === 'activity') {
      // Activities don't have a detail page; jump to the workstreams section.
      window.location.href = `/tracker#pillars`;
    } else if (kind === 'day') {
      window.location.href = `/advocacy/day?id=${encodeURIComponent(id)}`;
    } else {
      window.location.href = `/advocacy/moment?id=${encodeURIComponent(id)}`;
    }
  }

  return (
    <div className="card overflow-hidden p-4">
      <FullCalendar
        plugins={[dayGridPlugin, listPlugin, interactionPlugin]}
        initialView={fcView}
        headerToolbar={{
          left: 'prev,next today',
          center: 'title',
          right: '',
        }}
        events={events}
        eventClick={handleEventClick}
        height="auto"
        firstDay={1}
        nowIndicator
        eventDisplay="block"
        displayEventTime={false}
        dayMaxEventRows={4}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Gantt swim-lane view
// -----------------------------------------------------------------------------

const GANTT_MONTHS = 6;

interface GanttEvent {
  id: string;
  kind: 'activity' | 'day' | 'moment';
  title: string;
  startDate: Date;
  endDate?: Date;
  colour: { bg: string; text: string };
  hint: string;
  href: string;
}

function GanttPanel({
  pillars,
  activities,
  days,
  moments,
}: {
  pillars: Pillar[];
  activities: Activity[];
  days: RecognisedDay[];
  moments: PrincipalMoment[];
}) {
  const today = startOfDay(new Date());
  const rangeStart = startOfMonth(today);
  const rangeEnd = endOfMonth(addMonths(rangeStart, GANTT_MONTHS - 1));
  const totalDays = differenceInCalendarDays(rangeEnd, rangeStart) + 1;

  // Month columns header
  const months = useMemo(() => {
    const out: Array<{ label: string; offset: number; widthPct: number }> = [];
    let cursor = rangeStart;
    while (cursor <= rangeEnd) {
      const monthStart = cursor;
      const monthEnd = endOfMonth(cursor);
      const offset = differenceInCalendarDays(monthStart, rangeStart);
      const span = differenceInCalendarDays(monthEnd, monthStart) + 1;
      out.push({
        label: format(monthStart, 'MMM yyyy'),
        offset,
        widthPct: (span / totalDays) * 100,
      });
      cursor = addMonths(cursor, 1);
    }
    return out;
  }, [rangeStart, rangeEnd, totalDays]);

  // Pillar rows + the two cross-cutting rows. We always render all six;
  // empty ones show "Nothing scheduled".
  const rows = useMemo(() => {
    const pillarRows = pillars.map((p) => {
      const events: GanttEvent[] = activities
        .filter((a) => a.pillar_id === p.id && a.due_date)
        .map((a) => {
          const colour = activityColour(a.status);
          return {
            id: `activity:${a.id}`,
            kind: 'activity' as const,
            title: a.title,
            startDate: parseISO(a.due_date!),
            colour,
            hint: `${a.owner ?? 'TBC'} · due ${format(parseISO(a.due_date!), 'd MMM')}`,
            href: `/tracker#pillars`,
          };
        });
      return { label: `${p.num} · ${p.name}`, events };
    });

    const dayRow = {
      label: 'Recognised days',
      events: days.map<GanttEvent>((d) => ({
        id: `day:${d.id}`,
        kind: 'day' as const,
        title: d.name,
        startDate: parseISO(d.date),
        colour: COLOURS.day,
        hint: `${d.lead_time_tier} tier · ${d.priority} priority`,
        href: `/advocacy/day?id=${encodeURIComponent(d.id)}`,
      })),
    };

    const momentRow = {
      label: 'Principal moments',
      events: moments.map<GanttEvent>((m) => ({
        id: `moment:${m.id}`,
        kind: 'moment' as const,
        title: `${m.principal} · ${m.event_name}`,
        startDate: parseISO(m.date),
        endDate: m.end_date ? parseISO(m.end_date) : undefined,
        colour: COLOURS.moment,
        hint: m.location ?? '',
        href: `/advocacy/moment?id=${encodeURIComponent(m.id)}`,
      })),
    };

    return [...pillarRows, dayRow, momentRow];
  }, [pillars, activities, days, moments]);

  function offsetPct(date: Date): number {
    const diff = differenceInCalendarDays(date, rangeStart);
    return Math.max(0, Math.min(100, (diff / totalDays) * 100));
  }

  function widthPct(start: Date, end?: Date): number {
    const days = end ? differenceInCalendarDays(end, start) + 1 : 1;
    return Math.max(0.4, (days / totalDays) * 100);
  }

  const todayPct = offsetPct(today);

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[1100px]">
          {/* Month strip */}
          <div className="relative grid grid-cols-[200px_1fr] border-b border-border bg-surface-2">
            <div className="px-4 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Lane
            </div>
            <div className="relative h-[42px]">
              <div className="absolute inset-0 flex">
                {months.map((m) => (
                  <div
                    key={m.label}
                    className="flex items-center justify-start border-r border-border-soft px-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2 last:border-r-0"
                    style={{ width: `${m.widthPct}%` }}
                  >
                    {m.label}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Lanes */}
          {rows.map((row, rowIdx) => {
            const lanesByEvent = layoutLanes(row.events);
            const laneCount = Math.max(1, lanesByEvent.maxLane + 1);
            const laneHeight = 28;
            const padY = 12;
            const rowHeight = laneCount * laneHeight + padY * 2;
            return (
              <div
                key={row.label}
                className={`grid grid-cols-[200px_1fr] border-b border-border-soft last:border-b-0 ${rowIdx % 2 === 0 ? '' : 'bg-surface-2/30'}`}
              >
                <div className="border-r border-border-soft px-4 py-3 font-mono text-[11px] uppercase tracking-[0.06em] text-text-2">
                  {row.label}
                </div>
                <div className="relative" style={{ height: rowHeight }}>
                  {/* Today indicator */}
                  {todayPct >= 0 && todayPct <= 100 && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent"
                      style={{ left: `${todayPct}%` }}
                    />
                  )}
                  {row.events.length === 0 ? (
                    <p className="absolute left-3 top-3 font-mono text-[11px] text-muted">
                      Nothing scheduled.
                    </p>
                  ) : (
                    row.events.map((ev) => {
                      const lane = lanesByEvent.assignment.get(ev.id) ?? 0;
                      const left = offsetPct(ev.startDate);
                      const width = widthPct(ev.startDate, ev.endDate);
                      const top = padY + lane * laneHeight;
                      if (left >= 100) return null; // beyond range
                      return (
                        <a
                          key={ev.id}
                          href={ev.href}
                          title={`${ev.title} — ${ev.hint}`}
                          className="absolute flex items-center overflow-hidden rounded-sm px-2 text-[11.5px] font-bold text-white shadow-sm transition-opacity hover:opacity-90"
                          style={{
                            left: `${left}%`,
                            width: `max(36px, ${width}%)`,
                            top,
                            height: laneHeight - 4,
                            background: ev.colour.bg,
                            color: ev.colour.text,
                          }}
                        >
                          <span className="truncate">
                            {format(ev.startDate, 'd MMM')} · {ev.title}
                          </span>
                        </a>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="border-t border-border bg-surface-2 px-4 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
        ← Today is the vertical accent line · scroll horizontally if needed
      </p>
    </div>
  );
}

/*
  Pack events into vertical lanes so overlapping bars don't sit on top of each
  other. Greedy left-to-right: each event takes the first lane whose previous
  occupant has ended.
*/
function layoutLanes(events: GanttEvent[]): {
  assignment: Map<string, number>;
  maxLane: number;
} {
  const sorted = [...events].sort(
    (a, b) => a.startDate.getTime() - b.startDate.getTime(),
  );
  const laneEnds: number[] = []; // unix ms of the rightmost occupied position per lane
  const assignment = new Map<string, number>();
  for (const ev of sorted) {
    const startMs = ev.startDate.getTime();
    const endMs = (ev.endDate ?? ev.startDate).getTime();
    let placed = false;
    for (let lane = 0; lane < laneEnds.length; lane++) {
      if (laneEnds[lane] < startMs) {
        laneEnds[lane] = endMs;
        assignment.set(ev.id, lane);
        placed = true;
        break;
      }
    }
    if (!placed) {
      laneEnds.push(endMs);
      assignment.set(ev.id, laneEnds.length - 1);
    }
  }
  return { assignment, maxLane: Math.max(0, laneEnds.length - 1) };
}
