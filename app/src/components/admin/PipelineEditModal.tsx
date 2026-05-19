import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;

interface PipelineEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  engagement?: Engagement;
  partners: Partner[];
  onSaved: () => void;
}

const STAGES = ['Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'] as const;
const STATUSES = ['Active', 'Exploratory', 'TA Live', 'TA Scoping'] as const;

export function PipelineEditModal({
  open,
  onClose,
  mode,
  engagement,
  partners,
  onSaved,
}: PipelineEditModalProps) {
  const [partnerId, setPartnerId] = useState('');
  const [trackOrTheme, setTrackOrTheme] = useState('');
  const [stage, setStage] = useState<(typeof STAGES)[number]>('Mapped');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('Active');
  const [lead, setLead] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && engagement) {
      setPartnerId(engagement.partner_id);
      setTrackOrTheme(engagement.track_or_theme);
      setStage(engagement.stage as (typeof STAGES)[number]);
      setStatus(engagement.status as (typeof STATUSES)[number]);
      setLead(engagement.lead ?? '');
      setNextAction(engagement.next_action ?? '');
    } else {
      setPartnerId(partners[0]?.id ?? '');
      setTrackOrTheme('');
      setStage('Mapped');
      setStatus('Active');
      setLead('');
      setNextAction('');
    }
    setError(null);
    setBusy(false);
  }, [open, mode, engagement, partners]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!partnerId || !trackOrTheme.trim()) {
      setError('Partner and track or theme are required.');
      return;
    }
    setBusy(true);
    setError(null);

    const payload = {
      partner_id: partnerId,
      track_or_theme: trackOrTheme.trim(),
      stage,
      status,
      lead: lead.trim() || null,
      next_action: nextAction.trim() || null,
      updated_at: new Date().toISOString(),
    };

    let dbError;
    if (mode === 'create') {
      ({ error: dbError } = await supabase.from('pipeline_engagements').insert(payload));
    } else if (engagement) {
      ({ error: dbError } = await supabase
        .from('pipeline_engagements')
        .update(payload)
        .eq('id', engagement.id));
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
    if (!engagement) return;
    const partner = partners.find((p) => p.id === engagement.partner_id);
    const label = `${partner?.name ?? 'this engagement'} (${engagement.track_or_theme})`;
    if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase
      .from('pipeline_engagements')
      .delete()
      .eq('id', engagement.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'create' ? 'New engagement' : 'Edit engagement'}
      subtitle={
        mode === 'create'
          ? 'Add a funder engagement to the pipeline.'
          : 'Update the engagement. Setting "Updated" to today happens automatically on save.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Funder" required>
            <select
              value={partnerId}
              onChange={(e) => setPartnerId(e.target.value)}
              required
              className={inputClass}
            >
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.is_ta ? ' · TA' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Track or theme" required hint="Free text. AI, DPI, EdTech, Digital Skills, etc.">
            <input
              type="text"
              value={trackOrTheme}
              onChange={(e) => setTrackOrTheme(e.target.value)}
              required
              placeholder="AI"
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Stage" required>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as (typeof STAGES)[number])}
              required
              className={inputClass}
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" required>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
              required
              className={inputClass}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Lead" hint="Free text. Akwasi, TBC, etc.">
          <input
            type="text"
            value={lead}
            onChange={(e) => setLead(e.target.value)}
            placeholder="Akwasi"
            className={inputClass}
          />
        </Field>

        <Field label="Next action">
          <textarea
            value={nextAction}
            onChange={(e) => setNextAction(e.target.value)}
            placeholder="e.g. Pitch deck v2 with revised numbers"
            className={textareaClass}
            rows={2}
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-status-blocked">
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
