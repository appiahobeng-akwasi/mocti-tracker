import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { ProposalBanner } from '../ui/ProposalBanner';
import { notifyProposers } from '../../lib/proposals';

type RecognisedDay = Tables<'recognised_days'>;
type Profile = Pick<Tables<'profiles'>, 'id' | 'email' | 'full_name'>;

interface RecognisedDayEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  day?: RecognisedDay;
  // When true, the modal stamps the row as publish_status='draft' so the
  // /admin/proposals queue picks it up for review by an advocacy publisher.
  proposalMode?: boolean;
  currentUserId?: string;
  onSaved: (id?: string) => void;
}

const FORMATS = [
  { value: 'short_video', label: 'Short video' },
  { value: 'info_pack', label: 'Info pack' },
  { value: 'info_bubble', label: 'Info bubble' },
  { value: 'news_card', label: 'News card' },
] as const;

const TIERS = ['big', 'medium', 'small'] as const;
const PRIORITIES = ['high', 'medium', 'low'] as const;
const STATUSES = ['not_started', 'in_production', 'ready', 'published', 'skipped'] as const;

const STATUS_LABELS: Record<(typeof STATUSES)[number], string> = {
  not_started: 'Not started',
  in_production: 'In production',
  ready: 'Ready',
  published: 'Published',
  skipped: 'Skipped',
};

