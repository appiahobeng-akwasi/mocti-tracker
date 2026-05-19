import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';

type Partner = Tables<'partners'>;

interface PartnerEditModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  partner?: Partner;
  onSaved: () => void;
}

const STATUSES = ['Active', 'Exploratory', 'TA Live', 'TA Scoping', 'Paused'] as const;
const STAGES = ['Mapped', 'Engaged', 'Pitched', 'Committed', 'Active'] as const;

export function PartnerEditModal({ open, onClose, mode, partner, onSaved }: PartnerEditModalProps) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [isTa, setIsTa] = useState(false);
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('Active');
  const [stage, setStage] = useState<string>('');
  const [lead, setLead] = useState('');
  const [focusAreas, setFocusAreas] = useState('');
  const [note, setNote] = useState('');
  const [sizeWeight, setSizeWeight] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && partner) {
      setId(partner.id);
      setName(partner.name);
      setIsTa(partner.is_ta);
      setStatus(partner.status as (typeof STATUSES)[number]);
      setStage(partner.stage ?? '');
      setLead(partner.lead ?? '');
      setFocusAreas((partner.focus_areas ?? []).join(', '));
      setNote(partner.note ?? '');
      setSizeWeight(partner.size_weight ?? 24);
    } else {
      setId('');
      setName('');
      setIsTa(false);
      setStatus('Active');
      setStage('');
      setLead('');
      setFocusAreas('');
      setNote('');
      setSizeWeight(24);
    }
    setBusy(false);
    setError(null);
  }, [open, mode, partner]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id.trim() || !name.trim()) {
      setError('ID and name are required.');
      return;
    }
    setBusy(true);
    setError(null);

    const payload = {
      id: id.trim(),
      name: name.trim(),
      is_ta: isTa,
      status,
      stage: stage || null,
      lead: lead.trim() || null,
      focus_areas: focusAreas
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean),
      note: note.trim() || null,
      size_weight: Number.isFinite(sizeWeight) ? sizeWeight : 24,
    };

    let dbError;
    if (mode === 'create') {
      ({ error: dbError } = await supabase.from('partners').insert(payload));
    } else if (partner) {
      ({ error: dbError } = await supabase
        .from('partners')
        .update(payload)
        .eq('id', partner.id));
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
    if (!partner) return;
    if (
      !window.confirm(
        `Delete "${partner.name}"? This also removes any pipeline engagements that reference it. This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { error: dbError } = await supabase.from('partners').delete().eq('id', partner.id);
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
      title={mode === 'create' ? 'New partner' : 'Edit partner'}
      subtitle={
        mode === 'create'
          ? 'Add a partner to the network. The ID is a short slug (e.g. pa7) used for links.'
          : 'Update the partner. The ID is immutable to keep links stable.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[120px_1fr]">
          <Field label="ID" required hint="Lowercase slug, e.g. pa7.">
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              required
              disabled={mode === 'edit'}
              placeholder="pa7"
              className={`${inputClass} ${mode === 'edit' ? 'opacity-60' : ''}`}
            />
          </Field>
          <Field label="Name" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Gates Foundation"
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
          <Field label="Stage">
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className={inputClass}
            >
              <option value="">—</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lead">
            <input
              type="text"
              value={lead}
              onChange={(e) => setLead(e.target.value)}
              placeholder="Akwasi"
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
          <Field label="Focus areas" hint="Comma-separated free text.">
            <input
              type="text"
              value={focusAreas}
              onChange={(e) => setFocusAreas(e.target.value)}
              placeholder="AI, Financial Inclusion, Digital ID"
              className={inputClass}
            />
          </Field>
          <Field label="Node size" hint="Used by the network graph.">
            <input
              type="number"
              value={sizeWeight}
              onChange={(e) => setSizeWeight(parseInt(e.target.value, 10))}
              min={10}
              max={50}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Technical Assistance partner" hint="Marks UNDP/UNIDO-style TA partners.">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={isTa}
              onChange={(e) => setIsTa(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-accent"
            />
            <span className="text-[13px] text-text">This partner provides technical assistance, not direct funding</span>
          </label>
        </Field>

        <Field label="Note">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={textareaClass}
            rows={3}
            placeholder="Anchor strategic partner. Three engagements in flight."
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
                Delete partner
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
