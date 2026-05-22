import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  isPast,
  isSameDay,
  isToday,
  isTomorrow,
  isThisWeek,
} from 'date-fns';
import { PageShell } from './PageShell';
import { supabase } from '../lib/supabase';
import type { Tables } from '../lib/database.types';

type Pillar = Tables<'pillars'>;
type Activity = Tables<'workstreams'>;
type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;
type GrantCycle = Tables<'grant_cycles'>;
type Partner = Tables<'partners'>;

/*
  Unified delivery calendar at /calendar. Four views over the same dataset:

    - Calendar  : Google-style month grid. FullCalendar dayGridMonth with
                  heavy CSS overrides to match the Google Calendar dark
                  aesthetic — round event chips with a bullet dot, today
                  circled, custom toolbar.
    - List      : FullCalendar listMonth. Chronological agenda.
    - Gantt     : Custom horizontal swim-lane timeline.
    - Tasks     : Pending activities grouped by due-date bucket (overdue,
                  today, this week, later). Read-only checklist view.
*/

type ViewKey = 'calendar' | 'list' | 'gantt' | 'tasks';

const VIEW_BUTTONS: Array<{ key: ViewKey; label: string }> = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'list', label: 'List' },
  { key: 'gantt', label: 'Gantt' },
  { key: 'tasks', label: 'Tasks' },
];

const COLOURS = {
  activity_on_track: { bg: '#16a34a', text: '#ffffff' },
  activity_at_risk: { bg: '#f59e0b', text: '#ffffff' },
  activity_blocked: { bg: '#ef4444', text: '#ffffff' },
  activity_done: { bg: '#3b82f6', text: '#ffffff' },
  day: { bg: '#8b5cf6', text: '#ffffff' },
  moment: { bg: '#2563eb', text: '#ffffff' },
  grant_open: { bg: '#0ea5e9', text: '#ffffff' },
  grant_close: { bg: '#dc2626', text: '#ffffff' },
  grant_decision: { bg: '#9333ea', text: '#ffffff' },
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
  const [cycles, setCycles] = useState<GrantCycle[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const [pillarsR, activitiesR, daysR, momentsR, cyclesR, partnersR] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase
        .from('workstreams')
        .select('*')
        .not('due_date', 'is', null)
        .order('due_date'),
      supabase.from('recognised_days').select('*').order('date'),
      supabase.from('principal_moments').select('*').order('date'),
      supabase.from('grant_cycles').select('*').order('application_close'),
      supabase.from('partners').select('id,name').order('name'),
    ]);
    const err =
      pillarsR.error ??
      activitiesR.error ??
      daysR.error ??
      momentsR.error ??
      cyclesR.error ??
      partnersR.error;
    if (err) {
      setError(err.message);
      return;
    }
    setPillars(pillarsR.data ?? []);
    setActivities(activitiesR.data ?? []);
    setDays(daysR.data ?? []);
    setMoments(momentsR.data ?? []);
    setCycles((cyclesR.data ?? []) as GrantCycle[]);
    setPartners((partnersR.data ?? []) as Partner[]);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Free-text search across all event types. Matches title, owner/principal,
  // notes, partner name, etc. Empty query returns the dataset unchanged.
  const q = search.trim().toLowerCase();
  const pillarById = useMemo(() => new Map(pillars.map((p) => [p.id, p])), [pillars]);
  const partnerById = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);

  const filteredActivities = useMemo(() => {
    if (!q) return activities;
    return activities.filter((a) => {
      const pillar = pillarById.get(a.pillar_id);
      return (
        a.title.toLowerCase().includes(q) ||
        (a.owner ?? '').toLowerCase().includes(q) ||
        (a.note ?? '').toLowerCase().includes(q) ||
        (a.track_or_theme ?? '').toLowerCase().includes(q) ||
        (pillar?.name ?? '').toLowerCase().includes(q) ||
        (pillar?.num ?? '').toLowerCase().includes(q)
      );
    });
  }, [q, activities, pillarById]);

  const filteredDays = useMemo(() => {
    if (!q) return days;
    return days.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.why_it_matters ?? '').toLowerCase().includes(q) ||
        (d.messaging_angle ?? '').toLowerCase().includes(q) ||
        (d.notes ?? '').toLowerCase().includes(q) ||
        (d.owner ?? '').toLowerCase().includes(q),
    );
  }, [q, days]);

  const filteredMoments = useMemo(() => {
    if (!q) return moments;
    return moments.filter(
      (m) =>
        m.principal.toLowerCase().includes(q) ||
        m.event_name.toLowerCase().includes(q) ||
        (m.location ?? '').toLowerCase().includes(q) ||
        (m.notes ?? '').toLowerCase().includes(q),
    );
  }, [q, moments]);

  const filteredCycles = useMemo(() => {
    if (!q) return cycles;
    return cycles.filter((c) => {
      const partner = c.partner_id ? partnerById.get(c.partner_id) : null;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q) ||
        (partner?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [q, cycles, partnerById]);

  const totalMatches =
    filteredActivities.length +
    filteredDays.length +
    filteredMoments.length +
    filteredCycles.length;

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
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-text-2">Calendar</p>
          <h1 className="text-[28px] font-extrabold tracking-[-0.02em] text-text">
            Across the delivery
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput value={search} onChange={setSearch} />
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
      </div>

      {q && (
        <p className="mb-3 font-mono text-[11px] text-text-2">
          {totalMatches === 0
            ? 'No matches for '
            : `${totalMatches} match${totalMatches === 1 ? '' : 'es'} for `}
          <span className="text-accent">"{search.trim()}"</span>
          {totalMatches === 0 && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="ml-3 underline transition-colors hover:text-accent"
            >
              Clear
            </button>
          )}
        </p>
      )}

      {!loaded ? (
        <div className="card mt-2 h-[520px] animate-pulse" />
      ) : view === 'calendar' ? (
        <CalendarGridView
          pillars={pillars}
          activities={filteredActivities}
          days={filteredDays}
          moments={filteredMoments}
          cycles={filteredCycles}
          partners={partners}
        />
      ) : view === 'list' ? (
        <CalendarListView
          pillars={pillars}
          activities={filteredActivities}
          days={filteredDays}
          moments={filteredMoments}
          cycles={filteredCycles}
          partners={partners}
        />
      ) : view === 'gantt' ? (
        <GanttPanel
          pillars={pillars}
          activities={filteredActivities}
          days={filteredDays}
          moments={filteredMoments}
        />
      ) : (
        <TasksView pillars={pillars} activities={filteredActivities} />
      )}

      <Legend />
    </div>
  );
}

