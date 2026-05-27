import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { ProposalBanner } from '../ui/ProposalBanner';
import { notifyProposers } from '../../lib/proposals';

type PrincipalMoment = Tables<'principal_moments'>;
type RecognisedDay = Tables<'recognised_days'>;

interface PrincipalMomentEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  moment?: PrincipalMoment;
  // When true, the modal stamps the row as publish_status='draft'.
  proposalMode?: boolean;
  currentUserId?: string;
  onSaved: (id?: string) => void;
}

const PRINCIPALS = ['Minister', 'VP', 'Chief Minister', 'Other'] as const;
const TPS = ['not_started', 'in_progress', 'ready', 'delivered'] as const;
const TPS_LABELS: Record<(typeof TPS)[number], string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  ready: 'Ready',
  delivered: 'Delivered',
};

export function PrincipalMomentEditModal({
  open,
  onClose,
  mode,
  moment,
  proposalMode = false,
  currentUserId,
  onSaved,
}: PrincipalMomentEditModalProps) {
  const [date, setDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [principal, setPrincipal] = useState<(typeof PRINCIPALS)[number]>('Minister');
  const [eventName, setEventName] = useState('');
  const [location, setLocation] = useState('');
  const [tps, setTps] = useState<(typeof TPS)[number]>('not_started');
  const [relatedDayIds, setRelatedDayIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [days, setDays] = useState<RecognisedDay[]>([]);
  const [daysFilter, setDaysFilter] = useState('');
  const [showAllDays, setShowAllDays] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load all recognised days once so we can show the link picker.
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('recognised_days')
      .select('id,date,name')
      .order('date')
      .then(({ data }) => {
        if (cancelled) return;
        setDays(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && moment) {
      setDate(moment.date);
      setEndDate(moment.end_date ?? '');
      setPrincipal((moment.principal as (typeof PRINCIPALS)[number]) ?? 'Minister');
      setEventName(moment.event_name);
      setLocation(moment.location ?? '');
      setTps((moment.talking_points_status as (typeof TPS)[number]) ?? 'not_started');
      setRelatedDayIds(moment.related_day_ids ?? []);
      setNotes(moment.notes ?? '');
    } else {
      setDate('');
      setEndDate('');
      setPrincipal('Minister');
      setEventName('');
      setLocation('');
      setTps('not_started');
      setRelatedDayIds([]);
      setNotes('');
    }
    setDaysFilter('');
    setShowAllDays(false);
    setError(null);
    setBusy(false);
  }, [open, mode, moment]);

  function toggleDay(id: string) {
    setRelatedDayIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );
  }

  // Filter the days list: by free-text and by date proximity (within 30 days
  // of the moment's date) unless the user has clicked "show all".
  const visibleDays = useMemo(() => {
    const q = daysFilter.trim().toLowerCase();
    let pool = days;
    if (!showAllDays && date) {
      const from = format(subDays(parseISO(date), 30), 'yyyy-MM-dd');
      const to = format(addDays(parseISO(date), 30), 'yyyy-MM-dd');
      pool = pool.filter((d) => d.date >= from && d.date <= to);
    }
    if (q) {
      pool = pool.filter((d) => d.name.toLowerCase().includes(q));
    }
    return pool;
  }, [days, daysFilter, showAllDays, date]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!date || !eventName.trim()) {
      setError('Date and event name are required.');
      return;
    }
    if (endDate && endDate < date) {
      setError('End date must be on or after the start date.');
      return;
    }
    setBusy(true);
    setError(null);

    const payload = {
      date,
      end_date: endDate || null,
      principal,
      event_name: eventName.trim(),
      location: location.trim() || null,
      talking_points_status: tps,
      related_day_ids: relatedDayIds.length > 0 ? relatedDayIds : null,
      notes: notes.trim() || null,
    };

    if (mode === 'create') {
      const insertPayload = proposalMode
        ? { ...payload, publish_status: 'draft' as const, proposed_by: currentUserId ?? null }
        : payload;
      const { data, error: dbError } = await supabase
        .from('principal_moments')
        .insert(insertPayload)
        .select('id')
        .single();
      setBusy(false);
      if (dbError) {
        setError(dbError.message);
        return;
      }
      if (proposalMode && data?.id) {
        void notifyProposers('principal_moments', data.id);
      }
      onSaved(data?.id);
      onClose();
    } else if (moment) {
      const { error: dbError } = await supabase
        .from('principal_moments')
        .update(payload)
        .eq('id', moment.id);
      setBusy(false);
      if (dbError) {
        setError(dbError.message);
        return;
      }
      onSaved(moment.id);
      onClose();
    }
  }

  async function handleDelete() {
    if (!moment) return;
    if (!window.confirm(`Delete the ${moment.principal} moment "${moment.event_name}"?`)) return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase
      .from('principal_moments')
      .delete()
      .eq('id', moment.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
    onClose();
  }

  const isPropose = proposalMode && mode === 'create';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isPropose
          ? 'Propose principal moment'
          : mode === 'create'
          ? 'New principal moment'
          : 'Edit principal moment'
      }
      subtitle={
        isPropose
          ? 'An advocacy publisher will review your suggestion before it lands on the calendar.'
          : mode === 'create'
          ? 'Add a speech moment to the calendar. Link any recognised days that fall on or near the date.'
          : 'Update the moment. Linked recognised days appear in its detail page and the related-days panels.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isPropose && <ProposalBanner />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_160px_1fr]">
          <Field label="Date" required>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className={inputClass}
            />
          </Field>
          <Field label="End date" hint="Optional, for multi-day events.">
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Principal" required>
            <select
              value={principal}
              onChange={(e) => setPrincipal(e.target.value as (typeof PRINCIPALS)[number])}
              className={inputClass}
            >
              {PRINCIPALS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.4fr_1fr]">
          <Field label="Event" required>
            <input
              type="text"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              required
              placeholder="Internet Governance Forum"
              className={inputClass}
            />
          </Field>
          <Field label="Location">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Freetown"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Talking points status">
          <select
            value={tps}
            onChange={(e) => setTps(e.target.value as (typeof TPS)[number])}
            className={inputClass}
          >
            {TPS.map((s) => (
              <option key={s} value={s}>
                {TPS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Linked recognised days"
          hint={
            showAllDays || !date
              ? 'Tick days that align with this moment.'
              : 'Showing days within 30 days of the moment. Use "show all" to widen.'
          }
        >
          <div className="rounded-md border border-border bg-surface">
            <div className="flex items-center gap-2 border-b border-border-soft px-3 py-2">
              <input
                type="text"
                value={daysFilter}
                onChange={(e) => setDaysFilter(e.target.value)}
                placeholder="Filter days by name"
                className="flex-1 bg-transparent text-[13px] text-text placeholder:text-dim focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowAllDays(!showAllDays)}
                className="kicker text-accent hover:opacity-80"
              >
                {showAllDays ? 'Show near date' : 'Show all'}
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto">
              {visibleDays.length === 0 ? (
                <p className="px-3 py-3 text-[12.5px] italic text-muted">
                  No days match. Try widening the filter.
                </p>
              ) : (
                visibleDays.map((d) => (
                  <label
                    key={d.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-border-soft px-3 py-2 text-[13px] text-text transition-colors last:border-b-0 hover:bg-surface-2"
                  >
                    <input
                      type="checkbox"
                      checked={relatedDayIds.includes(d.id)}
                      onChange={() => toggleDay(d.id)}
                      className="h-4 w-4 rounded accent-accent"
                    />
                    <span className="font-mono text-[10.5px] text-muted">
                      {format(parseISO(d.date), 'd MMM yyyy')}
                    </span>
                    <span>{d.name}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </Field>

        <Field label="Briefing notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={textareaClass}
            rows={3}
            placeholder="e.g. Talking points draft due 20 May. Overlaps with Global Accessibility Awareness Day."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && !proposalMode && (
              <Button type="button" variant="danger" onClick={handleDelete} disabled={busy}>
                Delete moment
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy
                ? 'Saving'
                : isPropose
                ? 'Submit for review'
                : mode === 'create'
                ? 'Create'
                : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
