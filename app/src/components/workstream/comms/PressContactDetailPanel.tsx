import { format, parseISO } from 'date-fns';
import type { Tables } from '../../../lib/database.types';
import { DrillPanel } from '../DrillPanel';

type PressContact = Tables<'comms_press_contacts'>;

const SENTIMENT_TONES: Record<string, { label: string; cls: string }> = {
  friendly: { label: 'Friendly', cls: 'bg-status-on-track/15 text-status-on-track' },
  neutral: { label: 'Neutral', cls: 'bg-surface-3 text-text-2' },
  critical: { label: 'Critical', cls: 'bg-status-blocked/15 text-status-blocked' },
  unknown: { label: 'Unknown', cls: 'bg-surface-3 text-muted' },
};

/*
  Drill panel for a single press contact. Lighter than the others
  because the data model is flat — but a full-screen panel surfaces
  the notes and next-action prominently so the team sees them.
*/
export function PressContactDetailPanel({
  contact,
  onClose,
  isAdmin,
}: {
  contact: PressContact | null;
  onClose: () => void;
  isAdmin: boolean;
}) {
  if (!contact) return null;
  const sentiment = SENTIMENT_TONES[contact.sentiment] ?? {
    label: contact.sentiment,
    cls: 'bg-surface-3 text-text-2',
  };

  return (
    <DrillPanel
      open={true}
      onClose={onClose}
      size="md"
      header={
        <>
          <p className="kicker mb-1 text-text-2">
            Press contact
            <span className="mx-2 text-muted">·</span>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${sentiment.cls}`}
            >
              {sentiment.label}
            </span>
          </p>
          <h2
            className="text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-text"
            style={
              {
                viewTransitionName: `press-contact-name-${contact.id}`,
              } as React.CSSProperties
            }
          >
            {contact.name}
          </h2>
          {contact.outlet && (
            <p className="mt-1 font-mono text-[11.5px] text-text-2">{contact.outlet}</p>
          )}
        </>
      }
      headerActions={
        isAdmin ? (
          <a
            href="/admin/comms?tab=press"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
          >
            Edit
          </a>
        ) : null
      }
    >
      <div className="space-y-6 px-6 py-5">
        {/* Contact details grid */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FactTile label="Beat" value={contact.beat ?? '—'} />
          <FactTile
            label="Last contacted"
            value={
              contact.last_contacted_at
                ? format(parseISO(contact.last_contacted_at), 'd MMM yyyy')
                : '—'
            }
          />
          <FactTile label="Email" value={contact.email ?? '—'} mono />
          <FactTile label="Phone" value={contact.phone ?? '—'} mono />
        </section>

        {/* Next action */}
        {contact.next_action && (
          <section className="rounded-md border border-accent/30 bg-accent/5 p-4">
            <p className="kicker mb-1 text-accent">Next action</p>
            <p className="text-[14px] font-semibold text-text">{contact.next_action}</p>
          </section>
        )}

        {/* Notes */}
        {contact.notes && (
          <section>
            <p className="kicker mb-2 text-text-2">Notes</p>
            <p className="rounded-md border border-border-soft bg-surface-2 p-4 text-[13px] leading-relaxed text-text">
              {contact.notes}
            </p>
          </section>
        )}

        {!contact.next_action && !contact.notes && (
          <p className="rounded-md border border-border-soft bg-surface-2 px-4 py-6 text-center text-[12.5px] text-muted">
            No next action or notes recorded yet. Add some via{' '}
            {isAdmin ? (
              <a href="/admin/comms?tab=press" className="text-accent hover:underline">
                /admin/comms · Press CRM
              </a>
            ) : (
              <span>the admin Press CRM editor</span>
            )}
            .
          </p>
        )}
      </div>
    </DrillPanel>
  );
}

function FactTile({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-4 py-3">
      <p className="kicker text-text-2">{label}</p>
      <p
        className={`mt-0.5 text-[13px] font-bold text-text ${mono ? 'font-mono text-[12px]' : ''}`}
      >
        {value}
      </p>
    </div>
  );
}