export function RecognisedDayEditModal({
  open,
  onClose,
  mode,
  day,
  proposalMode = false,
  currentUserId,
  onSaved,
}: RecognisedDayEditModalProps) {
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [whyItMatters, setWhyItMatters] = useState('');
  const [messagingAngle, setMessagingAngle] = useState('');
  const [formats, setFormats] = useState<string[]>([]);
  const [tier, setTier] = useState<(typeof TIERS)[number]>('medium');
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>('medium');
  const [productionStatus, setProductionStatus] = useState<(typeof STATUSES)[number]>(
    'not_started',
  );
  const [owner, setOwner] = useState('');
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [notifyOnSave, setNotifyOnSave] = useState(true);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Profiles list (for the assignee picker). Loaded once when the modal opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, email, full_name')
      .order('email')
      .then(({ data }) => {
        if (!cancelled) setProfiles(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && day) {
      setDate(day.date);
      setName(day.name);
      setWhyItMatters(day.why_it_matters ?? '');
      setMessagingAngle(day.messaging_angle ?? '');
      setFormats(day.product_formats ?? []);
      setTier((day.lead_time_tier as (typeof TIERS)[number]) ?? 'medium');
      setPriority((day.priority as (typeof PRIORITIES)[number]) ?? 'medium');
      setProductionStatus(
        (day.production_status as (typeof STATUSES)[number]) ?? 'not_started',
      );
      setOwner(day.owner ?? '');
      setSource(day.source ?? '');
      setNotes(day.notes ?? '');
      setDriveFolderUrl(day.drive_folder_url ?? '');
      setAssigneeId(day.assignee_id ?? '');
    } else {
      setDate('');
      setName('');
      setWhyItMatters('');
      setMessagingAngle('');
      setFormats([]);
      setTier('medium');
      setPriority('medium');
      setProductionStatus('not_started');
      setOwner('');
      setSource('');
      setNotes('');
      setDriveFolderUrl('');
      setAssigneeId('');
    }
    setNotifyOnSave(true);
    setError(null);
    setNotice(null);
    setBusy(false);
  }, [open, mode, day]);

  function toggleFormat(value: string) {
    setFormats((current) =>
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }

  async function notifyAssignee(dayId: string) {
    const { data: sessionRes } = await supabase.auth.getSession();
    const token = sessionRes.session?.access_token;
    if (!token) return { ok: false, message: 'not signed in' };
    const resp = await fetch('/api/notify-assignee', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dayId }),
    });
    const body = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      dryRun?: boolean;
      usedGemini?: boolean;
      error?: string;
    };
    if (!resp.ok || !body.ok) {
      return { ok: false, message: body.error ?? `HTTP ${resp.status}` };
    }
    if (body.dryRun) {
      return {
        ok: true,
        message: body.usedGemini
          ? 'Brief drafted (Gemini). Email is in dry-run — set RESEND_API_KEY to send.'
          : 'Brief drafted from template. Email is in dry-run — set RESEND_API_KEY to send.',
      };
    }
    return {
      ok: true,
      message: body.usedGemini
        ? 'Brief sent. Drafted with Gemini.'
        : 'Brief sent. Drafted from template.',
    };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!date || !name.trim()) {
      setError('Date and name are required.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);

    const previousAssignee = day?.assignee_id ?? null;
    const nextAssignee = assigneeId || null;

    const payload = {
      date,
      name: name.trim(),
      why_it_matters: whyItMatters.trim() || null,
      messaging_angle: messagingAngle.trim() || null,
      product_formats: formats.length > 0 ? formats : null,
      lead_time_tier: tier,
      priority,
      production_status: productionStatus,
      owner: owner.trim() || null,
      source: source.trim() || null,
      notes: notes.trim() || null,
      drive_folder_url: driveFolderUrl.trim() || null,
      assignee_id: nextAssignee,
    };

    let savedId: string | undefined;
    if (mode === 'create') {
      const insertPayload = proposalMode
        ? { ...payload, publish_status: 'draft' as const, proposed_by: currentUserId ?? null }
        : payload;
      const { data, error: dbError } = await supabase
        .from('recognised_days')
        .insert(insertPayload)
        .select('id')
        .single();
      if (dbError) {
        setBusy(false);
        setError(dbError.message);
        return;
      }
      savedId = data?.id;
      if (proposalMode && savedId) {
        void notifyProposers('recognised_days', savedId);
      }
    } else if (day) {
      const { error: dbError } = await supabase
        .from('recognised_days')
        .update(payload)
        .eq('id', day.id);
      if (dbError) {
        setBusy(false);
        setError(dbError.message);
        return;
      }
      savedId = day.id;
    }

    // Fire the notification when (a) there's an assignee, (b) the user opted in,
    // and (c) the assignee actually changed (or it's a new row with an assignee).
    const assigneeChanged = nextAssignee && nextAssignee !== previousAssignee;
    if (assigneeChanged && notifyOnSave && savedId) {
      const result = await notifyAssignee(savedId);
      setBusy(false);
      if (!result.ok) {
        setError(`Saved, but assignment email failed: ${result.message}`);
        setNotice(null);
        // Still close — the row is saved. The notice surfaces in the toast.
        onSaved(savedId);
        return;
      }
      setNotice(result.message);
      onSaved(savedId);
      // Brief pause so the operator sees the confirmation before the modal closes.
      setTimeout(onClose, 1200);
      return;
    }

    setBusy(false);
    onSaved(savedId);
    onClose();
  }

  async function handleDelete() {
    if (!day) return;
    if (
      !window.confirm(
        `Delete "${day.name}"? This also removes the day from any principal moments that reference it. This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase
      .from('recognised_days')
      .delete()
      .eq('id', day.id);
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
          ? 'Propose recognised day'
          : mode === 'create'
          ? 'New recognised day'
          : 'Edit recognised day'
      }
      subtitle={
        isPropose
          ? 'An advocacy publisher will review your suggestion before it lands on the calendar.'
          : mode === 'create'
          ? 'Add a date and brief. It will appear on the calendar immediately.'
          : 'Update the day. Saved changes flow through to the calendar and upcoming panel.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isPropose && <ProposalBanner />}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_1fr]">
          <Field label="Date" required>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Name" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. International Day of Democracy"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Why it matters" hint="One sentence on the angle and themes.">
          <textarea
            value={whyItMatters}
            onChange={(e) => setWhyItMatters(e.target.value)}
            className={textareaClass}
            rows={2}
            placeholder="Digital democracy, civic tech, online participation, disinformation"
          />
        </Field>

        <Field label="Suggested messaging angle" hint="What the team should say about this day.">
          <textarea
            value={messagingAngle}
            onChange={(e) => setMessagingAngle(e.target.value)}
            className={textareaClass}
            rows={3}
            placeholder="Draft the messaging angle the comms team will use."
          />
        </Field>

        <Field label="Recommended product formats">
          <div className="grid grid-cols-2 gap-2">
            {FORMATS.map((f) => (
              <label
                key={f.value}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-[13px] text-text transition-colors hover:bg-surface-2"
              >
                <input
                  type="checkbox"
                  checked={formats.includes(f.value)}
                  onChange={() => toggleFormat(f.value)}
                  className="h-4 w-4 rounded accent-accent"
                />
                {f.label}
              </label>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Lead time tier" required>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as (typeof TIERS)[number])}
              className={inputClass}
            >
              {TIERS.map((t) => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Priority" required>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as (typeof PRIORITIES)[number])}
              className={inputClass}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Production status" required>
            <select
              value={productionStatus}
              onChange={(e) =>
                setProductionStatus(e.target.value as (typeof STATUSES)[number])
              }
              className={inputClass}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Assignee"
            hint="A teammate who'll get an email brief on save."
          >
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={inputClass}
            >
              <option value="">— Unassigned —</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name ? `${p.full_name} (${p.email})` : p.email}
                </option>
              ))}
            </select>
            {assigneeId && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[12px] text-text-2">
                <input
                  type="checkbox"
                  checked={notifyOnSave}
                  onChange={(e) => setNotifyOnSave(e.target.checked)}
                  className="h-4 w-4 rounded accent-accent"
                />
                Email an assignment brief on save
              </label>
            )}
          </Field>

          <Field label="Owner" hint="Free text (team or external label).">
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="Comms team, TBC, etc."
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Source" hint="UN, ITU, unofficial, etc.">
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="UN"
              className={inputClass}
            />
          </Field>
          <Field label="Notes">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={textareaClass}
              rows={2}
              placeholder="Optional context, links, or detail."
            />
          </Field>
        </div>

        <Field
          label="Drive folder"
          hint="Briefs, drafts, and finished assets for this day. Opens in a new tab."
        >
          <input
            type="url"
            value={driveFolderUrl}
            onChange={(e) => setDriveFolderUrl(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/…"
            className={inputClass}
          />
        </Field>

        {notice && (
          <p className="rounded-md border border-status-on-track/30 bg-status-on-track/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-on-track">
            {notice}
          </p>
        )}

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {mode === 'edit' && !proposalMode && (
              <Button type="button" variant="danger" onClick={handleDelete} disabled={busy}>
                Delete day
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
