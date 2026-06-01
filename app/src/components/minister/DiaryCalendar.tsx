import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';

/*
  Presentation-only FullCalendar wrapper for the unified Minister's diary
  (Phase 1, MD7). MinisterPage feeds events in; this component does no data
  fetching, no Supabase, and holds no business logic.

  Mirrors the app's existing calendar (advocacy/CalendarView): FullCalendar v6
  injects its own CSS, so there is no CSS import here, and the calendar is
  wrapped in the themed `card` container so it matches the rest of the app.
*/

export interface DiaryEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  colour: string; // engagementColour(...) or grey for redacted
  editable: boolean; // managers only
}

export function DiaryCalendar({
  events,
  onSelectEvent,
  onDatesSet,
}: {
  events: DiaryEvent[];
  onSelectEvent: (id: string) => void;
  onDatesSet: (startIso: string, endIso: string) => void;
}) {
  return (
    <div className="card p-4">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView="timeGridWeek"
        headerToolbar={{
          left: 'prev,next today',
          center: 'title',
          right: 'timeGridDay,timeGridWeek,dayGridMonth',
        }}
        buttonText={{ today: 'Today', day: 'Day', week: 'Week', month: 'Month' }}
        height="auto"
        nowIndicator
        slotMinTime="07:00:00"
        slotMaxTime="20:00:00"
        events={events.map((e) => ({
          id: e.id,
          title: e.title,
          start: e.start,
          end: e.end,
          backgroundColor: e.colour,
          borderColor: e.colour,
        }))}
        eventClick={(arg) => onSelectEvent(arg.event.id)}
        datesSet={(arg) => onDatesSet(arg.startStr, arg.endStr)}
      />
    </div>
  );
}
