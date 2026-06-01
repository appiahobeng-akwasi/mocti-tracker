import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';
import { AiDraftButton, AiDraftNotice } from '../ui/AiDraftButton';
import type { HighlightDraft } from '../../lib/drafters/weekly-highlights';
import {
  HIGHLIGHT_KINDS,
  buildHighlightInsert,
  type HighlightFields,
  type HighlightOrigin,
} from '../../lib/drafters/highlight-insert';

type Pillar = Tables<'pillars'>;
type Outcome = Tables<'outcomes'>;
type Risk = Tables<'risks'>;
type Decision = Tables<'decisions'>;
type Highlight = Tables<'weekly_highlights'>;

type Tab = 'outcomes' | 'risks' | 'decisions' | 'highlights';

/*
  Admin CRUD for the Phase-3 delivery layer. One page, four tabs:

    Outcomes     — quarterly measurable outcomes per workstream
    Risks        — live risk register
    Decisions    — pending + made decisions
    Highlights   — weekly narrative wins for the Minister's board

  Each tab is a list + add/edit modal. Patterns mirror the rest of the
  admin pages (UserAssignments, NetworkEditor).
*/

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'outcomes', label: 'Outcomes' },
  { key: 'risks', label: 'Risks' },
  { key: 'decisions', label: 'Decisions' },
  { key: 'highlights', label: 'Highlights' },
];

export function DeliveryAdminPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <DeliveryAdminContent />
      </div>
    </PageShell>
  );
}

