import { useCallback, useEffect, useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import multiMonthPlugin from '@fullcalendar/multimonth';
import interactionPlugin from '@fullcalendar/interaction';
import type { EventInput, EventClickArg } from '@fullcalendar/core';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { RecognisedDayEditModal } from '../admin/RecognisedDayEditModal';
import { PrincipalMomentEditModal } from '../admin/PrincipalMomentEditModal';

type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;

/*
  12-month rolling calendar. Brief 2.2 + section 5.

  - Month view by default (dayGridMonth).
  - Toggles to a list view (listMonth) and a year-at-a-glance multi-month.
  - Recognised days are always shown, colour-coded by production status.
  - Principal moments render as a separate overlay layer that the user
    can toggle on or off.
  - Click any event to open its detail page.
*/

const STATUS_COLOURS: Record<string, { bg: string; text: string }> = {
  not_started: { bg: '#94a0b5', text: '#ffffff' },
  in_production: { bg: '#f59e0b', text: '#ffffff' },
  ready: { bg: '#16a34a', text: '#ffffff' },
  published: { bg: '#3b82f6', text: '#ffffff' },
  skipped: { bg: '#c1c8d4', text: '#1c2434' },
};

const MOMENT_COLOUR = { bg: '#2563eb', text: '#ffffff' };

const TIER_PREFIX: Record<string, string> = {
  big: '●●●',
  medium: '●●',
  small: '●',
};

type ViewKey = 'dayGridMonth' | 'listMonth' | 'multiMonthYear';

const VIEW_BUTTONS: Array<{ key: ViewKey; label: string }> = [
  { key: 'dayGridMonth', label: 'Month' },
  { key: 'listMonth', label: 'List' },
  { key: 'multiMonthYear', label: 'Year' },
];

export function CalendarPage() {
  return (
    <PageShell active="advocacy">
      <CalendarContent />
    </PageShell>
  );
}

function CalendarContent() {
  const { session, can } = useAuth();
  // Recognised days + principal moments live in the advocacy domain (p4).
  const canEdit = can.editAdvocacy();
  const canPropose = can.proposeAdvocacy();
  const isAdmin = canEdit;
  const [days, setDays] = useState<RecognisedDay[] | null>(null);
  const [moments, setMoments] = useState<PrincipalMoment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewKey>('dayGridMonth');
  const [showMoments, setShowMoments] = useState(true);
  const [addDayOpen, setAddDayOpen] = useState(false);
  const [addMomentOpen, setAddMomentOpen] = useState(false);

  const load = useCallback(async () => {
    const [daysR, momentsR] = await Promise.all([
      supabase.from('recognised_days').select('*').order('date'),
      supabase.from('principal_moments').select('*').order('date'),
    ]);
    if (daysR.error || momentsR.error) {
      setError(daysR.error?.message ?? momentsR.error?.message ?? 'Unknown error');
      return;
    }
    setDays(daysR.data ?? []);
    setMoments(momentsR.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const events = useMemo<EventInput[]>(() => {
    const dayEvents: EventInput[] =
      days?.map((d) => {
        const colour = STATUS_COLOURS[d.production_status] ?? STATUS_COLOURS.not_started;
        const tierMark = TIER_PREFIX[d.lead_time_tier] ?? '';
        return {
          id: `day:${d.id}`,
          title: `${tierMark}  ${d.name}`,
          start: d.date,
          allDay: true,
          backgroundColor: colour.bg,
          borderColor: colour.bg,
          textColor: colour.text,
          extendedProps: { kind: 'day' as const, id: d.id },
        };
      }) ?? [];

    if (!showMoments) return dayEvents;

    const momentEvents: EventInput[] = moments.map((m) => ({
      id: `moment:${m.id}`,
      title: `★ ${m.principal} · ${m.event_name}`,
      start: m.date,
      end: m.end_date ? addOneDay(m.end_date) : undefined,
      allDay: true,
      backgroundColor: MOMENT_COLOUR.bg,
      borderColor: MOMENT_COLOUR.bg,
      textColor: MOMENT_COLOUR.text,
      extendedProps: { kind: 'moment' as const, id: m.id },
    }));

    return [...dayEvents, ...momentEvents];
  }, [days, moments, showMoments]);

  function handleEventClick(arg: EventClickArg) {
    const kind = arg.event.extendedProps.kind as 'day' | 'moment';
    const id = arg.event.extendedProps.id as string;
    arg.jsEvent.preventDefault();
    window.location.href =
      kind === 'day' ? `/advocacy/day?id=${id}` : `/advocacy/moment?id=${id}`;
  }

  return (
    <div className="px-8 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <a
            href="/advocacy"
            className="kicker mb-2 inline-block text-muted transition-colors hover:text-accent"
          >
            ← Back to advocacy
          </a>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">Calendar</h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Recognised days for the next 12 months. Tier is shown by the dots
            before each title (●●● big, ●● medium, ● small). Click any event for
            its detail page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
            {VIEW_BUTTONS.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => setView(b.key)}
                className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
                  view === b.key
                    ? 'bg-text text-surface'
                    : 'text-text-2 hover:bg-surface-2 hover:text-text'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-[12px] text-text-2 transition-colors hover:bg-surface-2">
            <input
              type="checkbox"
              checked={showMoments}
              onChange={(e) => setShowMoments(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-accent"
            />
            <span className="font-mono uppercase tracking-[0.08em]">Principal moments</span>
          </label>

          {(canEdit || canPropose) && (
            <>
              <button
                type="button"
                onClick={() => setAddDayOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-[12px] font-medium text-text-2 transition-colors hover:border-text hover:bg-surface-2 hover:text-text"
              >
                <PlusIcon /> {canEdit ? 'Add day' : 'Propose day'}
              </button>
              <button
                type="button"
                onClick={() => setAddMomentOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border px-3 py-2 text-[12px] font-medium text-text-2 transition-colors hover:border-text hover:bg-surface-2 hover:text-text"
              >
                <PlusIcon /> {canEdit ? 'Add moment' : 'Propose moment'}
              </button>
            </>
          )}
        </div>
      </div>

      <RecognisedDayEditModal
        open={addDayOpen}
        onClose={() => setAddDayOpen(false)}
        mode="create"
        proposalMode={!canEdit && canPropose}
        currentUserId={session.user.id}
        onSaved={() => load()}
      />
      <PrincipalMomentEditModal
        open={addMomentOpen}
        onClose={() => setAddMomentOpen(false)}
        mode="create"
        proposalMode={!canEdit && canPropose}
        currentUserId={session.user.id}
        onSaved={() => load()}
      />

      <Legend showMoments={showMoments} />

      {error && (
        <p className="mt-3 rounded-md border border-border bg-surface-2 px-3 py-2.5 text-[12.5px] text-text">
          {error}
        </p>
      )}

      <div className="card mt-6 p-4">
        <FullCalendar
          key={view}
          plugins={[dayGridPlugin, listPlugin, multiMonthPlugin, interactionPlugin]}
          initialView={view}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: '',
          }}
          firstDay={1}
          height="auto"
          events={events}
          eventClick={handleEventClick}
          dayMaxEventRows={4}
          // Year view: show 4 cols on wide screens.
          multiMonthMaxColumns={view === 'multiMonthYear' ? 4 : 3}
        />
      </div>
    </div>
  );
}

function Legend({ showMoments }: { showMoments: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <LegendDot color="#94a0b5" label="Not started" />
      <LegendDot color="#f59e0b" label="In production" />
      <LegendDot color="#16a34a" label="Ready" />
      <LegendDot color="#3b82f6" label="Published" />
      <LegendDot color="#c1c8d4" label="Skipped" />
      {showMoments && (
        <>
          <span className="font-mono text-[10px] text-muted">·</span>
          <LegendDot color="#2563eb" label="Principal moment" />
        </>
      )}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
      <span
        className="block h-2.5 w-2.5 rounded-full"
        style={{ background: color }}
      />
      {label}
    </div>
  );
}

function addOneDay(iso: string): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function PlusIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}
