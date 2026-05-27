import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal, Field, Button, inputClass, textareaClass } from '../admin/Modal';
import { ProposalBanner } from '../ui/ProposalBanner';
import { notifyProposers, type ProposableTable } from '../../lib/proposals';

export type DeliveryKind = 'outcome' | 'risk' | 'decision' | 'highlight';

interface Props {
  open: boolean;
  kind: DeliveryKind;
  pillarId: string;
  currentUserId: string;
  onClose: () => void;
  onSaved: () => void;
}

const KIND_TABLE: Record<DeliveryKind, ProposableTable> = {
  outcome: 'outcomes',
  risk: 'risks',
  decision: 'decisions',
  highlight: 'weekly_highlights',
};

const KIND_LABEL: Record<DeliveryKind, string> = {
  outcome: 'outcome',
  risk: 'risk',
  decision: 'decision',
  highlight: 'highlight',
};

const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const LIKELIHOODS = ['low', 'medium', 'high'] as const;
const URGENCIES = ['low', 'medium', 'high', 'critical'] as const;
const RISK_CATEGORIES = ['delivery', 'financial', 'reputational', 'political', 'technical', 'partner'] as const;
const HIGHLIGHT_KINDS = ['win', 'milestone', 'announcement', 'note'] as const;

/*
  Proposal-only modal for the delivery layer (outcomes / risks / decisions /
  weekly highlights). Rendered from OutcomesRisksTab on the per-workstream
  hub when the current user can propose but not edit the pillar.

  Inserts with publish_status='draft' + proposed_by=currentUserId, then
  fires the proposals notify endpoint. Publishers finish the record
  (fill numeric targets, set status, etc.) when they approve from
  /admin/proposals or /admin/delivery.
*/
export function ProposeDeliveryModal({
  open,
  kind,
  pillarId,
  currentUserId,
  onClose,
  onSaved,
}: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  // Outcome
  const [quarter, setQuarter] = useState('');
  const [metricUnit, setMetricUnit] = useState('');
  const [targetValue, setTargetValue] = useState('');

  // Risk
  const [riskCategory, setRiskCategory] = useState<string>('delivery');
  const [severity, setSeverity] = useState<string>('medium');
  const [likelihood, setLikelihood] = useState<string>('medium');
  const [mitigation, setMitigation] = useState('');

  // Decision
  const [rationale, setRationale] = useState('');
  const [urgency, setUrgency] = useState<string>('medium');

  // Highlight
  const [highlightKind, setHighlightKind] = useState<string>('win');
  const [featuredFrom, setFeaturedFrom] = useState('');
  const [featuredUntil, setFeaturedUntil] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset whenever the modal reopens.
  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setQuarter(currentQuarter());
    setMetricUnit('');
    setTargetValue('');
    setRiskCategory('delivery');
    setSeverity('medium');
    setLikelihood('medium');
    setMitigation('');
    setRationale('');
    setUrgency('medium');
    setHighlightKind('win');
    setFeaturedFrom(new Date().toISOString().slice(0, 10));
    setFeaturedUntil(plusDays(7));
    setError(null);
    setBusy(false);
  }, [open, kind]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    setError(null);

    const base = {
      pillar_id: pillarId,
      publish_status: 'draft' as const,
      proposed_by: currentUserId,
    };

    let dbError;
    let newId: string | undefined;

    if (kind === 'outcome') {
      const insertRes = await supabase
        .from('outcomes')
        .insert({
          ...base,
          title: title.trim(),
          description: description.trim() || null,
          quarter: quarter.trim() || currentQuarter(),
          metric_unit: metricUnit.trim() || null,
          target_value: targetValue.trim() ? Number(targetValue) : null,
        })
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    } else if (kind === 'risk') {
      const insertRes = await supabase
        .from('risks')
        .insert({
          ...base,
          title: title.trim(),
          description: description.trim() || null,
          category: riskCategory,
          severity,
          likelihood,
          mitigation: mitigation.trim() || null,
        })
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    } else if (kind === 'decision') {
      const insertRes = await supabase
        .from('decisions')
        .insert({
          ...base,
          title: title.trim(),
          rationale: rationale.trim() || null,
          urgency,
        })
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    } else {
      // highlight
      const insertRes = await supabase
        .from('weekly_highlights')
        .insert({
          ...base,
          title: title.trim(),
          body: description.trim() || null,
          kind: highlightKind,
          featured_from: featuredFrom || new Date().toISOString().slice(0, 10),
          featured_until: featuredUntil || plusDays(7),
        })
        .select('id')
        .maybeSingle();
      dbError = insertRes.error;
      newId = insertRes.data?.id;
    }

    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    if (newId) {
      void notifyProposers(KIND_TABLE[kind], newId);
    }
    onSaved();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Propose ${KIND_LABEL[kind]}`}
      subtitle="A publisher of this workstream will review your suggestion before it lands on the team's board."
    >
      <form onSubmit={submit} className="space-y-4">
        <ProposalBanner />

        <Field label="Title" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder={titlePlaceholder(kind)}
            className={inputClass}
          />
        </Field>

        <Field label={kind === 'decision' ? 'Rationale' : kind === 'highlight' ? 'Body' : 'Description'}>
          <textarea
            value={kind === 'decision' ? rationale : description}
            onChange={(e) => {
              if (kind === 'decision') setRationale(e.target.value);
              else setDescription(e.target.value);
            }}
            rows={3}
            placeholder={descriptionPlaceholder(kind)}
            className={textareaClass}
          />
        </Field>

        {kind === 'outcome' && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Quarter" hint="e.g. 2026 Q3">
              <input
                type="text"
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                placeholder="2026 Q3"
                className={inputClass}
              />
            </Field>
            <Field label="Unit" hint="USD, %, # users">
              <input
                type="text"
                value={metricUnit}
                onChange={(e) => setMetricUnit(e.target.value)}
                placeholder="USD"
                className={inputClass}
              />
            </Field>
            <Field label="Target">
              <input
                type="number"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                placeholder="500000"
                className={inputClass}
              />
            </Field>
          </div>
        )}

        {kind === 'risk' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Category" required>
              <select value={riskCategory} onChange={(e) => setRiskCategory(e.target.value)} className={inputClass}>
                {RISK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Severity" required>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} className={inputClass}>
                {SEVERITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Likelihood" required>
              <select value={likelihood} onChange={(e) => setLikelihood(e.target.value)} className={inputClass}>
                {LIKELIHOODS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}

        {kind === 'risk' && (
          <Field label="Mitigation">
            <textarea
              value={mitigation}
              onChange={(e) => setMitigation(e.target.value)}
              rows={2}
              placeholder="What you're already doing about it"
              className={textareaClass}
            />
          </Field>
        )}

        {kind === 'decision' && (
          <Field label="Urgency" required>
            <select value={urgency} onChange={(e) => setUrgency(e.target.value)} className={inputClass}>
              {URGENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        )}

        {kind === 'highlight' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Kind" required>
              <select value={highlightKind} onChange={(e) => setHighlightKind(e.target.value)} className={inputClass}>
                {HIGHLIGHT_KINDS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Featured from" required>
              <input
                type="date"
                value={featuredFrom}
                onChange={(e) => setFeaturedFrom(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Featured until" required>
              <input
                type="date"
                value={featuredUntil}
                onChange={(e) => setFeaturedUntil(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
        )}

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit for review'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function currentQuarter(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${now.getFullYear()} Q${q}`;
}

function plusDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function titlePlaceholder(kind: DeliveryKind): string {
  switch (kind) {
    case 'outcome':
      return 'e.g. Raise $2M for AI scholarships in Q3';
    case 'risk':
      return 'e.g. Donor commitment slipping past Q3';
    case 'decision':
      return 'e.g. Pick Q3 priority — depth vs breadth';
    case 'highlight':
      return 'e.g. Signed MoU with World Bank for DPI track';
  }
}

function descriptionPlaceholder(kind: DeliveryKind): string {
  switch (kind) {
    case 'outcome':
      return 'Optional — what success looks like, who owns it.';
    case 'risk':
      return 'Optional — what could go wrong, how likely.';
    case 'decision':
      return 'Optional — what the Minister needs to decide and why.';
    case 'highlight':
      return 'Optional — story behind the win or milestone.';
  }
}
