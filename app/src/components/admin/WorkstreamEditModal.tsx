import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { ProposalBanner } from '../ui/ProposalBanner';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

interface WorkstreamEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  workstream?: Workstream;
  // For 'create' mode: which pillar column the user clicked "+ Add" on.
  defaultPillarId?: string;
  pillars: Pillar[];
  // When true, the modal saves the row as publish_status='draft' so a
  // publisher of the workstream can approve it. Used by sub_admins outside
  // their assigned workstreams and by plain users in their assigned ones.
  proposalMode?: boolean;
  currentUserId?: string;
  onSaved: () => void;
}

type DueKind = 'date' | 'label' | 'none';

const STATUS_OPTIONS: Array<{ value: Workstream['status']; label: string }> = [
  { value: 'on_track', label: 'On Track' },
  { value: 'at_risk', label: 'At Risk' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];

function detectDueKind(w?: Workstream): DueKind {
  if (!w) return 'date';
  if (w.due_label) return 'label';
  if (w.due_date) return 'date';
  return 'none';
}

export function WorkstreamEditModal({
  open,
  onClose,
  mode,
  workstream,
  defaultPillarId,
  pillars,
  proposalMode = false,
  currentUserId,
  onSaved,
}: WorkstreamEditModalProps) {
  const [title, setTitle] = useState('');
  const [pillarId, setPillarId] = useState<string>('');
  const [status, setStatus] = useState<Workstream['status']>('on_track');
  const [trackOrTheme, setTrackOrTheme] = useState<string>('');
  const [owner, setOwner] = useState('');
  const [dueKind, setDueKind] = useState<DueKind>('date');
  const [dueDate, setDueDate] = useState('');
  const [dueLabel, setDueLabel] = useState('');
  const [note, setNote] = useState('');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Array<{ kind: 'track' | 'theme'; name: string }>>([]);

  // Load tracks + themes once for the category picker. They change rarely
  // (3 fixed sub-tracks, 9 seeded themes plus admin-added).
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [tracksR, themesR] = await Promise.all([
        supabase.from('tracks').select('id,name').order('id'),
        supabase.from('themes').select('id,name').order('id'),
      ]);
      if (cancelled) return;
      const tracks = (tracksR.data ?? []).map((t) => ({ kind: 'track' as const, name: t.name }));
      const themes = (themesR.data ?? []).map((t) => ({ kind: 'theme' as const, name: t.name }));
      setCategories([...tracks, ...themes]);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset form whenever the modal opens.
  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && workstream) {
      setTitle(workstream.title);
      setPillarId(workstream.pillar_id);
      setStatus(workstream.status);
      setTrackOrTheme(workstream.track_or_theme ?? '');
      setOwner(workstream.owner ?? '');
      const kind = detectDueKind(workstream);
      setDueKind(kind);
      setDueDate(workstream.due_date ?? '');
      setDueLabel(workstream.due_label ?? '');
      setNote(workstream.note ?? '');
      setDriveFolderUrl(workstream.drive_folder_url ?? '');
    } else {
      setTitle('');
      setPillarId(defaultPillarId ?? pillars[0]?.id ?? '');
      setStatus('on_track');
      setTrackOrTheme('');
      setOwner('');
      setDueKind('date');
      setDueDate('');
      setDueLabel('');
      setNote('');
      setDriveFolderUrl('');
    }
    setError(null);
    setBusy(false);
  }, [open, mode, workstream, defaultPillarId, pillars]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !pillarId) {
      setError('Title and workstream are required.');
      return;
    }
    setBusy(true);
    setError(null);

    const basePayload = {
      title: title.trim(),
      pillar_id: pillarId,
      status,
      track_or_theme: trackOrTheme.trim() || null,
      owner: owner.trim() || null,
      due_date: dueKind === 'date' && dueDate ? dueDate : null,
      due_label: dueKind === 'label' && dueLabel.trim() ? dueLabel.trim() : null,
      note: note.trim() || null,
      drive_folder_url: driveFolderUrl.trim() || null,
    };

    let dbError;
    let newId: string | undefined;
    if (mode === 'create') {
      // Proposal mode: stamp the row as a draft + identify the proposer so
      // the queue at /admin/proposals can surface it for review. RLS makes
      // sure plain users + sub_admins-outside-assignment can only insert
      // rows that match this shape.
      const insertPayload = proposalMode
        ? { ...basePayload, publish_status: 'draft' as const, proposed_by: currentUserId ?? null }
        : basePayload;
      const insertRes = await supabase
        .from('workstreams')
        .insert(insertPayload)
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    } else if (workstream) {
      ({ error: dbError } = await supabase
        .from('workstreams')
        .update(basePayload)
        .eq('id', workstream.id));
    }

    // Fire-and-forget notify to publishers when a draft lands.
    if (proposalMode && newId && !dbError) {
      void (async () => {
        try {
          const { data: sessionRes } = await supabase.auth.getSession();
          const token = sessionRes.session?.access_token;
          if (!token) return;
          await fetch('/api/proposals/notify', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ table: 'workstreams', recordId: newId }),
          });
        } catch {
          // notification is best-effort; the draft is already saved
        }
      })();
    }

    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
    onClose();
  }

  async function handleDelete() {
    if (!workstream) return;
    if (!window.confirm(`Delete "${workstream.title}"? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase
      .from('workstreams')
      .delete()
      .eq('id', workstream.id);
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
          ? 'Propose activity'
          : mode === 'create'
          ? 'New activity'
          : 'Edit activity'
      }
      subtitle={
        isPropose
          ? 'A publisher of this workstream will review your suggestion. It stays a draft until approved.'
          : mode === 'create'
          ? 'Add a card to a workstream. It will appear at the top of its status column.'
          : 'Update the card. Status changes also reflect in the kanban column.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isPropose && <ProposalBanner />}
        <Field label="Title" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g. Gates AI partnership pitch"
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workstream" required>
            <select
              value={pillarId}
              onChange={(e) => setPillarId(e.target.value)}
              required
              className={inputClass}
            >
              {pillars.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.num} · {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" required>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Workstream['status'])}
              required
              className={inputClass}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Owner" hint="Free text. Use TBC if not yet assigned.">
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="Akwasi, Hafsatu, TBC, Team, etc."
              className={inputClass}
            />
          </Field>

          <Field
            label="Sub-track or theme"
            hint="Optional. Tags the activity against the funding tracks and themes used by the partner network."
          >
            <select
              value={trackOrTheme}
              onChange={(e) => setTrackOrTheme(e.target.value)}
              className={inputClass}
            >
              <option value="">—</option>
              <optgroup label="Sub-tracks">
                {categories
                  .filter((c) => c.kind === 'track')
                  .map((c) => (
                    <option key={`track:${c.name}`} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Themes">
                {categories
                  .filter((c) => c.kind === 'theme')
                  .map((c) => (
                    <option key={`theme:${c.name}`} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </Field>
        </div>

        <Field label="Due" hint="Pick a date, or use a label like ONGOING or INTERNAL.">
          <div className="mb-2 flex gap-1 rounded-md border border-border bg-surface-2 p-1">
            <DueToggle value="date" current={dueKind} onChange={setDueKind}>
              Date
            </DueToggle>
            <DueToggle value="label" current={dueKind} onChange={setDueKind}>
              Label
            </DueToggle>
            <DueToggle value="none" current={dueKind} onChange={setDueKind}>
              None
            </DueToggle>
          </div>
          {dueKind === 'date' && (
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputClass}
            />
          )}
          {dueKind === 'label' && (
            <input
              type="text"
              value={dueLabel}
              onChange={(e) => setDueLabel(e.target.value.toUpperCase())}
              placeholder="ONGOING"
              className={inputClass}
            />
          )}
        </Field>

        <Field label="Note" hint="Optional context, links, or detail.">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={textareaClass}
            rows={3}
            placeholder="e.g. Awaiting partner confirmation; pick up after Friday's call."
          />
        </Field>

        <Field
          label="Drive folder"
          hint="Paste a Google Drive folder or file URL. A document button appears on the activity card."
        >
          <input
            type="url"
            value={driveFolderUrl}
            onChange={(e) => setDriveFolderUrl(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/…"
            className={inputClass}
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
                Delete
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

function DueToggle({
  value,
  current,
  onChange,
  children,
}: {
  value: DueKind;
  current: DueKind;
  onChange: (v: DueKind) => void;
  children: string;
}) {
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onChange(value)}
      className={`flex-1 rounded px-3 py-1.5 text-[12px] font-medium transition-colors ${
        active ? 'bg-text text-surface shadow-sm' : 'text-text-2 hover:text-text'
      }`}
    >
      {children}
    </button>
  );
}