function DeliveryAdminContent() {
  const [tab, setTab] = useState<Tab>(() => {
    // Initial tab can come from ?tab=… on the URL — board cards deep-link
    // into individual tabs that way.
    if (typeof window === 'undefined') return 'outcomes';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'risks' || param === 'decisions' || param === 'highlights' || param === 'outcomes') {
      return param;
    }
    return 'outcomes';
  });
  const [pillars, setPillars] = useState<Pillar[]>([]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('pillars')
      .select('*')
      .order('id')
      .then(({ data }) => {
        if (!cancelled) setPillars(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the URL in sync when the user clicks between tabs — so deep links
  // copied from the board still resolve, and back/forward works.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') !== tab) {
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.toString());
    }
  }, [tab]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · Delivery layer</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Outcomes, risks, decisions, highlights
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            What the Minister's board reads from. Outcomes drive the bottom
            strip; risks and decisions feed the top three cards;
            highlights are this week's curated wins.
          </p>
        </div>
        <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
                tab === t.key
                  ? 'bg-text text-surface shadow-sm'
                  : 'text-text-2 hover:bg-surface-2 hover:text-text'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6">
        {tab === 'outcomes' && <OutcomesTab pillars={pillars} />}
        {tab === 'risks' && <RisksTab pillars={pillars} />}
        {tab === 'decisions' && <DecisionsTab pillars={pillars} />}
        {tab === 'highlights' && <HighlightsTab pillars={pillars} />}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Outcomes tab
// -----------------------------------------------------------------------------

const OUTCOME_STATUSES = ['on_track', 'at_risk', 'behind', 'achieved', 'paused'] as const;

function OutcomesTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Outcome[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Outcome }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('outcomes')
      .select('*')
      .order('quarter', { ascending: false })
      .order('pillar_id');
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} outcomes</p>
        <Button onClick={() => setModal({ open: true })}>+ New outcome</Button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[2fr_120px_140px_180px_100px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Title</div>
              <div>Workstream</div>
              <div>Quarter</div>
              <div>Progress</div>
              <div>Status</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <EmptyState />
            ) : (
              rows.map((r) => {
                const pillar = pillars.find((p) => p.id === r.pillar_id);
                const pct =
                  r.target_value != null && r.current_value != null && r.target_value > 0
                    ? Math.min(1, r.current_value / r.target_value)
                    : null;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setModal({ open: true, row: r })}
                    className="grid w-full grid-cols-[2fr_120px_140px_180px_100px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                  >
                    <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
                    <p className="font-mono text-[11px] text-text-2">{pillar?.num ?? '—'}</p>
                    <p className="font-mono text-[11px] text-text-2">{r.quarter}</p>
                    <div>
                      {pct !== null ? (
                        <>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border-soft">
                            <div className="h-full rounded-full bg-accent" style={{ width: `${pct * 100}%` }} />
                          </div>
                          <p className="mt-1 font-mono text-[10.5px] text-text-2">
                            {formatMetric(r.current_value!, r.metric_unit)} / {formatMetric(r.target_value!, r.metric_unit)}
                          </p>
                        </>
                      ) : (
                        <span className="font-mono text-[10.5px] text-muted">no target</span>
                      )}
                    </div>
                    <StatusBadge status={r.status} />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <OutcomeModal
        open={modal.open}
        row={modal.row}
        pillars={pillars}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function OutcomeModal({
  open,
  row,
  pillars,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Outcome;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [quarter, setQuarter] = useState('');
  const [target, setTarget] = useState('');
  const [current, setCurrent] = useState('');
  const [unit, setUnit] = useState('');
  const [status, setStatus] = useState<(typeof OUTCOME_STATUSES)[number]>('on_track');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTitle(row.title);
      setDescription(row.description ?? '');
      setPillarId(row.pillar_id ?? '');
      setQuarter(row.quarter);
      setTarget(row.target_value != null ? String(row.target_value) : '');
      setCurrent(row.current_value != null ? String(row.current_value) : '');
      setUnit(row.metric_unit ?? '');
      setStatus(row.status as (typeof OUTCOME_STATUSES)[number]);
    } else {
      setTitle('');
      setDescription('');
      setPillarId(pillars[0]?.id ?? '');
      setQuarter(currentQuarterDefault());
      setTarget('');
      setCurrent('');
      setUnit('');
      setStatus('on_track');
    }
    setError(null);
    setBusy(false);
  }, [open, row, pillars]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !quarter.trim()) {
      setError('Title and quarter are required.');
      return;
    }
    setBusy(true);
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      pillar_id: pillarId || null,
      quarter: quarter.trim(),
      target_value: target.trim() ? Number(target) : null,
      current_value: current.trim() ? Number(current) : null,
      metric_unit: unit.trim() || null,
      status,
    };
    const { error: dbError } = row
      ? await supabase.from('outcomes').update(payload).eq('id', row.id)
      : await supabase.from('outcomes').insert(payload);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!row) return;
    if (!window.confirm(`Delete "${row.title}"?`)) return;
    setBusy(true);
    const { error: dbError } = await supabase.from('outcomes').delete().eq('id', row.id);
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
      title={row ? 'Edit outcome' : 'New outcome'}
      subtitle="Quarterly measurable outcome the workstream is committing to."
      size="md"
    >
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className={inputClass} placeholder="e.g. Secure $5M in new commitments" />
        </Field>
        <Field label="Description" hint="One sentence on what this measures.">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} rows={2} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workstream">
            <select value={pillarId} onChange={(e) => setPillarId(e.target.value)} className={inputClass}>
              <option value="">— Unit-wide —</option>
              {pillars.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.num} · {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Quarter" required hint="Format: 2026-Q3">
            <input type="text" value={quarter} onChange={(e) => setQuarter(e.target.value)} className={inputClass} placeholder="2026-Q3" />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Target value">
            <input type="number" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} placeholder="5000000" />
          </Field>
          <Field label="Current value">
            <input type="number" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputClass} placeholder="1200000" />
          </Field>
          <Field label="Unit" hint="e.g. USD, %, count">
            <input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass} placeholder="USD" />
          </Field>
        </div>
        <Field label="Status" required>
          <select value={status} onChange={(e) => setStatus(e.target.value as (typeof OUTCOME_STATUSES)[number])} className={inputClass}>
            {OUTCOME_STATUSES.map((s) => (
              <option key={s} value={s}>{s.replace('_', ' ')}</option>
            ))}
          </select>
        </Field>

        {error && <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">{error}</p>}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>{row && (<Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>)}</div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving' : 'Save'}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Risks tab
// -----------------------------------------------------------------------------

const RISK_CATEGORIES = ['political', 'financial', 'operational', 'reputational', 'technical', 'partnership'] as const;
const RISK_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const RISK_LIKELIHOODS = ['rare', 'possible', 'likely', 'almost_certain'] as const;
const RISK_STATUSES = ['open', 'mitigating', 'closed'] as const;

function RisksTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Risk[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Risk }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('risks')
      .select('*')
      .order('status')
      .order('severity', { ascending: false })
      .order('updated_at', { ascending: false });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} risks</p>
        <Button onClick={() => setModal({ open: true })}>+ New risk</Button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="grid grid-cols-[2fr_120px_120px_120px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Risk</div>
              <div>Workstream</div>
              <div>Severity</div>
              <div>Likelihood</div>
              <div>Status</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <EmptyState />
            ) : (
              rows.map((r) => {
                const pillar = pillars.find((p) => p.id === r.pillar_id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setModal({ open: true, row: r })}
                    className={`grid w-full grid-cols-[2fr_120px_120px_120px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2 ${r.status === 'closed' ? 'opacity-60' : ''}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
                        {r.category}
                      </p>
                    </div>
                    <p className="font-mono text-[11px] text-text-2">{pillar?.num ?? '—'}</p>
                    <SeverityChip severity={r.severity} />
                    <p className="font-mono text-[11px] text-text-2">{r.likelihood.replace('_', ' ')}</p>
                    <StatusBadge status={r.status} />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <RiskModal
        open={modal.open}
        row={modal.row}
        pillars={pillars}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function SeverityChip({ severity }: { severity: string }) {
  const map: Record<string, string> = {
    critical: 'bg-status-blocked/20 text-status-blocked',
    high: 'bg-status-blocked/10 text-status-blocked',
    medium: 'bg-status-at-risk/15 text-status-at-risk',
    low: 'bg-surface-3 text-text-2',
  };
  return (
    <span className={`inline-flex w-fit rounded-full px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${map[severity] ?? 'bg-surface-3 text-text-2'}`}>
      {severity}
    </span>
  );
}

function RiskModal({
  open,
  row,
  pillars,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Risk;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [category, setCategory] = useState<(typeof RISK_CATEGORIES)[number]>('operational');
  const [severity, setSeverity] = useState<(typeof RISK_SEVERITIES)[number]>('medium');
  const [likelihood, setLikelihood] = useState<(typeof RISK_LIKELIHOODS)[number]>('possible');
  const [status, setStatus] = useState<(typeof RISK_STATUSES)[number]>('open');
  const [mitigation, setMitigation] = useState('');
  const [targetClose, setTargetClose] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTitle(row.title);
      setDescription(row.description ?? '');
      setPillarId(row.pillar_id ?? '');
      setCategory(row.category as (typeof RISK_CATEGORIES)[number]);
      setSeverity(row.severity as (typeof RISK_SEVERITIES)[number]);
      setLikelihood(row.likelihood as (typeof RISK_LIKELIHOODS)[number]);
      setStatus(row.status as (typeof RISK_STATUSES)[number]);
      setMitigation(row.mitigation ?? '');
      setTargetClose(row.target_close_date ?? '');
    } else {
      setTitle('');
      setDescription('');
      setPillarId('');
      setCategory('operational');
      setSeverity('medium');
      setLikelihood('possible');
      setStatus('open');
      setMitigation('');
      setTargetClose('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      pillar_id: pillarId || null,
      category,
      severity,
      likelihood,
      status,
      mitigation: mitigation.trim() || null,
      target_close_date: targetClose || null,
      closed_at: status === 'closed' && row?.status !== 'closed' ? new Date().toISOString() : row?.closed_at ?? null,
    };
    const { error: dbError } = row
      ? await supabase.from('risks').update(payload).eq('id', row.id)
      : await supabase.from('risks').insert(payload);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!row) return;
    if (!window.confirm(`Delete risk "${row.title}"?`)) return;
    setBusy(true);
    const { error: dbError } = await supabase.from('risks').delete().eq('id', row.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title={row ? 'Edit risk' : 'New risk'} subtitle="Severity × likelihood drives the order on the Minister's board." size="md">
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className={inputClass} placeholder="e.g. Donor concentration in Mastercard Foundation" />
        </Field>
        <Field label="Description">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} rows={2} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workstream">
            <select value={pillarId} onChange={(e) => setPillarId(e.target.value)} className={inputClass}>
              <option value="">— Unit-wide —</option>
              {pillars.map((p) => (
                <option key={p.id} value={p.id}>{p.num} · {p.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value as (typeof RISK_CATEGORIES)[number])} className={inputClass}>
              {RISK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Severity">
            <select value={severity} onChange={(e) => setSeverity(e.target.value as (typeof RISK_SEVERITIES)[number])} className={inputClass}>
              {RISK_SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Likelihood">
            <select value={likelihood} onChange={(e) => setLikelihood(e.target.value as (typeof RISK_LIKELIHOODS)[number])} className={inputClass}>
              {RISK_LIKELIHOODS.map((l) => <option key={l} value={l}>{l.replace('_', ' ')}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as (typeof RISK_STATUSES)[number])} className={inputClass}>
              {RISK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Mitigation" hint="What are we doing about it?">
          <textarea value={mitigation} onChange={(e) => setMitigation(e.target.value)} className={textareaClass} rows={3} />
        </Field>
        <Field label="Target close date">
          <input type="date" value={targetClose} onChange={(e) => setTargetClose(e.target.value)} className={inputClass} />
        </Field>

        {error && <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">{error}</p>}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>{row && (<Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>)}</div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving' : 'Save'}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Decisions tab
// -----------------------------------------------------------------------------

const DECISION_STATUSES = ['pending', 'made', 'deferred', 'withdrawn'] as const;
const DECISION_URGENCIES = ['low', 'normal', 'high', 'urgent'] as const;

function DecisionsTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Decision }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('decisions')
      .select('*')
      .order('status')
      .order('urgency', { ascending: false })
      .order('created_at', { ascending: false });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} decisions</p>
        <Button onClick={() => setModal({ open: true })}>+ New decision</Button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[900px]">
            <div className="grid grid-cols-[2fr_120px_100px_120px_140px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Decision</div>
              <div>Workstream</div>
              <div>Urgency</div>
              <div>Status</div>
              <div>Decided</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <EmptyState />
            ) : (
              rows.map((r) => {
                const pillar = pillars.find((p) => p.id === r.pillar_id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setModal({ open: true, row: r })}
                    className={`grid w-full grid-cols-[2fr_120px_100px_120px_140px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2 ${r.status === 'withdrawn' ? 'opacity-60' : ''}`}
                  >
                    <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
                    <p className="font-mono text-[11px] text-text-2">{pillar?.num ?? '—'}</p>
                    <p className="font-mono text-[11px] text-text-2">{r.urgency}</p>
                    <StatusBadge status={r.status} />
                    <p className="font-mono text-[11px] text-text-2">
                      {r.decision_date ? format(parseISO(r.decision_date), 'd MMM yyyy') : '—'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <DecisionModal
        open={modal.open}
        row={modal.row}
        pillars={pillars}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function DecisionModal({
  open,
  row,
  pillars,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Decision;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [status, setStatus] = useState<(typeof DECISION_STATUSES)[number]>('pending');
  const [urgency, setUrgency] = useState<(typeof DECISION_URGENCIES)[number]>('normal');
  const [decidedBy, setDecidedBy] = useState('');
  const [decisionDate, setDecisionDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTitle(row.title);
      setRationale(row.rationale ?? '');
      setPillarId(row.pillar_id ?? '');
      setStatus(row.status as (typeof DECISION_STATUSES)[number]);
      setUrgency(row.urgency as (typeof DECISION_URGENCIES)[number]);
      setDecidedBy(row.decided_by ?? '');
      setDecisionDate(row.decision_date ?? '');
    } else {
      setTitle('');
      setRationale('');
      setPillarId('');
      setStatus('pending');
      setUrgency('normal');
      setDecidedBy('');
      setDecisionDate('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    const payload = {
      title: title.trim(),
      rationale: rationale.trim() || null,
      pillar_id: pillarId || null,
      status,
      urgency,
      decided_by: decidedBy.trim() || null,
      decision_date: decisionDate || null,
    };
    const { error: dbError } = row
      ? await supabase.from('decisions').update(payload).eq('id', row.id)
      : await supabase.from('decisions').insert(payload);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  async function remove() {
    if (!row) return;
    if (!window.confirm(`Delete decision "${row.title}"?`)) return;
    setBusy(true);
    const { error: dbError } = await supabase.from('decisions').delete().eq('id', row.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title={row ? 'Edit decision' : 'New decision'} subtitle="Pending decisions surface on the Minister's board." size="md">
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className={inputClass} placeholder="e.g. Accept Mastercard EdTech track terms" />
        </Field>
        <Field label="Rationale / context">
          <textarea value={rationale} onChange={(e) => setRationale(e.target.value)} className={textareaClass} rows={3} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workstream">
            <select value={pillarId} onChange={(e) => setPillarId(e.target.value)} className={inputClass}>
              <option value="">— Unit-wide —</option>
              {pillars.map((p) => <option key={p.id} value={p.id}>{p.num} · {p.name}</option>)}
            </select>
          </Field>
          <Field label="Urgency">
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as (typeof DECISION_URGENCIES)[number])} className={inputClass}>
              {DECISION_URGENCIES.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Status">
            <select value={status} onChange={(e) => setStatus(e.target.value as (typeof DECISION_STATUSES)[number])} className={inputClass}>
              {DECISION_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Decided by">
            <input type="text" value={decidedBy} onChange={(e) => setDecidedBy(e.target.value)} className={inputClass} placeholder="Minister · Akwasi · Steering committee" />
          </Field>
          <Field label="Decision date">
            <input type="date" value={decisionDate} onChange={(e) => setDecisionDate(e.target.value)} className={inputClass} />
          </Field>
        </div>

        {error && <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">{error}</p>}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>{row && (<Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>)}</div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving' : 'Save'}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Highlights tab
// -----------------------------------------------------------------------------

// HIGHLIGHT_KINDS + HighlightKind are imported from lib/drafters/highlight-insert.ts
// (single source of truth shared with the typed insert contract).

async function attributeRun(runId: string, recordId: string): Promise<void> {
  try {
    const { data: sessionRes } = await supabase.auth.getSession();
    const token = sessionRes.session?.access_token;
    if (!token) return;
    await fetch('/api/drafts/attribute', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ runId, recordId }),
    });
  } catch {
    // best-effort provenance
  }
}

function HighlightsTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Highlight[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Highlight }>({ open: false });
  const [aiPrefill, setAiPrefill] = useState<HighlightDraft | null>(null);
  const [aiQueue, setAiQueue] = useState<HighlightDraft[]>([]);
  const [aiSource, setAiSource] = useState<'gemini' | 'fallback' | null>(null);
  const [aiRunId, setAiRunId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('weekly_highlights')
      .select('*')
      .order('featured_until', { ascending: false })
      .order('created_at', { ascending: false });
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} highlights</p>
        <div className="flex items-center gap-2">
          <AiDraftButton<HighlightDraft[]>
            kind="weekly-highlights"
            input={{}}
            label="Suggest highlights"
            onDraft={(drafts, meta) => {
              setAiSource(meta.source);
              setAiRunId(meta.runId);
              if (drafts.length === 0) {
                window.alert('Nothing moved this week — no highlights to suggest.');
                return;
              }
              const [first, ...rest] = drafts;
              setAiQueue(rest);
              setAiPrefill(first);
              setModal({ open: true });
            }}
          />
          <Button onClick={() => { setAiPrefill(null); setModal({ open: true }); }}>+ New highlight</Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[820px]">
            <div className="grid grid-cols-[2fr_120px_120px_180px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Title</div>
              <div>Workstream</div>
              <div>Kind</div>
              <div>Featured window</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <EmptyState />
            ) : (
              rows.map((r) => {
                const pillar = pillars.find((p) => p.id === r.pillar_id);
                const today = new Date();
                const inWindow = parseISO(r.featured_from) <= today && parseISO(r.featured_until) >= today;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setModal({ open: true, row: r })}
                    className={`grid w-full grid-cols-[2fr_120px_120px_180px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2 ${inWindow ? '' : 'opacity-60'}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
                      {r.body && <p className="mt-0.5 truncate text-[11.5px] text-text-2">{r.body}</p>}
                    </div>
                    <p className="font-mono text-[11px] text-text-2">{pillar?.num ?? '—'}</p>
                    <p className="font-mono text-[11px] text-text-2">{r.kind}</p>
                    <p className="font-mono text-[11px] text-text-2">
                      {format(parseISO(r.featured_from), 'd MMM')} → {format(parseISO(r.featured_until), 'd MMM')}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <HighlightModal
        open={modal.open}
        row={modal.row}
        prefill={modal.row ? null : aiPrefill}
        aiNoticeSource={modal.row ? null : (aiPrefill ? aiSource : null)}
        aiOrigin={modal.row ? false : !!aiPrefill}
        pillars={pillars}
        onClose={() => { setModal({ open: false }); setAiPrefill(null); setAiQueue([]); }}
        onSaved={(savedId?: string) => {
          load();
          // Attribute the AI run to the first saved suggestion in the batch.
          if (aiRunId && savedId) {
            void attributeRun(aiRunId, savedId);
            setAiRunId(null);
          }
          if (aiQueue.length > 0) {
            const [next, ...rest] = aiQueue;
            setAiQueue(rest);
            setAiPrefill(next);
            setModal({ open: true });
          } else {
            setModal({ open: false });
            setAiPrefill(null);
            setAiSource(null);
          }
        }}
      />
    </div>
  );
}

function HighlightModal({ open, row, prefill, aiNoticeSource, aiOrigin, pillars, onClose, onSaved }: {
  open: boolean;
  row?: Highlight;
  prefill?: HighlightDraft | null;
  aiNoticeSource?: 'gemini' | 'fallback' | null;
  /*
    True when this is a new highlight seeded by the AI drafter. Such a
    save is inserted as publish_status='draft' + proposed_by so it lands
    in /admin/proposals for an explicit publish gate (AI proposes, human
    approves) rather than auto-publishing to the Minister's board. A
    manual "+ New highlight" by an admin keeps the direct-publish default.
  */
  aiOrigin?: boolean;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: (savedId?: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pillarId, setPillarId] = useState('');
  const [kind, setKind] = useState<(typeof HIGHLIGHT_KINDS)[number]>('win');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTitle(row.title);
      setBody(row.body ?? '');
      setPillarId(row.pillar_id ?? '');
      setKind(row.kind as (typeof HIGHLIGHT_KINDS)[number]);
      setFrom(row.featured_from);
      setUntil(row.featured_until);
    } else if (prefill) {
      const today = format(new Date(), 'yyyy-MM-dd');
      const inSeven = format(new Date(Date.now() + 7 * 86_400_000), 'yyyy-MM-dd');
      setTitle(prefill.title);
      setBody(prefill.body);
      setPillarId(prefill.pillar_id ?? '');
      setKind((prefill.kind as (typeof HIGHLIGHT_KINDS)[number]) ?? 'win');
      setFrom(prefill.featured_from || today);
      setUntil(prefill.featured_until || inSeven);
    } else {
      const today = format(new Date(), 'yyyy-MM-dd');
      const inSeven = format(new Date(Date.now() + 7 * 86_400_000), 'yyyy-MM-dd');
      setTitle('');
      setBody('');
      setPillarId('');
      setKind('win');
      setFrom(today);
      setUntil(inSeven);
    }
    setError(null);
    setBusy(false);
  }, [open, row, prefill]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    const payload: HighlightFields = {
      title: title.trim(),
      body: body.trim() || null,
      pillar_id: pillarId || null,
      kind,
      featured_from: from,
      featured_until: until,
    };
    let savedId: string | undefined = row?.id;
    if (row) {
      const { error: dbError } = await supabase.from('weekly_highlights').update(payload).eq('id', row.id);
      if (dbError) { setBusy(false); setError(dbError.message); return; }
    } else {
      // AI-origin inserts MUST land as a draft owned by a human, who approves
      // them in /admin/proposals before they reach the board; manual admin
      // inserts keep the table's publish default. buildHighlightInsert's typed
      // contract enforces this — see lib/drafters/highlight-insert.ts.
      let origin: HighlightOrigin = { aiOrigin: false };
      if (aiOrigin) {
        const { data: userRes } = await supabase.auth.getUser();
        const proposedBy = userRes.user?.id;
        if (!proposedBy) {
          // Fail loud rather than insert a proposer-less / auto-published draft.
          setBusy(false);
          setError('Could not confirm your account to attribute the AI draft. Please sign in again.');
          return;
        }
        origin = { aiOrigin: true, proposedBy };
      }
      const { data: ins, error: dbError } = await supabase
        .from('weekly_highlights')
        .insert(buildHighlightInsert(payload, origin))
        .select('id')
        .maybeSingle();
      if (dbError) { setBusy(false); setError(dbError.message); return; }
      savedId = ins?.id;
    }
    setBusy(false);
    onSaved(savedId);
  }

  async function remove() {
    if (!row) return;
    if (!window.confirm(`Delete highlight "${row.title}"?`)) return;
    setBusy(true);
    const { error: dbError } = await supabase.from('weekly_highlights').delete().eq('id', row.id);
    setBusy(false);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal open={open} onClose={onClose} title={row ? 'Edit highlight' : 'New highlight'} subtitle="Curated win or milestone for the Minister's Monday board." size="md">
      <form onSubmit={save} className="space-y-4">
        {aiNoticeSource && <AiDraftNotice source={aiNoticeSource} />}
        <Field label="Title" required>
          <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} required className={inputClass} placeholder="e.g. UNDP committed $2M to Phase 2" />
        </Field>
        <Field label="Body" hint="One or two sentences of context.">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} className={textareaClass} rows={3} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Workstream">
            <select value={pillarId} onChange={(e) => setPillarId(e.target.value)} className={inputClass}>
              <option value="">— Unit-wide —</option>
              {pillars.map((p) => <option key={p.id} value={p.id}>{p.num} · {p.name}</option>)}
            </select>
          </Field>
          <Field label="Kind">
            <select value={kind} onChange={(e) => setKind(e.target.value as (typeof HIGHLIGHT_KINDS)[number])} className={inputClass}>
              {HIGHLIGHT_KINDS.map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Featured from" required>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required className={inputClass} />
          </Field>
          <Field label="Featured until" required>
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} required className={inputClass} />
          </Field>
        </div>

        {error && <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">{error}</p>}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>{row && (<Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>)}</div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Saving' : 'Save'}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Shared
// -----------------------------------------------------------------------------

function EmptyState() {
  return (
    <div className="px-5 py-10 text-center text-[13px] text-muted">
      Nothing here yet. Click the button above to add the first entry.
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    on_track: { label: 'on track', cls: 'bg-status-on-track/15 text-status-on-track' },
    at_risk: { label: 'at risk', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    behind: { label: 'behind', cls: 'bg-status-blocked/15 text-status-blocked' },
    achieved: { label: 'achieved', cls: 'bg-status-done/15 text-status-done' },
    paused: { label: 'paused', cls: 'bg-surface-3 text-text-2' },
    open: { label: 'open', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    mitigating: { label: 'mitigating', cls: 'bg-status-done/15 text-status-done' },
    closed: { label: 'closed', cls: 'bg-surface-3 text-text-2' },
    pending: { label: 'pending', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    made: { label: 'made', cls: 'bg-status-on-track/15 text-status-on-track' },
    deferred: { label: 'deferred', cls: 'bg-surface-3 text-text-2' },
    withdrawn: { label: 'withdrawn', cls: 'bg-surface-3 text-text-2' },
  };
  const m = map[status] ?? { label: status, cls: 'bg-surface-3 text-text-2' };
  return (
    <span className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${m.cls}`}>
      {m.label}
    </span>
  );
}

function formatMetric(value: number, unit: string | null | undefined): string {
  if (unit === 'USD' || unit === '$') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
  }
  if (unit === '%') return `${value}%`;
  const formatted = new Intl.NumberFormat('en-US').format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

function currentQuarterDefault(): string {
  const d = new Date();
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()}-Q${q}`;
}