/*
  Free-text search input. Lives next to the view toggle in the header.
  Filters every entity type (activities, recognised days, principal moments,
  grant cycles) by title / owner / notes / partner name. Empty query is a
  no-op — the calendar shows everything.
*/
function SearchInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted">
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
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search activities, partners, days…"
        aria-label="Search calendar"
        className="h-[34px] w-full min-w-[220px] rounded-md border border-border bg-surface pl-8 pr-8 text-[12.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none sm:w-[280px]"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-text"
        >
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
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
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
    { colour: COLOURS.grant_open.bg, label: 'Grant cycle · opens' },
    { colour: COLOURS.grant_close.bg, label: 'Grant cycle · closes' },
    { colour: COLOURS.grant_decision.bg, label: 'Grant cycle · decision' },
  ];
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[10px] uppercase tracking-[0.06em] text-text-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span
            className="block h-2 w-2 rounded-full"
            style={{ background: i.colour }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Shared event builder
// -----------------------------------------------------------------------------

function buildEvents(
  pillars: Pillar[],
  activities: Activity[],
  days: RecognisedDay[],
  moments: PrincipalMoment[],
  cycles: GrantCycle[],
  partners: Partner[],
): EventInput[] {
  const partnerById = new Map(partners.map((p) => [p.id, p]));
  const pillarById = new Map(pillars.map((p) => [p.id, p]));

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
    title: d.name,
    start: d.date,
    allDay: true,
    backgroundColor: COLOURS.day.bg,
    borderColor: COLOURS.day.bg,
    textColor: COLOURS.day.text,
    extendedProps: { kind: 'day' as const, id: d.id },
  }));

  const momentEvents: EventInput[] = moments.map((m) => ({
    id: `moment:${m.id}`,
    title: `${m.principal} · ${m.event_name}`,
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

  // Grant cycles emit 1-3 events per row: open / close / decision.
  const cycleEvents: EventInput[] = [];
  for (const c of cycles) {
    const partnerName = c.partner_id ? partnerById.get(c.partner_id)?.name ?? '' : '';
    const prefix = partnerName ? `${partnerName} · ` : '';
    if (c.application_open) {
      cycleEvents.push({
        id: `cycle-open:${c.id}`,
        title: `${prefix}${c.name} · opens`,
        start: c.application_open,
        allDay: true,
        backgroundColor: COLOURS.grant_open.bg,
        borderColor: COLOURS.grant_open.bg,
        textColor: COLOURS.grant_open.text,
        extendedProps: { kind: 'cycle' as const, id: c.id },
      });
    }
    cycleEvents.push({
      id: `cycle-close:${c.id}`,
      title: `${prefix}${c.name} · closes`,
      start: c.application_close,
      allDay: true,
      backgroundColor: COLOURS.grant_close.bg,
      borderColor: COLOURS.grant_close.bg,
      textColor: COLOURS.grant_close.text,
      extendedProps: { kind: 'cycle' as const, id: c.id },
    });
    if (c.decision_date) {
      cycleEvents.push({
        id: `cycle-decision:${c.id}`,
        title: `${prefix}${c.name} · decision`,
        start: c.decision_date,
        allDay: true,
        backgroundColor: COLOURS.grant_decision.bg,
        borderColor: COLOURS.grant_decision.bg,
        textColor: COLOURS.grant_decision.text,
        extendedProps: { kind: 'cycle' as const, id: c.id },
      });
    }
  }

  return [...activityEvents, ...dayEvents, ...momentEvents, ...cycleEvents];
}

function handleEventClick(arg: EventClickArg) {
  const kind = arg.event.extendedProps.kind as 'activity' | 'day' | 'moment' | 'cycle';
  const id = arg.event.extendedProps.id as string;
  arg.jsEvent.preventDefault();
  if (kind === 'activity') {
    window.location.href = `/tracker#pillars`;
  } else if (kind === 'day') {
    window.location.href = `/advocacy/day?id=${encodeURIComponent(id)}`;
  } else if (kind === 'moment') {
    window.location.href = `/advocacy/moment?id=${encodeURIComponent(id)}`;
  } else {
    // Grant cycle — jump to the pipeline section for now; admins can edit
    // cycles from the partner edit modal.
    window.location.href = `/tracker#pipeline`;
  }
}

// -----------------------------------------------------------------------------
// Calendar grid view (Google Calendar style)
// -----------------------------------------------------------------------------

function CalendarGridView(props: {
  pillars: Pillar[];
  activities: Activity[];
  days: RecognisedDay[];
  moments: PrincipalMoment[];
  cycles: GrantCycle[];
  partners: Partner[];
}) {
  const events = useMemo(
    () => buildEvents(props.pillars, props.activities, props.days, props.moments, props.cycles, props.partners),
    [props.pillars, props.activities, props.days, props.moments, props.cycles, props.partners],
  );

  const ref = useRef<FullCalendar | null>(null);
  const [title, setTitle] = useState('');

  // Update the title from the FullCalendar API after each nav.
  function refreshTitle() {
    const api = ref.current?.getApi();
    if (api) setTitle(api.view.title);
  }

  useEffect(() => {
    const id = window.setTimeout(refreshTitle, 0);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="fc-google card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              ref.current?.getApi().today();
              refreshTitle();
            }}
            className="rounded-full border border-border bg-surface px-4 py-1.5 text-[12.5px] font-semibold text-text transition-colors hover:bg-surface-2"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => {
              ref.current?.getApi().prev();
              refreshTitle();
            }}
            aria-label="Previous month"
            className="ml-2 flex h-8 w-8 items-center justify-center rounded-full text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              ref.current?.getApi().next();
              refreshTitle();
            }}
            aria-label="Next month"
            className="flex h-8 w-8 items-center justify-center rounded-full text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
          <p className="ml-3 text-[18px] font-bold text-text">{title}</p>
        </div>
      </div>

      <div className="bg-surface">
        <FullCalendar
          ref={ref}
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={false}
          events={events}
          eventClick={handleEventClick}
          datesSet={refreshTitle}
          height="auto"
          firstDay={1}
          fixedWeekCount={true}
          showNonCurrentDates={true}
          dayMaxEventRows={4}
          eventDisplay="block"
          displayEventTime={false}
          dayHeaderFormat={{ weekday: 'short' }}
        />
      </div>

      {/* Google-Calendar-flavoured styling. Scoped to .fc-google. */}
      <style>{`
        .fc-google .fc {
          font-family: var(--font-sans);
          --fc-border-color: var(--color-border);
          --fc-today-bg-color: transparent;
          --fc-page-bg-color: var(--color-surface);
          --fc-neutral-bg-color: var(--color-surface);
          --fc-list-event-hover-bg-color: var(--color-surface-2);
          color: var(--color-text);
          background: var(--color-surface);
        }

        /* Column headers: MON TUE WED…
           Distinct strip above the date grid. In dark mode the default
           text-2 fades too far against the canvas; bump to text + slightly
           heavier weight so the labels read as a clear table header. */
        .fc-google .fc-col-header {
          background: var(--color-surface-2);
        }
        .fc-google .fc-col-header-cell {
          background: var(--color-surface-2);
          border-color: var(--color-border);
        }
        .fc-google .fc-col-header-cell-cushion {
          padding: 10px 6px;
          font-family: var(--font-mono);
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--color-text);
          text-decoration: none;
          opacity: 0.9;
        }

        /* Day cells */
        .fc-google .fc-daygrid-day {
          background: var(--color-surface);
          border-color: var(--color-border);
        }
        .fc-google .fc-day-other .fc-daygrid-day-top {
          opacity: 0.4;
        }
        .fc-google .fc-daygrid-day-top {
          padding: 4px 8px;
          flex-direction: row;
        }
        .fc-google .fc-daygrid-day-number {
          color: var(--color-text);
          font-size: 12.5px;
          font-weight: 500;
          padding: 4px 6px;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 26px;
          height: 26px;
          border-radius: 9999px;
        }

        /* Today: filled blue circle around the date number. */
        .fc-google .fc-day-today .fc-daygrid-day-number {
          background: var(--color-accent);
          color: #fff;
          font-weight: 600;
        }

        /* Events */
        .fc-google .fc-event {
          border: 0;
          border-radius: 6px;
          padding: 2px 6px;
          margin: 1px 4px;
          font-size: 11.5px;
          font-weight: 500;
          line-height: 1.35;
          cursor: pointer;
          opacity: 0.96;
        }
        .fc-google .fc-event:hover { opacity: 1; }
        .fc-google .fc-event-title {
          font-weight: 500;
          padding: 0;
        }

        /* "More" link */
        .fc-google .fc-daygrid-more-link {
          color: var(--color-text-2);
          font-family: var(--font-mono);
          font-size: 10.5px;
          letter-spacing: 0.04em;
          text-transform: lowercase;
          padding: 2px 6px;
        }
        .fc-google .fc-daygrid-more-link:hover { color: var(--color-accent); }

        /* List view */
        .fc-google .fc-list {
          border-color: var(--color-border);
        }
        .fc-google .fc-list-day-cushion {
          background: var(--color-surface-2) !important;
          font-family: var(--font-mono);
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--color-text-2);
        }
        .fc-google .fc-list-event:hover td {
          background: var(--color-surface-2);
        }
        .fc-google .fc-list-event-dot {
          border-color: currentColor;
        }

        /* Dark mode tweaks — our surface tokens already flip, but cell
           backgrounds in FullCalendar need a nudge. */
        :where(.dark) .fc-google .fc-day-other {
          background: rgba(255,255,255,0.02);
        }
      `}</style>
    </div>
  );
}

