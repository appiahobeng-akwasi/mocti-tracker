import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { StateBadge } from '../ui/StateBadge';
import { StatusChip } from '../ui/StatusChip';

type Event = Tables<'ministry_events'>;
type Pillar = Tables<'pillars'>;

const KINDS = ['general', 'official', 'site_visit', 'press', 'internal'] as const;
const VISIBILITY = ['public', 'staff', 'private'] as const;

/*
  Admin · /admin/ministry-events.

  Cross-pillar editor for ministry-wide events that don't fit cleanly
  under the per-pillar tooling. ministry_events surfaces on the main
  /calendar via Phase 3.H, so this is the page where comms-ish events,
  site visits, press milestones, etc. get added without involving the
  individual pillar editors.
*/
export function MinistryEventsPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <MinistryEvents />
      </div>
    </PageShell>
  );
}

function MinistryEvents() {
  const { session } = useAuth();
  const [events, setEvents] = useState<Event[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'edit'; event: Event }
  >({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const [eR, pR] = await Promise.all([
      supabase.from('ministry_events').select('*').order('start_at', { ascending: false }),
      supabase.from('pillars').select('*').order('id'),
    ]);
    if (eR.error || pR.error) {
      setError(eR.error?.message ?? pR.error?.message ?? 'Failed to load.');
      setLoading(false);
      return;
    }
    setEvents(eR.data ?? []);
    setPillars(pR.data ?? []);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pillarById = useMemo(() => new Map(pillars.map((p) => [p.id, p])), [pillars]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · Ministry events</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Ministry-wide calendar
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Cross-pillar events for the unified /calendar. Use this for site visits, press
            milestones, ministry-wide briefings, and anything that doesn't sit cleanly under one
            workstream.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ open: true, mode: 'create' })}
          className="inline-flex items-center gap-2 rounded-md bg-text px-4 py-2.5 text-[13px] font-semibold text-surface shadow-sm transition-opacity hover:opacity-90"
        >
          <PlusIcon /> Add event
        </button>
      </div>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <div className="card mt-8 overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="grid grid-cols-[1.3fr_2fr_1fr_1fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>When</div>
              <div>Title</div>
              <div>Kind · Pillar</div>
              <div>Visibility</div>
              <div></div>
            </div>

            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : events.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-muted">
                No ministry events yet. Hit "Add event" to start the calendar.
              </div>
            ) : (
              events.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setModal({ open: true, mode: 'edit', event: e })}
                  className="grid w-full grid-cols-[1.3fr_2fr_1fr_1fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                >
                  <div>
                    <p className="text-[13px] font-bold text-text">
                      {format(parseISO(e.start_at), 'EEE d MMM · HH:mm')}
                    </p>
                    {e.end_at && (
                      <p className="font-mono text-[10.5px] text-text-2">
                        until {format(parseISO(e.end_at), 'd MMM, HH:mm')}
                      </p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[13px] font-bold text-text">{e.title}</p>
                      {e.publish_status !== 'published' && <StatusChip status={e.publish_status} />}
                    </div>
                    {e.location && (
                      <p className="truncate font-mono text-[10.5px] text-text-2">{e.location}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
                      {e.kind}
                    </span>
                    {e.pillar_id && (
                      <span className="rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-accent">
                        {pillarById.get(e.pillar_id)?.num ?? e.pillar_id}
                      </span>
                    )}
                  </div>
                  <div>
                    <VisibilityBadge value={e.visibility} />
                  </div>
                  <div className="text-right">
                    <span className="kicker text-accent">Edit</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <EventEditModal
        open={modal.open}
        mode={modal.open ? modal.mode : 'create'}
        event={modal.open && modal.mode === 'edit' ? modal.event : undefined}
        pillars={pillars}
        currentUserId={session.user.id}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function VisibilityBadge({ value }: { value: string }) {
  const map: Record<string, { state: string; label: string }> = {
    public: { state: 'done', label: 'public' },
    staff: { state: 'on_track', label: 'staff' },
    private: { state: 'dim', label: 'private' },
  };
  const entry = map[value] ?? { state: 'dim', label: value };
  return <StateBadge state={entry.state} label={entry.label} />;
}

function EventEditModal({
  open,
  mode,
  event,
  pillars,
  currentUserId,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  event?: Event;
  pillars: Pillar[];
  currentUserId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<string>('general');
  const [pillarId, setPillarId] = useState<string>('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<string>('staff');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && event) {
      setTitle(event.title);
      setKind(event.kind);
      setPillarId(event.pillar_id ?? '');
      setStartAt(event.start_at.slice(0, 16));
      setEndAt(event.end_at ? event.end_at.slice(0, 16) : '');
      setLocation(event.location ?? '');
      setDescription(event.description ?? '');
      setVisibility(event.visibility);
    } else {
      setTitle('');
      setKind('general');
      setPillarId('');
      setStartAt('');
      setEndAt('');
      setLocation('');
      setDescription('');
      setVisibility('staff');
    }
    setError(null);
    setBusy(false);
  }, [open, mode, event]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startAt) {
      setError('Title and start time are required.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      title: title.trim(),
      kind,
      pillar_id: pillarId || null,
      start_at: new Date(startAt).toISOString(),
      end_at: endAt ? new Date(endAt).toISOString() : null,
      location: location.trim() || null,
      description: description.trim() || null,
      visibility,
    };
    let dbError;
    if (mode === 'create') {
      ({ error: dbError } = await supabase
        .from('ministry_events')
        .insert({ ...payload, published_by: currentUserId }));
    } else if (event) {
      ({ error: dbError } = await supabase
        .from('ministry_events')
        .update(payload)
        .eq('id', event.id));
    }
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  async function handleDelete() {
    if (!event) return;
    if (!window.confirm(`Delete "${event.title}"? This cannot be undone.`)) return;
    setBusy(true);
    const { error: dbError } = await supabase.from('ministry_events').delete().eq('id', event.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'New ministry event' : 'Edit ministry event'}
      subtitle={
        mode === 'create'
          ? 'Add a cross-pillar event to the unified calendar.'
          : 'Update the event. It flows through to the main /calendar.'
      }
    >
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g. Minister's site visit to Bo District"
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Kind" required>
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputClass}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Visibility" required>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className={inputClass}
            >
              {VISIBILITY.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Start" required>
            <input
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              required
              className={inputClass}
            />
          </Field>
          <Field label="End">
            <input
              type="datetime-local"
              value={endAt}
              onChange={(e) => setEndAt(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Pillar" hint="Optional — leave empty for ministry-wide events.">
          <select
            value={pillarId}
            onChange={(e) => setPillarId(e.target.value)}
            className={inputClass}
          >
            <option value="">— Ministry-wide</option>
            {pillars.map((p) => (
              <option key={p.id} value={p.id}>
                {p.num} · {p.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Location">
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Freetown · DSTI HQ"
            className={inputClass}
          />
        </Field>

        <Field label="Description">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Optional context, agenda, attendees."
            className={textareaClass}
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && (
              <Button type="button" variant="danger" onClick={handleDelete} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : mode === 'create' ? 'Create' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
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
