import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';

type Engagement = Tables<'pipeline_engagements'>;
type Partner = Tables<'partners'>;
type Interaction = Tables<'funder_interactions'>;

const INTERACTION_KINDS = ['meeting', 'email', 'call', 'event', 'submission', 'decision', 'note'] as const;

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
  const [probability, setProbability] = useState('');
  const [expectedAmount, setExpectedAmount] = useState('');
  const [expectedCloseDate, setExpectedCloseDate] = useState('');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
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
      setProbability(engagement.probability_pct != null ? String(engagement.probability_pct) : '');
      setExpectedAmount(engagement.expected_amount_usd != null ? String(engagement.expected_amount_usd) : '');
      setExpectedCloseDate(engagement.expected_close_date ?? '');
      setDriveFolderUrl(engagement.drive_folder_url ?? '');
    } else {
      setPartnerId(partners[0]?.id ?? '');
      setTrackOrTheme('');
      setStage('Mapped');
      setStatus('Active');
      setLead('');
      setNextAction('');
      setProbability('');
      setExpectedAmount('');
      setExpectedCloseDate('');
      setDriveFolderUrl('');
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

    const probabilityNum = probability.trim() ? Number(probability) : null;
    if (
      probabilityNum !== null &&
      (!Number.isFinite(probabilityNum) || probabilityNum < 0 || probabilityNum > 100)
    ) {
      setError('Probability must be between 0 and 100.');
      setBusy(false);
      return;
    }
    const expectedAmountNum = expectedAmount.trim() ? Number(expectedAmount) : null;
    if (
      expectedAmountNum !== null &&
      (!Number.isFinite(expectedAmountNum) || expectedAmountNum < 0)
    ) {
      setError('Expected amount must be a non-negative number (USD).');
      setBusy(false);
      return;
    }

    const payload = {
      partner_id: partnerId,
      track_or_theme: trackOrTheme.trim(),
      stage,
      status,
      lead: lead.trim() || null,
      next_action: nextAction.trim() || null,
      probability_pct: probabilityNum,
      expected_amount_usd: expectedAmountNum,
      expected_close_date: expectedCloseDate || null,
      drive_folder_url: driveFolderUrl.trim() || null,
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

        <div className="rounded-md border border-border-soft bg-surface-2/40 p-3">
          <p className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            Forecast
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field
              label="Expected amount"
              hint="USD"
            >
              <input
                type="number"
                min="0"
                step="any"
                value={expectedAmount}
                onChange={(e) => setExpectedAmount(e.target.value)}
                placeholder="2500000"
                className={inputClass}
              />
            </Field>
            <Field
              label="Probability"
              hint="0–100. Drives the weighted forecast."
            >
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={probability}
                onChange={(e) => setProbability(e.target.value)}
                placeholder="40"
                className={inputClass}
              />
            </Field>
            <Field label="Expected close">
              <input
                type="date"
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        <Field
          label="Drive folder"
          hint="Optional. Proposals, decks, drafts. Opens in a new tab on the pipeline row."
        >
          <input
            type="url"
            value={driveFolderUrl}
            onChange={(e) => setDriveFolderUrl(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/…"
            className={inputClass}
          />
        </Field>

        {mode === 'edit' && engagement && (
          <InteractionsSection engagementId={engagement.id} partnerId={engagement.partner_id} />
        )}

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

/*
  Inline interactions log inside the pipeline edit modal. Shows the latest
  5 entries for this engagement and a small "Log interaction" form.

  Sits OUTSIDE the parent form so its submit doesn't fire the engagement
  save. Self-contained: loads its own data + manages its own form state.
*/
function InteractionsSection({
  engagementId,
  partnerId,
}: {
  engagementId: string;
  partnerId: string;
}) {
  const [rows, setRows] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<(typeof INTERACTION_KINDS)[number]>('meeting');
  const [summary, setSummary] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [nextActionDate, setNextActionDate] = useState('');
  const [occurredAt, setOccurredAt] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('funder_interactions')
      .select('*')
      .eq('engagement_id', engagementId)
      .order('occurred_at', { ascending: false })
      .limit(5);
    if (err) {
      setError(err.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as Interaction[]);
    setLoading(false);
  }, [engagementId]);

  useEffect(() => {
    load();
  }, [load]);

  async function logIt() {
    if (!summary.trim()) {
      setError('Summary is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const occurredIso = occurredAt
      ? new Date(occurredAt).toISOString()
      : new Date().toISOString();
    const { data: userResp } = await supabase.auth.getUser();
    const { error: insErr } = await supabase.from('funder_interactions').insert({
      engagement_id: engagementId,
      partner_id: partnerId,
      kind,
      direction: 'two_way',
      occurred_at: occurredIso,
      summary: summary.trim(),
      next_action: nextAction.trim() || null,
      next_action_date: nextActionDate || null,
      logged_by: userResp.user?.id ?? null,
    });
    setBusy(false);
    if (insErr) {
      setError(insErr.message);
      return;
    }
    setSummary('');
    setNextAction('');
    setNextActionDate('');
    setKind('meeting');
    setOccurredAt(new Date().toISOString().slice(0, 16));
    await load();
  }

  return (
    <div className="rounded-md border border-border-soft bg-surface-2/40 p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
          Interaction log
        </p>
        <p className="font-mono text-[10.5px] text-muted">
          showing latest {rows.length}
        </p>
      </div>

      {loading ? (
        <p className="font-mono text-[11px] text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="font-mono text-[11px] text-muted">
          No interactions logged yet. Add the first below.
        </p>
      ) : (
        <ul className="mb-3 space-y-1.5">
          {rows.map((r) => (
            <li key={r.id} className="rounded-md bg-surface px-3 py-2">
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-text-2">
                <span className="rounded-sm bg-surface-3 px-1.5 py-0.5">{r.kind}</span>
                <span>{format(parseISO(r.occurred_at), 'd MMM yyyy')}</span>
              </div>
              <p className="mt-1 text-[12.5px] leading-snug text-text">{r.summary}</p>
              {r.next_action && (
                <p className="mt-0.5 text-[11.5px] text-text-2">
                  <span className="font-mono uppercase tracking-[0.06em] text-muted">
                    Next:{' '}
                  </span>
                  {r.next_action}
                  {r.next_action_date && (
                    <span className="ml-1 font-mono text-muted">
                      · {format(parseISO(r.next_action_date), 'd MMM')}
                    </span>
                  )}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_180px_1fr]">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as (typeof INTERACTION_KINDS)[number])}
          className={inputClass}
        >
          {INTERACTION_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <input
          type="datetime-local"
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
          className={inputClass}
        />
        <input
          type="text"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="What happened? e.g. Discovery call with their AI team"
          className={inputClass}
        />
      </div>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px_auto]">
        <input
          type="text"
          value={nextAction}
          onChange={(e) => setNextAction(e.target.value)}
          placeholder="Next action (optional)"
          className={inputClass}
        />
        <input
          type="date"
          value={nextActionDate}
          onChange={(e) => setNextActionDate(e.target.value)}
          className={inputClass}
        />
        <Button type="button" onClick={logIt} disabled={busy}>
          {busy ? 'Logging' : '+ Log'}
        </Button>
      </div>

      {error && (
        <p className="mt-2 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
          {error}
        </p>
      )}
    </div>
  );
}