// -----------------------------------------------------------------------------
// List view (Google-style agenda)
// -----------------------------------------------------------------------------

function CalendarListView(props: {
  pillars: Pillar[];
  activities: Activity[];
  days: RecognisedDay[];
  moments: PrincipalMoment[];
  cycles: GrantCycle[];
  partners: Partner[];
}) {
  const events = useMemo(
    () => buildEvents(props.pillars, props.activities, props.days, props.moments, props.cycles, props.partners),
    [props.pillars, props.activities, props.days, props.moments, props.cycles, props.partners],
  );

  return (
    <div className="fc-google card overflow-hidden bg-surface">
      <FullCalendar
        plugins={[listPlugin, interactionPlugin]}
        initialView="listMonth"
        headerToolbar={{ left: 'prev,next today', center: 'title', right: '' }}
        events={events}
        eventClick={handleEventClick}
        height="auto"
        displayEventTime={false}
      />

      <style>{`
        .fc-google .fc-toolbar { padding: 12px 16px; }
        .fc-google .fc-toolbar-title {
          font-size: 18px;
          font-weight: 700;
          color: var(--color-text);
        }
        .fc-google .fc-button {
          background: var(--color-surface);
          color: var(--color-text);
          border: 1px solid var(--color-border);
          border-radius: 9999px;
          padding: 4px 12px;
          font-size: 12.5px;
          font-weight: 500;
          box-shadow: none;
          text-transform: capitalize;
        }
        .fc-google .fc-button:hover {
          background: var(--color-surface-2);
        }
        .fc-google .fc-button-primary:not(:disabled).fc-button-active,
        .fc-google .fc-button-primary:not(:disabled):active {
          background: var(--color-accent);
          color: #fff;
          border-color: var(--color-accent);
        }
      `}</style>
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

  const months = useMemo(() => {
    const out: Array<{ label: string; widthPct: number }> = [];
    let cursor = rangeStart;
    while (cursor <= rangeEnd) {
      const monthEnd = endOfMonth(cursor);
      const span = differenceInCalendarDays(monthEnd, cursor) + 1;
      out.push({
        label: format(cursor, 'MMM yyyy'),
        widthPct: (span / totalDays) * 100,
      });
      cursor = addMonths(cursor, 1);
    }
    return out;
  }, [rangeStart, rangeEnd, totalDays]);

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
          <div className="grid grid-cols-[200px_1fr] border-b border-border bg-surface-2">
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

          {rows.map((row, rowIdx) => {
            const lanesByEvent = layoutLanes(row.events);
            const laneCount = Math.max(1, lanesByEvent.maxLane + 1);
            const laneHeight = 26;
            const padY = 10;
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
                      if (left >= 100) return null;
                      return (
                        <a
                          key={ev.id}
                          href={ev.href}
                          title={`${ev.title} — ${ev.hint}`}
                          className="absolute flex items-center overflow-hidden rounded-sm px-2 text-[11px] font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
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
        Today is the vertical accent line · scroll horizontally if needed
      </p>
    </div>
  );
}

function layoutLanes(events: GanttEvent[]): {
  assignment: Map<string, number>;
  maxLane: number;
} {
  const sorted = [...events].sort(
    (a, b) => a.startDate.getTime() - b.startDate.getTime(),
  );
  const laneEnds: number[] = [];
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

// -----------------------------------------------------------------------------
// Tasks view (Google Tasks-style checklist)
// -----------------------------------------------------------------------------

interface TaskGroup {
  key: string;
  label: string;
  tone: 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'undated';
  tasks: TaskRow[];
}

interface TaskRow {
  id: string;
  title: string;
  due: Date | null;
  owner: string;
  pillarLabel: string;
  status: string;
  href: string;
}

function bucketise(activities: Activity[], pillars: Pillar[]): TaskGroup[] {
  const today = startOfDay(new Date());
  const pillarById = new Map(pillars.map((p) => [p.id, p]));

  const groups: Record<string, TaskGroup> = {
    overdue: { key: 'overdue', label: 'Overdue', tone: 'overdue', tasks: [] },
    today: { key: 'today', label: 'Today', tone: 'today', tasks: [] },
    tomorrow: { key: 'tomorrow', label: 'Tomorrow', tone: 'tomorrow', tasks: [] },
    week: { key: 'week', label: 'This week', tone: 'week', tasks: [] },
    later: { key: 'later', label: 'Later', tone: 'later', tasks: [] },
    undated: { key: 'undated', label: 'Undated', tone: 'undated', tasks: [] },
  };

  for (const a of activities) {
    if (a.status === 'done') continue;
    const due = a.due_date ? parseISO(a.due_date) : null;
    const pillar = pillarById.get(a.pillar_id);
    const row: TaskRow = {
      id: a.id,
      title: a.title,
      due,
      owner: a.owner ?? 'TBC',
      pillarLabel: pillar ? `${pillar.num} · ${pillar.name}` : a.pillar_id,
      status: a.status,
      href: '/tracker#pillars',
    };

    if (!due) {
      groups.undated.tasks.push(row);
    } else if (isPast(due) && !isSameDay(due, today)) {
      groups.overdue.tasks.push(row);
    } else if (isToday(due)) {
      groups.today.tasks.push(row);
    } else if (isTomorrow(due)) {
      groups.tomorrow.tasks.push(row);
    } else if (isThisWeek(due, { weekStartsOn: 1 })) {
      groups.week.tasks.push(row);
    } else {
      groups.later.tasks.push(row);
    }
  }

  // Order tasks within each bucket by due date asc.
  for (const g of Object.values(groups)) {
    g.tasks.sort((a, b) => {
      if (!a.due && !b.due) return 0;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due.getTime() - b.due.getTime();
    });
  }

  return [
    groups.overdue,
    groups.today,
    groups.tomorrow,
    groups.week,
    groups.later,
    groups.undated,
  ].filter((g) => g.tasks.length > 0);
}

function TasksView({
  pillars,
  activities,
}: {
  pillars: Pillar[];
  activities: Activity[];
}) {
  const groups = useMemo(() => bucketise(activities, pillars), [activities, pillars]);
  const totalPending = useMemo(
    () => activities.filter((a) => a.status !== 'done').length,
    [activities],
  );

  if (groups.length === 0) {
    return (
      <div className="card flex h-[280px] flex-col items-center justify-center px-8 text-center">
        <p className="kicker mb-2 text-status-on-track">All clear</p>
        <p className="text-[14px] text-text-2">
          No pending activities. Good time to plan the next one.
        </p>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-5 py-3">
        <p className="kicker">My tasks</p>
        <span className="font-mono text-[11px] text-text-2">
          {totalPending} pending
        </span>
      </div>

      <div className="divide-y divide-border-soft">
        {groups.map((g) => (
          <TaskGroupBlock key={g.key} group={g} />
        ))}
      </div>
    </div>
  );
}

function TaskGroupBlock({ group }: { group: TaskGroup }) {
  const toneClass = {
    overdue: 'text-status-blocked',
    today: 'text-accent',
    tomorrow: 'text-status-at-risk',
    week: 'text-text',
    later: 'text-text-2',
    undated: 'text-muted',
  }[group.tone];

  return (
    <div>
      <div className="flex items-center justify-between px-5 py-3">
        <p className={`font-mono text-[10.5px] uppercase tracking-[0.12em] ${toneClass}`}>
          {group.label}
        </p>
        <span className="font-mono text-[10.5px] text-muted">
          {group.tasks.length}
        </span>
      </div>
      <ul className="px-2 pb-2">
        {group.tasks.map((t) => (
          <li key={t.id}>
            <a
              href={t.href}
              className="flex items-start gap-3 rounded-md px-3 py-2.5 transition-colors hover:bg-surface-2"
            >
              <span
                className="mt-1 block h-4 w-4 shrink-0 rounded-full border-2 border-border"
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-text leading-snug">
                  {t.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-text-2">
                  <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 uppercase tracking-[0.06em]">
                    {t.pillarLabel}
                  </span>
                  <StatusChip status={t.status} />
                  <span>{t.owner}</span>
                  {t.due && (
                    <span className={group.tone === 'overdue' ? 'text-status-blocked' : ''}>
                      · due {format(t.due, 'EEE d MMM')}
                    </span>
                  )}
                </div>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    on_track: { label: 'on track', cls: 'bg-status-on-track/15 text-status-on-track' },
    at_risk: { label: 'at risk', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    blocked: { label: 'blocked', cls: 'bg-status-blocked/15 text-status-blocked' },
    done: { label: 'done', cls: 'bg-status-done/15 text-status-done' },
  };
  const m = map[status] ?? { label: status, cls: 'bg-surface-3 text-text-2' };
  return (
    <span
      className={`rounded-full px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.1em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}
