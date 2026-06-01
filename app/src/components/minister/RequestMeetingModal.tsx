import { useEffect, useState, type FormEvent } from 'react';
import { format } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { notifyMinisterBooking } from '../../lib/proposals';
import { ENGAGEMENT_TYPES, ENGAGEMENT_LABEL } from '../../lib/minister/diary';

export function RequestMeetingModal({
  open,
  onClose,
  defaultDate,
  userId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  defaultDate: string | null;
  userId: string;
  onSaved: () => void;
}) {
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('10:30');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [engagementType, setEngagementType] = useState('');
  const [confidential, setConfidential] = useState(false);
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(defaultDate ?? format(new Date(), 'yyyy-MM-dd'));
    setStartTime('10:00');
    setEndTime('10:30');
    setPurpose('');
    setNotes('');
    setEngagementType('');
    setConfidential(false);
    setLocation('');
    setError(null);
    setBusy(false);
  }, [open, defaultDate]);

  if (!open) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!date || !purpose.trim() || !engagementType) {
      setError('Date, engagement type and purpose are required.');
      return;
    }
    const startIso = new Date(`${date}T${startTime}:00`).toISOString();
    const endIso = new Date(`${date}T${endTime}:00`).toISOString();
    if (new Date(endIso) <= new Date(startIso)) {
      setError('End time must be after start time.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: dbError } = await supabase
      .from('minister_bookings')
      .insert({
        start_at: startIso,
        end_at: endIso,
        purpose: purpose.trim(),
        notes: notes.trim() || null,
        requested_by: userId,
        engagement_type: engagementType,
        confidential,
        location: location.trim() || null,
      })
      .select('id')
      .maybeSingle();
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    // Fire-and-forget: ping the managers + admins via Resend.
    if (data?.id) {
      void notifyMinisterBooking(data.id, 'submitted');
    }
    onSaved();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative z-10 h-full w-full overflow-y-auto bg-surface shadow-2xl sm:w-[420px]">
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-[20px] font-extrabold tracking-[-0.01em] text-text">
            Request a meeting
          </h2>
          <p className="mt-1 text-[12.5px] text-text-2">
            The Minister's calendar manager will review and confirm.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Date *
            </label>
            <input
              type="date"
              value={date}
              required
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                Start
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                End
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">Engagement type *</label>
            <select required value={engagementType} onChange={(e) => setEngagementType(e.target.value)}
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text focus:border-accent focus:outline-none">
              <option value="" disabled>Choose…</option>
              {ENGAGEMENT_TYPES.map((t) => <option key={t} value={t}>{ENGAGEMENT_LABEL[t]}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">Location</label>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Room / venue (optional)"
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none" />
          </div>
          <label className="flex items-center gap-2 text-[12.5px] text-text-2">
            <input type="checkbox" checked={confidential} onChange={(e) => setConfidential(e.target.checked)} />
            Confidential — hide the purpose from everyone but the calendar office
          </label>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Purpose *
            </label>
            <input
              type="text"
              value={purpose}
              required
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Brief on AI policy launch"
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Optional context, attendees, prep docs, etc."
              className="w-full rounded-md border border-border bg-surface px-3 py-2.5 text-[13.5px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-md border border-border bg-surface px-4 py-2 text-[13px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-text px-4 py-2 text-[13px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Submitting…' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
