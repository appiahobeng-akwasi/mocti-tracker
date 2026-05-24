import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Modal, Field, Button, inputClass, textareaClass } from './Modal';

type Pillar = Tables<'pillars'>;
type Message = Tables<'comms_messages'>;
type Spokesperson = Tables<'comms_spokespersons'>;
type PressContact = Tables<'comms_press_contacts'>;
type Asset = Tables<'comms_assets'>;
type Audience = Tables<'comms_audiences'>;
type AudienceMessage = Tables<'comms_audience_messages'>;
type MediaMention = Tables<'comms_media_mentions'>;
type ReachKpi = Tables<'comms_reach_kpis'>;

type Tab = 'messages' | 'spokespersons' | 'press' | 'assets' | 'audiences' | 'monitoring';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'messages', label: 'Messages' },
  { key: 'spokespersons', label: 'Spokespersons' },
  { key: 'press', label: 'Press CRM' },
  { key: 'assets', label: 'Assets' },
  { key: 'audiences', label: 'Audiences' },
  { key: 'monitoring', label: 'Monitoring' },
];

const MESSAGE_TIERS = ['pillar_narrative', 'key_message', 'proof_point'] as const;
const MESSAGE_TIER_LABELS: Record<(typeof MESSAGE_TIERS)[number], string> = {
  pillar_narrative: 'Pillar narrative',
  key_message: 'Key message',
  proof_point: 'Proof point',
};
const MESSAGE_STATUSES = ['draft', 'approved', 'retired'] as const;
const BRIEFING_STATUSES = ['not_briefed', 'briefed', 'needs_refresh'] as const;
const BRIEFING_LABELS: Record<(typeof BRIEFING_STATUSES)[number], string> = {
  not_briefed: 'Not briefed',
  briefed: 'Briefed',
  needs_refresh: 'Needs refresh',
};
const PRESS_SENTIMENTS = ['friendly', 'neutral', 'critical', 'unknown'] as const;
const ASSET_KINDS = [
  'deck',
  'talking_points',
  'factsheet',
  'q_and_a',
  'press_release',
  'video',
  'image',
  'op_ed',
  'social',
  'other',
] as const;
const ASSET_STATUSES = ['draft', 'review', 'approved', 'retired'] as const;
const MEDIA_SENTIMENTS = ['positive', 'neutral', 'negative', 'mixed'] as const;

/*
  Admin CRUD for Phase 6 strategic comms. One page, six tabs:

    Messages       Hierarchical narrative (pillar → key message → proof point)
    Spokespersons  Who can speak on what, with briefing status
    Press CRM      Journalist contact register with sentiment + last-touch
    Assets         Library of decks / Q&As / press releases / videos
    Audiences      Audience definitions + audience × message framing matrix
    Monitoring     Media mentions log + quarterly reach KPI snapshots

  Patterns mirror /admin/delivery: PageShell + tab nav synced to ?tab=,
  table-style list + add/edit modal per tab.
*/
export function CommsAdminPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <CommsAdminContent />
      </div>
    </PageShell>
  );
}

function CommsAdminContent() {
  const [tab, setTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'messages';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param === 'messages' ||
      param === 'spokespersons' ||
      param === 'press' ||
      param === 'assets' ||
      param === 'audiences' ||
      param === 'monitoring'
    ) {
      return param;
    }
    return 'messages';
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
          <p className="text-[14px] text-text-2">Admin · Strategic comms</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Narrative, spokespersons, press, reach
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Where the ministry's voice gets written down. Approved messages
            cascade into briefings, press packs, and the weekly digest;
            audiences turn them into matched framing per stakeholder group.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-md border border-border bg-surface p-1">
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
        {tab === 'messages' && <MessagesTab pillars={pillars} />}
        {tab === 'spokespersons' && <SpokespersonsTab pillars={pillars} />}
        {tab === 'press' && <PressContactsTab />}
        {tab === 'assets' && <AssetsTab pillars={pillars} />}
        {tab === 'audiences' && <AudiencesTab />}
        {tab === 'monitoring' && <MonitoringTab />}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Messages tab — hierarchical narrative
// -----------------------------------------------------------------------------

function MessagesTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Message; parent?: Message }>({
    open: false,
  });
  const [filterPillar, setFilterPillar] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('comms_messages')
      .select('*')
      .order('tier', { ascending: true })
      .order('sort_order')
      .order('created_at');
    setRows((data ?? []) as Message[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Group into a 3-level tree: pillar narrative → key messages → proof points.
  const tree = useMemo(() => {
    const filtered = filterPillar ? rows.filter((r) => r.pillar_id === filterPillar) : rows;
    const narratives = filtered.filter((r) => r.tier === 'pillar_narrative');
    const keys = filtered.filter((r) => r.tier === 'key_message');
    const proofs = filtered.filter((r) => r.tier === 'proof_point');
    // Orphan keys / proofs (no parent assigned) get a virtual "Unassigned" bucket.
    const orphanKeys = keys.filter((k) => !k.parent_id);
    const orphanProofs = proofs.filter((p) => !p.parent_id);
    return { narratives, keys, proofs, orphanKeys, orphanProofs };
  }, [rows, filterPillar]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <p className="font-mono text-[11px] text-muted">{rows.length} messages</p>
          <select
            value={filterPillar}
            onChange={(e) => setFilterPillar(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-2"
          >
            <option value="">All workstreams</option>
            {pillars.map((p) => (
              <option key={p.id} value={p.id}>
                {p.num} · {p.name}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={() => setModal({ open: true })}>+ New message</Button>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
        ) : tree.narratives.length === 0 && tree.orphanKeys.length === 0 && tree.orphanProofs.length === 0 ? (
          <EmptyState label="No messages drafted yet — start with a pillar narrative." />
        ) : (
          <div className="divide-y divide-border-soft">
            {tree.narratives.map((n) => {
              const pillar = pillars.find((p) => p.id === n.pillar_id);
              const children = tree.keys.filter((k) => k.parent_id === n.id);
              return (
                <MessageRow
                  key={n.id}
                  row={n}
                  pillar={pillar}
                  depth={0}
                  onEdit={() => setModal({ open: true, row: n })}
                  onAddChild={() => setModal({ open: true, parent: n })}
                >
                  {children.map((k) => {
                    const proofs = tree.proofs.filter((p) => p.parent_id === k.id);
                    return (
                      <MessageRow
                        key={k.id}
                        row={k}
                        depth={1}
                        onEdit={() => setModal({ open: true, row: k })}
                        onAddChild={() => setModal({ open: true, parent: k })}
                      >
                        {proofs.map((p) => (
                          <MessageRow
                            key={p.id}
                            row={p}
                            depth={2}
                            onEdit={() => setModal({ open: true, row: p })}
                          />
                        ))}
                      </MessageRow>
                    );
                  })}
                </MessageRow>
              );
            })}
            {(tree.orphanKeys.length > 0 || tree.orphanProofs.length > 0) && (
              <div className="bg-status-warning/5 px-5 py-3">
                <p className="kicker mb-2 text-status-warning">Unassigned</p>
                <p className="font-mono text-[10.5px] text-text-2">
                  These messages aren't attached to a parent. Edit them to set a parent message.
                </p>
                <div className="mt-2 space-y-1">
                  {tree.orphanKeys.map((k) => (
                    <MessageRow
                      key={k.id}
                      row={k}
                      depth={0}
                      onEdit={() => setModal({ open: true, row: k })}
                    />
                  ))}
                  {tree.orphanProofs.map((p) => (
                    <MessageRow
                      key={p.id}
                      row={p}
                      depth={0}
                      onEdit={() => setModal({ open: true, row: p })}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <MessageModal
        open={modal.open}
        row={modal.row}
        parent={modal.parent}
        pillars={pillars}
        allMessages={rows}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function MessageRow({
  row,
  pillar,
  depth,
  onEdit,
  onAddChild,
  children,
}: {
  row: Message;
  pillar?: Pillar;
  depth: number;
  onEdit: () => void;
  onAddChild?: () => void;
  children?: React.ReactNode;
}) {
  const tierLabel = MESSAGE_TIER_LABELS[row.tier as (typeof MESSAGE_TIERS)[number]];
  return (
    <div style={{ paddingLeft: `${depth * 20}px` }}>
      <div className="flex items-baseline justify-between gap-3 px-5 py-3 hover:bg-surface-2">
        <button
          type="button"
          onClick={onEdit}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex items-center gap-2">
            <span className="kicker text-accent">{tierLabel}</span>
            {pillar && (
              <span className="font-mono text-[10.5px] text-text-2">{pillar.num}</span>
            )}
            <StatusBadge status={row.status} />
          </div>
          <p className="mt-1 text-[13.5px] font-bold text-text">{row.title}</p>
          {row.body && (
            <p className="mt-0.5 line-clamp-2 font-mono text-[10.5px] text-text-2">{row.body}</p>
          )}
        </button>
        {onAddChild && (
          <button
            type="button"
            onClick={onAddChild}
            className="shrink-0 kicker text-text-2 transition-colors hover:text-accent"
          >
            + add child
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function MessageModal({
  open,
  row,
  parent,
  pillars,
  allMessages,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Message;
  parent?: Message;
  pillars: Pillar[];
  allMessages: Message[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tier, setTier] = useState<(typeof MESSAGE_TIERS)[number]>('pillar_narrative');
  const [pillarId, setPillarId] = useState('');
  const [parentId, setParentId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<(typeof MESSAGE_STATUSES)[number]>('draft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTier(row.tier as (typeof MESSAGE_TIERS)[number]);
      setPillarId(row.pillar_id ?? '');
      setParentId(row.parent_id ?? '');
      setTitle(row.title);
      setBody(row.body ?? '');
      setStatus(row.status as (typeof MESSAGE_STATUSES)[number]);
    } else if (parent) {
      // Adding a child of `parent` — default to next tier down.
      const childTier =
        parent.tier === 'pillar_narrative'
          ? 'key_message'
          : parent.tier === 'key_message'
            ? 'proof_point'
            : 'proof_point';
      setTier(childTier);
      setPillarId(parent.pillar_id ?? '');
      setParentId(parent.id);
      setTitle('');
      setBody('');
      setStatus('draft');
    } else {
      setTier('pillar_narrative');
      setPillarId(pillars[0]?.id ?? '');
      setParentId('');
      setTitle('');
      setBody('');
      setStatus('draft');
    }
    setError(null);
    setBusy(false);
  }, [open, row, parent, pillars]);

  const parentOptions = useMemo(() => {
    if (tier === 'pillar_narrative') return [];
    if (tier === 'key_message') return allMessages.filter((m) => m.tier === 'pillar_narrative');
    return allMessages.filter((m) => m.tier === 'key_message');
  }, [tier, allMessages]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const payload = {
      tier,
      pillar_id: pillarId || null,
      parent_id: tier === 'pillar_narrative' ? null : parentId || null,
      title: title.trim(),
      body: body.trim() || null,
      status,
      approved_at:
        status === 'approved'
          ? row?.approved_at ?? new Date().toISOString()
          : null,
      owner_id: row?.owner_id ?? userResp.user?.id ?? null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_messages').update(payload).eq('id', row.id)
      : await supabase.from('comms_messages').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (
      !window.confirm(
        'Delete this message? Any child messages will be cascaded. This cannot be undone.',
      )
    )
      return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_messages').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit message' : 'New message'}
      subtitle="Narrative cascades down: pillar narrative → key message → proof point."
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Tier" required>
            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as (typeof MESSAGE_TIERS)[number])}
              className={inputClass}
              disabled={!!row}
            >
              {MESSAGE_TIERS.map((t) => (
                <option key={t} value={t}>
                  {MESSAGE_TIER_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Workstream">
            <select
              value={pillarId}
              onChange={(e) => setPillarId(e.target.value)}
              className={inputClass}
            >
              <option value="">—</option>
              {pillars.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.num} · {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {tier !== 'pillar_narrative' && (
          <Field
            label="Parent message"
            hint={tier === 'key_message' ? 'Pick a pillar narrative.' : 'Pick a key message.'}
          >
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className={inputClass}
            >
              <option value="">— Unassigned</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Title" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className={inputClass}
            placeholder="e.g. Sierra Leone is building Africa's most credible digital backbone"
          />
        </Field>

        <Field label="Body" hint="The full statement. Spokespersons read from this.">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            className={textareaClass}
            placeholder="3–5 sentences. Use plain language. Lead with the user."
          />
        </Field>

        <Field label="Status">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as (typeof MESSAGE_STATUSES)[number])}
            className={inputClass}
          >
            {MESSAGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Spokespersons tab
// -----------------------------------------------------------------------------

function SpokespersonsTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Spokesperson[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Spokesperson }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('comms_spokespersons')
      .select('*')
      .order('name');
    setRows((data ?? []) as Spokesperson[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-muted">{rows.length} spokespersons</p>
        <Button onClick={() => setModal({ open: true })}>+ New spokesperson</Button>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState label="No spokespersons registered yet." />
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setModal({ open: true, row: s })}
                className="rounded-md border border-border-soft bg-surface-2 p-4 text-left transition-colors hover:border-border hover:bg-surface"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-extrabold text-text">{s.name}</p>
                    {s.title && (
                      <p className="font-mono text-[10.5px] text-text-2">{s.title}</p>
                    )}
                  </div>
                  <BriefingBadge status={s.briefing_status} />
                </div>
                {s.topics && s.topics.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.topics.slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] text-text-2"
                      >
                        {t}
                      </span>
                    ))}
                    {s.topics.length > 4 && (
                      <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] text-text-2">
                        +{s.topics.length - 4}
                      </span>
                    )}
                  </div>
                )}
                {s.pillar_ids && s.pillar_ids.length > 0 && (
                  <p className="mt-2 font-mono text-[10.5px] text-muted">
                    Pillars: {s.pillar_ids.map((id) => pillars.find((p) => p.id === id)?.num ?? id).join(', ')}
                  </p>
                )}
                {s.availability && (
                  <p className="mt-1 font-mono text-[10.5px] text-text-2">{s.availability}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <SpokespersonModal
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

function SpokespersonModal({
  open,
  row,
  pillars,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Spokesperson;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [topics, setTopics] = useState('');
  const [pillarIds, setPillarIds] = useState<string[]>([]);
  const [availability, setAvailability] = useState('');
  const [briefingStatus, setBriefingStatus] = useState<(typeof BRIEFING_STATUSES)[number]>('not_briefed');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setName(row.name);
      setTitle(row.title ?? '');
      setTopics((row.topics ?? []).join(', '));
      setPillarIds(row.pillar_ids ?? []);
      setAvailability(row.availability ?? '');
      setBriefingStatus(row.briefing_status as (typeof BRIEFING_STATUSES)[number]);
      setEmail(row.contact_email ?? '');
      setPhone(row.contact_phone ?? '');
      setNotes(row.notes ?? '');
    } else {
      setName('');
      setTitle('');
      setTopics('');
      setPillarIds([]);
      setAvailability('');
      setBriefingStatus('not_briefed');
      setEmail('');
      setPhone('');
      setNotes('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      name: name.trim(),
      title: title.trim() || null,
      topics: topics
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      pillar_ids: pillarIds.length > 0 ? pillarIds : null,
      availability: availability.trim() || null,
      briefing_status: briefingStatus,
      contact_email: email.trim() || null,
      contact_phone: phone.trim() || null,
      notes: notes.trim() || null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_spokespersons').update(payload).eq('id', row.id)
      : await supabase.from('comms_spokespersons').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (!window.confirm('Remove this spokesperson?')) return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_spokespersons').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit spokesperson' : 'New spokesperson'}
      subtitle="Register someone who can speak on the record."
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={inputClass}
              placeholder="Hon. Salima Bah"
            />
          </Field>
          <Field label="Title">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
              placeholder="Minister of Communication, Technology and Innovation"
            />
          </Field>
        </div>

        <Field
          label="Topics"
          hint="Comma-separated. What they can speak on credibly."
        >
          <input
            type="text"
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            className={inputClass}
            placeholder="DPI, AI policy, Digital Identity, Telecoms"
          />
        </Field>

        <Field label="Pillars covered" hint="Workstreams this spokesperson is briefed on.">
          <div className="flex flex-wrap gap-1.5">
            {pillars.map((p) => {
              const active = pillarIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setPillarIds((prev) =>
                      prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id],
                    )
                  }
                  className={`rounded-full border px-3 py-1 font-mono text-[11px] transition-colors ${
                    active
                      ? 'border-accent bg-surface-2 text-accent'
                      : 'border-border-soft bg-surface text-text-2 hover:border-border hover:text-text'
                  }`}
                >
                  {p.num} · {p.name}
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Availability">
            <input
              type="text"
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
              className={inputClass}
              placeholder="Mon–Wed only · Backup outside Freetown"
            />
          </Field>
          <Field label="Briefing status">
            <select
              value={briefingStatus}
              onChange={(e) =>
                setBriefingStatus(e.target.value as (typeof BRIEFING_STATUSES)[number])
              }
              className={inputClass}
            >
              {BRIEFING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BRIEFING_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Contact email">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Contact phone">
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="Anything else: presentation style, sensitivities, must-mention items."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Press contacts tab — journalist CRM
// -----------------------------------------------------------------------------

function PressContactsTab() {
  const [rows, setRows] = useState<PressContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: PressContact }>({ open: false });
  const [filterSentiment, setFilterSentiment] = useState<string>('');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('comms_press_contacts')
      .select('*')
      .order('last_contacted_at', { ascending: false, nullsFirst: false })
      .order('name');
    setRows((data ?? []) as PressContact[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    let out = rows;
    if (filterSentiment) out = out.filter((r) => r.sentiment === filterSentiment);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      out = out.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          (r.outlet ?? '').toLowerCase().includes(q) ||
          (r.beat ?? '').toLowerCase().includes(q),
      );
    }
    return out;
  }, [rows, filterSentiment, search]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <p className="font-mono text-[11px] text-muted">{filtered.length} contacts</p>
          <select
            value={filterSentiment}
            onChange={(e) => setFilterSentiment(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-2"
          >
            <option value="">Any sentiment</option>
            {PRESS_SENTIMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, outlet, beat"
            className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text"
          />
        </div>
        <Button onClick={() => setModal({ open: true })}>+ New contact</Button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[1.6fr_1.4fr_1fr_120px_140px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Name</div>
              <div>Outlet</div>
              <div>Beat</div>
              <div>Sentiment</div>
              <div>Last contacted</div>
              <div>Next action</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : filtered.length === 0 ? (
              <EmptyState label={rows.length === 0 ? 'No press contacts logged yet.' : 'No contacts match your filter.'} />
            ) : (
              filtered.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setModal({ open: true, row: r })}
                  className="grid w-full grid-cols-[1.6fr_1.4fr_1fr_120px_140px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-text">{r.name}</p>
                    {r.email && (
                      <p className="truncate font-mono text-[10.5px] text-muted">{r.email}</p>
                    )}
                  </div>
                  <p className="truncate font-mono text-[11.5px] text-text-2">{r.outlet ?? '—'}</p>
                  <p className="truncate font-mono text-[11.5px] text-text-2">{r.beat ?? '—'}</p>
                  <SentimentBadge sentiment={r.sentiment} kind="press" />
                  <p className="font-mono text-[10.5px] text-text-2">
                    {r.last_contacted_at ? format(parseISO(r.last_contacted_at), 'd MMM yyyy') : '—'}
                  </p>
                  <p className="truncate font-mono text-[10.5px] text-text-2">
                    {r.next_action ?? '—'}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <PressContactModal
        open={modal.open}
        row={modal.row}
        onClose={() => setModal({ open: false })}
        onSaved={() => {
          setModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function PressContactModal({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: PressContact;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [outlet, setOutlet] = useState('');
  const [beat, setBeat] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sentiment, setSentiment] = useState<(typeof PRESS_SENTIMENTS)[number]>('neutral');
  const [lastContactedAt, setLastContactedAt] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setName(row.name);
      setOutlet(row.outlet ?? '');
      setBeat(row.beat ?? '');
      setEmail(row.email ?? '');
      setPhone(row.phone ?? '');
      setSentiment(row.sentiment as (typeof PRESS_SENTIMENTS)[number]);
      setLastContactedAt(row.last_contacted_at ?? '');
      setNextAction(row.next_action ?? '');
      setNotes(row.notes ?? '');
    } else {
      setName('');
      setOutlet('');
      setBeat('');
      setEmail('');
      setPhone('');
      setSentiment('neutral');
      setLastContactedAt('');
      setNextAction('');
      setNotes('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      name: name.trim(),
      outlet: outlet.trim() || null,
      beat: beat.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      sentiment,
      last_contacted_at: lastContactedAt || null,
      next_action: nextAction.trim() || null,
      notes: notes.trim() || null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_press_contacts').update(payload).eq('id', row.id)
      : await supabase.from('comms_press_contacts').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (!window.confirm('Remove this contact?')) return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_press_contacts').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit press contact' : 'New press contact'}
      subtitle="Journalist or outlet representative on the comms team's contact list."
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Outlet">
            <input
              type="text"
              value={outlet}
              onChange={(e) => setOutlet(e.target.value)}
              className={inputClass}
              placeholder="Awoko / Politico / Reuters Africa / …"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Beat" hint="What they cover.">
            <input
              type="text"
              value={beat}
              onChange={(e) => setBeat(e.target.value)}
              className={inputClass}
              placeholder="Tech, telecoms, governance"
            />
          </Field>
          <Field label="Sentiment">
            <select
              value={sentiment}
              onChange={(e) => setSentiment(e.target.value as (typeof PRESS_SENTIMENTS)[number])}
              className={inputClass}
            >
              {PRESS_SENTIMENTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Email">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Phone">
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Last contacted">
            <input
              type="date"
              value={lastContactedAt}
              onChange={(e) => setLastContactedAt(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Next action">
            <input
              type="text"
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              className={inputClass}
              placeholder="e.g. Pitch op-ed on DPI"
            />
          </Field>
        </div>

        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="Style notes, off-the-record preferences, prior coverage."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Assets tab — library of decks / talking points / Q&As / press releases
// -----------------------------------------------------------------------------

function AssetsTab({ pillars }: { pillars: Pillar[] }) {
  const [rows, setRows] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ open: boolean; row?: Asset }>({ open: false });
  const [filterKind, setFilterKind] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('comms_assets')
      .select('*')
      .order('status')
      .order('kind')
      .order('title');
    setRows((data ?? []) as Asset[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    let out = rows;
    if (filterKind) out = out.filter((r) => r.kind === filterKind);
    if (filterStatus) out = out.filter((r) => r.status === filterStatus);
    return out;
  }, [rows, filterKind, filterStatus]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <p className="font-mono text-[11px] text-muted">{filtered.length} assets</p>
          <select
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-2"
          >
            <option value="">All kinds</option>
            {ASSET_KINDS.map((k) => (
              <option key={k} value={k}>
                {k.replace('_', ' ')}
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-2"
          >
            <option value="">All statuses</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <Button onClick={() => setModal({ open: true })}>+ New asset</Button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[2fr_140px_120px_100px_120px_70px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Title</div>
              <div>Kind</div>
              <div>Workstream</div>
              <div>Version</div>
              <div>Last reviewed</div>
              <div>Status</div>
            </div>
            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : filtered.length === 0 ? (
              <EmptyState label={rows.length === 0 ? 'No assets logged yet.' : 'No assets match your filter.'} />
            ) : (
              filtered.map((r) => {
                const pillar = pillars.find((p) => p.id === r.pillar_id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setModal({ open: true, row: r })}
                    className="grid w-full grid-cols-[2fr_140px_120px_100px_120px_70px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-bold text-text">{r.title}</p>
                      {r.drive_url && (
                        <p className="truncate font-mono text-[10.5px] text-accent">
                          {r.drive_url}
                        </p>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-text-2">{r.kind.replace('_', ' ')}</p>
                    <p className="font-mono text-[11px] text-text-2">{pillar?.num ?? '—'}</p>
                    <p className="font-mono text-[11px] text-text-2">{r.version ?? '—'}</p>
                    <p className="font-mono text-[10.5px] text-text-2">
                      {r.last_reviewed_at ? format(parseISO(r.last_reviewed_at), 'd MMM yyyy') : '—'}
                    </p>
                    <StatusBadge status={r.status} />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <AssetModal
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

function AssetModal({
  open,
  row,
  pillars,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Asset;
  pillars: Pillar[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<(typeof ASSET_KINDS)[number]>('factsheet');
  const [pillarId, setPillarId] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [version, setVersion] = useState('');
  const [status, setStatus] = useState<(typeof ASSET_STATUSES)[number]>('draft');
  const [lastReviewedAt, setLastReviewedAt] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setTitle(row.title);
      setKind(row.kind as (typeof ASSET_KINDS)[number]);
      setPillarId(row.pillar_id ?? '');
      setDriveUrl(row.drive_url ?? '');
      setVersion(row.version ?? '');
      setStatus(row.status as (typeof ASSET_STATUSES)[number]);
      setLastReviewedAt(row.last_reviewed_at ?? '');
      setNotes(row.notes ?? '');
    } else {
      setTitle('');
      setKind('factsheet');
      setPillarId('');
      setDriveUrl('');
      setVersion('');
      setStatus('draft');
      setLastReviewedAt('');
      setNotes('');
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
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const payload = {
      title: title.trim(),
      kind,
      pillar_id: pillarId || null,
      drive_url: driveUrl.trim() || null,
      version: version.trim() || null,
      status,
      last_reviewed_at: lastReviewedAt || null,
      notes: notes.trim() || null,
      owner_id: row?.owner_id ?? userResp.user?.id ?? null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_assets').update(payload).eq('id', row.id)
      : await supabase.from('comms_assets').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (!window.confirm('Delete this asset record? The Drive file itself is not affected.')) return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_assets').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit asset' : 'New asset'}
      subtitle="A reusable comms artefact: deck, talking points, factsheet, Q&A, press release, social tile."
    >
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className={inputClass}
            placeholder="e.g. Minister's keynote deck — ITU TDC 2026"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Kind">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as (typeof ASSET_KINDS)[number])}
              className={inputClass}
            >
              {ASSET_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k.replace('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Workstream">
            <select
              value={pillarId}
              onChange={(e) => setPillarId(e.target.value)}
              className={inputClass}
            >
              <option value="">—</option>
              {pillars.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.num} · {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Drive URL" hint="Link to the canonical file in Google Drive.">
          <input
            type="url"
            value={driveUrl}
            onChange={(e) => setDriveUrl(e.target.value)}
            className={inputClass}
            placeholder="https://drive.google.com/…"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Version" hint="e.g. v2, 2026-Q2.">
            <input
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Status">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as (typeof ASSET_STATUSES)[number])}
              className={inputClass}
            >
              {ASSET_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Last reviewed">
            <input
              type="date"
              value={lastReviewedAt}
              onChange={(e) => setLastReviewedAt(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="What it's for, audience, any caveats."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Audiences tab — audiences CRUD + audience × message matrix
// -----------------------------------------------------------------------------

function AudiencesTab() {
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [spokespersons, setSpokespersons] = useState<Spokesperson[]>([]);
  const [assignments, setAssignments] = useState<AudienceMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const [audienceModal, setAudienceModal] = useState<{ open: boolean; row?: Audience }>({
    open: false,
  });
  const [cellModal, setCellModal] = useState<{
    open: boolean;
    audience?: Audience;
    message?: Message;
    assignment?: AudienceMessage;
  }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const [audR, msgR, spkR, asgR] = await Promise.all([
      supabase.from('comms_audiences').select('*').order('sort_order').order('name'),
      supabase
        .from('comms_messages')
        .select('*')
        .eq('tier', 'key_message')
        .eq('status', 'approved')
        .order('title'),
      supabase.from('comms_spokespersons').select('*').order('name'),
      supabase.from('comms_audience_messages').select('*'),
    ]);
    setAudiences((audR.data ?? []) as Audience[]);
    setMessages((msgR.data ?? []) as Message[]);
    setSpokespersons((spkR.data ?? []) as Spokesperson[]);
    setAssignments((asgR.data ?? []) as AudienceMessage[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Build a lookup so each cell render is O(1).
  const cellMap = useMemo(() => {
    const m = new Map<string, AudienceMessage>();
    for (const a of assignments) {
      m.set(`${a.audience_id}::${a.message_id}`, a);
    }
    return m;
  }, [assignments]);

  return (
    <div className="space-y-6">
      {/* Audiences register */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-extrabold text-text">Audiences</h2>
            <p className="font-mono text-[11px] text-muted">
              Named stakeholder groups. Each gets its own framing of the key messages.
            </p>
          </div>
          <Button onClick={() => setAudienceModal({ open: true })}>+ New audience</Button>
        </div>
        {loading ? (
          <p className="font-mono text-[11px] text-muted">Loading…</p>
        ) : audiences.length === 0 ? (
          <EmptyState label="No audiences defined yet." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {audiences.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAudienceModal({ open: true, row: a })}
                className="rounded-md border border-border-soft bg-surface p-3 text-left transition-colors hover:border-border hover:bg-surface-2"
              >
                <p className="text-[13.5px] font-bold text-text">{a.name}</p>
                {a.description && (
                  <p className="mt-0.5 line-clamp-2 font-mono text-[10.5px] text-text-2">
                    {a.description}
                  </p>
                )}
                {a.goals && (
                  <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-text-2">
                    <span className="kicker mr-1 text-accent">Goal</span>
                    {a.goals}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Messaging matrix */}
      <section>
        <div className="mb-3">
          <h2 className="text-[18px] font-extrabold text-text">Messaging matrix</h2>
          <p className="font-mono text-[11px] text-muted">
            Rows × columns = audience-specific framing for each approved key message.
            Click any cell to set or unset framing and a primary spokesperson.
          </p>
        </div>

        {loading ? (
          <p className="font-mono text-[11px] text-muted">Loading…</p>
        ) : audiences.length === 0 ? (
          <EmptyState label="Add at least one audience above to populate the matrix." />
        ) : messages.length === 0 ? (
          <EmptyState label="No approved key messages yet. Approve key messages in the Messages tab to populate the matrix." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-10 min-w-[180px] border-b border-r border-border bg-surface-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.1em] text-text-2"
                  >
                    Audience ↓ / Message →
                  </th>
                  {messages.map((m) => (
                    <th
                      key={m.id}
                      scope="col"
                      className="min-w-[200px] border-b border-r border-border bg-surface-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.1em] text-text-2"
                    >
                      <p className="line-clamp-2 normal-case tracking-normal font-sans text-[11.5px] font-bold text-text">
                        {m.title}
                      </p>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {audiences.map((a) => (
                  <tr key={a.id} className="hover:bg-surface-2/50">
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-b border-r border-border-soft bg-surface px-3 py-2 text-left align-top font-bold text-[12.5px] text-text"
                    >
                      {a.name}
                    </th>
                    {messages.map((m) => {
                      const cell = cellMap.get(`${a.id}::${m.id}`);
                      const spk = cell?.primary_spokesperson_id
                        ? spokespersons.find((s) => s.id === cell.primary_spokesperson_id)
                        : null;
                      return (
                        <td
                          key={m.id}
                          className="border-b border-r border-border-soft p-1.5 align-top"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCellModal({
                                open: true,
                                audience: a,
                                message: m,
                                assignment: cell,
                              })
                            }
                            className={`block w-full rounded-md px-2 py-1.5 text-left transition-colors ${
                              cell
                                ? 'bg-surface-2 hover:bg-surface-2'
                                : 'bg-surface-2 hover:bg-surface-3'
                            }`}
                          >
                            {cell ? (
                              <>
                                <p className="line-clamp-3 text-[11.5px] leading-snug text-text">
                                  {cell.framing ?? <em className="text-muted">No framing yet</em>}
                                </p>
                                {spk && (
                                  <p className="mt-1 font-mono text-[10px] text-accent">
                                    ✱ {spk.name}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="font-mono text-[11px] text-muted">+ assign</p>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AudienceModal
        open={audienceModal.open}
        row={audienceModal.row}
        onClose={() => setAudienceModal({ open: false })}
        onSaved={() => {
          setAudienceModal({ open: false });
          load();
        }}
      />

      <MatrixCellModal
        open={cellModal.open}
        audience={cellModal.audience}
        message={cellModal.message}
        assignment={cellModal.assignment}
        spokespersons={spokespersons}
        onClose={() => setCellModal({ open: false })}
        onSaved={() => {
          setCellModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function AudienceModal({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: Audience;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [goals, setGoals] = useState('');
  const [sortOrder, setSortOrder] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setName(row.name);
      setDescription(row.description ?? '');
      setGoals(row.goals ?? '');
      setSortOrder(row.sort_order);
    } else {
      setName('');
      setDescription('');
      setGoals('');
      setSortOrder(50);
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      goals: goals.trim() || null,
      sort_order: Number.isFinite(sortOrder) ? sortOrder : 50,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_audiences').update(payload).eq('id', row.id)
      : await supabase.from('comms_audiences').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (
      !window.confirm(
        `Delete audience "${row.name}"? Any matrix entries for this audience will also be removed.`,
      )
    )
      return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_audiences').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit audience' : 'New audience'}
      subtitle="A stakeholder group with its own communication needs and framing."
    >
      <form onSubmit={save} className="space-y-4">
        <Field label="Name" required>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className={inputClass}
            placeholder="Donors / Parliament / Civil society / …"
          />
        </Field>

        <Field label="Description">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="Who exactly is in this audience."
          />
        </Field>

        <Field label="Goals" hint="What we want them to know, feel, or do.">
          <textarea
            value={goals}
            onChange={(e) => setGoals(e.target.value)}
            rows={3}
            className={textareaClass}
            placeholder="e.g. Build confidence in delivery capacity; surface co-investment opportunities."
          />
        </Field>

        <Field label="Sort order" hint="Lower numbers appear first in the matrix.">
          <input
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 0)}
            className={inputClass}
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function MatrixCellModal({
  open,
  audience,
  message,
  assignment,
  spokespersons,
  onClose,
  onSaved,
}: {
  open: boolean;
  audience?: Audience;
  message?: Message;
  assignment?: AudienceMessage;
  spokespersons: Spokesperson[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [framing, setFraming] = useState('');
  const [spokespersonId, setSpokespersonId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFraming(assignment?.framing ?? '');
    setSpokespersonId(assignment?.primary_spokesperson_id ?? '');
    setError(null);
    setBusy(false);
  }, [open, assignment]);

  if (!audience || !message) {
    return null;
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!audience || !message) return;
    setBusy(true);
    setError(null);
    const payload = {
      audience_id: audience.id,
      message_id: message.id,
      framing: framing.trim() || null,
      primary_spokesperson_id: spokespersonId || null,
    };
    const { error: dbErr } = assignment
      ? await supabase
          .from('comms_audience_messages')
          .update(payload)
          .eq('id', assignment.id)
      : await supabase.from('comms_audience_messages').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function unassign() {
    if (!assignment) return;
    if (!window.confirm('Remove this audience × message assignment?')) return;
    setBusy(true);
    const { error: dbErr } = await supabase
      .from('comms_audience_messages')
      .delete()
      .eq('id', assignment.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Framing cell"
      subtitle={`How "${message.title}" should be framed for ${audience.name}.`}
    >
      <form onSubmit={save} className="space-y-4">
        <div className="rounded-md border border-border-soft bg-surface-2 p-3">
          <p className="kicker text-text-2">Message body</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-text">{message.body ?? message.title}</p>
        </div>

        <Field
          label="Framing for this audience"
          hint="Tone, hook, language they respond to. Adapt — don't reinvent."
        >
          <textarea
            value={framing}
            onChange={(e) => setFraming(e.target.value)}
            rows={4}
            className={textareaClass}
            placeholder="e.g. Lead with delivery confidence and value-for-money — donors want evidence the investment will deliver outcomes."
          />
        </Field>

        <Field label="Primary spokesperson" hint="Who delivers this message to this audience.">
          <select
            value={spokespersonId}
            onChange={(e) => setSpokespersonId(e.target.value)}
            className={inputClass}
          >
            <option value="">— Unassigned</option>
            {spokespersons.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.title ? ` · ${s.title}` : ''}
              </option>
            ))}
          </select>
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {assignment && (
              <Button type="button" variant="danger" onClick={unassign} disabled={busy}>
                Unassign
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : assignment ? 'Save changes' : 'Assign'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// -----------------------------------------------------------------------------
// Monitoring tab — earned media log + quarterly reach KPIs
// -----------------------------------------------------------------------------

function MonitoringTab() {
  const [mentions, setMentions] = useState<MediaMention[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [kpis, setKpis] = useState<ReachKpi[]>([]);
  const [loading, setLoading] = useState(true);

  const [mentionModal, setMentionModal] = useState<{ open: boolean; row?: MediaMention }>({
    open: false,
  });
  const [kpiModal, setKpiModal] = useState<{ open: boolean; row?: ReachKpi }>({ open: false });

  const load = useCallback(async () => {
    setLoading(true);
    const [mR, msgR, kR] = await Promise.all([
      supabase
        .from('comms_media_mentions')
        .select('*')
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false }),
      supabase.from('comms_messages').select('*').order('title'),
      supabase
        .from('comms_reach_kpis')
        .select('*')
        .order('quarter', { ascending: false })
        .order('metric'),
    ]);
    setMentions((mR.data ?? []) as MediaMention[]);
    setMessages((msgR.data ?? []) as Message[]);
    setKpis((kR.data ?? []) as ReachKpi[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Group KPIs by quarter for stacked display.
  const kpisByQuarter = useMemo(() => {
    const map = new Map<string, ReachKpi[]>();
    for (const k of kpis) {
      if (!map.has(k.quarter)) map.set(k.quarter, []);
      map.get(k.quarter)!.push(k);
    }
    return map;
  }, [kpis]);

  // Sentiment summary for the mentions row.
  const sentimentTotals = useMemo(() => {
    const totals = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
    for (const m of mentions) {
      const key = m.sentiment as keyof typeof totals;
      if (key in totals) totals[key]++;
    }
    return totals;
  }, [mentions]);

  return (
    <div className="space-y-8">
      {/* Media mentions */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-extrabold text-text">Media mentions</h2>
            <p className="font-mono text-[11px] text-muted">
              Manual log of earned-media coverage. Link mentions to messages to see which
              narratives are landing.
            </p>
          </div>
          <Button onClick={() => setMentionModal({ open: true })}>+ Log mention</Button>
        </div>

        {loading ? null : mentions.length > 0 ? (
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <SentimentTotalChip label="Positive" value={sentimentTotals.positive} tone="text-status-on-track" />
            <SentimentTotalChip label="Neutral" value={sentimentTotals.neutral} tone="text-text-2" />
            <SentimentTotalChip label="Negative" value={sentimentTotals.negative} tone="text-status-blocked" />
            <SentimentTotalChip label="Mixed" value={sentimentTotals.mixed} tone="text-status-at-risk" />
          </div>
        ) : null}

        <div className="card overflow-hidden">
          {loading ? (
            <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
          ) : mentions.length === 0 ? (
            <EmptyState label="No mentions logged yet." />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[900px]">
                <div className="grid grid-cols-[140px_2fr_1fr_120px_100px_120px] gap-3 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                  <div>Published</div>
                  <div>Headline</div>
                  <div>Outlet</div>
                  <div>Sentiment</div>
                  <div>Reach</div>
                  <div>Message</div>
                </div>
                {mentions.map((m) => {
                  const msg = m.related_message_id
                    ? messages.find((x) => x.id === m.related_message_id)
                    : null;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMentionModal({ open: true, row: m })}
                      className="grid w-full grid-cols-[140px_2fr_1fr_120px_100px_120px] items-center gap-3 border-b border-border-soft px-5 py-3 text-left last:border-b-0 transition-colors hover:bg-surface-2"
                    >
                      <p className="font-mono text-[10.5px] text-text-2">
                        {m.published_at
                          ? format(parseISO(m.published_at), 'd MMM yyyy')
                          : '—'}
                      </p>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-text">{m.headline}</p>
                        {m.url && (
                          <p className="truncate font-mono text-[10.5px] text-accent">{m.url}</p>
                        )}
                      </div>
                      <p className="truncate font-mono text-[11.5px] text-text-2">{m.outlet}</p>
                      <SentimentBadge sentiment={m.sentiment} kind="media" />
                      <p className="font-mono text-[10.5px] tabular-nums text-text-2">
                        {m.reach_estimate != null
                          ? new Intl.NumberFormat('en-US').format(m.reach_estimate)
                          : '—'}
                      </p>
                      <p className="truncate font-mono text-[10.5px] text-text-2">
                        {msg?.title ?? '—'}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Reach KPIs */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-extrabold text-text">Reach KPIs</h2>
            <p className="font-mono text-[11px] text-muted">
              Quarterly snapshots. Pick the metrics that matter — mentions, op-eds,
              social impressions, earned-media value — and set targets.
            </p>
          </div>
          <Button onClick={() => setKpiModal({ open: true })}>+ Log KPI</Button>
        </div>

        {loading ? (
          <p className="font-mono text-[11px] text-muted">Loading…</p>
        ) : kpis.length === 0 ? (
          <EmptyState label="No KPIs logged yet." />
        ) : (
          <div className="space-y-4">
            {Array.from(kpisByQuarter.entries()).map(([quarter, list]) => (
              <div key={quarter} className="card overflow-hidden">
                <div className="border-b border-border-soft bg-surface-2 px-5 py-2">
                  <p className="kicker text-accent">{quarter}</p>
                </div>
                <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((k) => {
                    const pct =
                      k.target != null && k.target > 0
                        ? Math.min(1, Number(k.value) / Number(k.target))
                        : null;
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => setKpiModal({ open: true, row: k })}
                        className="rounded-md border border-border-soft bg-surface-2 p-3 text-left transition-colors hover:border-border hover:bg-surface"
                      >
                        <p className="text-[13px] font-bold text-text">{k.metric}</p>
                        <p className="mt-1 flex items-baseline gap-2">
                          <span className="text-[20px] font-extrabold tabular-nums text-text">
                            {new Intl.NumberFormat('en-US').format(Number(k.value))}
                          </span>
                          {k.unit && (
                            <span className="font-mono text-[11px] text-text-2">{k.unit}</span>
                          )}
                        </p>
                        {k.target != null && (
                          <>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border-soft">
                              <div
                                className="h-full rounded-full bg-accent"
                                style={{ width: `${(pct ?? 0) * 100}%` }}
                              />
                            </div>
                            <p className="mt-1 font-mono text-[10.5px] text-text-2">
                              target {new Intl.NumberFormat('en-US').format(Number(k.target))}
                              {k.unit ? ` ${k.unit}` : ''}
                              {' · '}
                              {Math.round((pct ?? 0) * 100)}%
                            </p>
                          </>
                        )}
                        {k.notes && (
                          <p className="mt-1 line-clamp-2 font-mono text-[10.5px] text-muted">
                            {k.notes}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <MediaMentionModal
        open={mentionModal.open}
        row={mentionModal.row}
        messages={messages}
        onClose={() => setMentionModal({ open: false })}
        onSaved={() => {
          setMentionModal({ open: false });
          load();
        }}
      />

      <ReachKpiModal
        open={kpiModal.open}
        row={kpiModal.row}
        onClose={() => setKpiModal({ open: false })}
        onSaved={() => {
          setKpiModal({ open: false });
          load();
        }}
      />
    </div>
  );
}

function SentimentTotalChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="rounded-md border border-border-soft bg-surface-2 px-3 py-2">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">{label}</p>
      <p className={`text-[18px] font-extrabold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function MediaMentionModal({
  open,
  row,
  messages,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: MediaMention;
  messages: Message[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [outlet, setOutlet] = useState('');
  const [headline, setHeadline] = useState('');
  const [url, setUrl] = useState('');
  const [publishedAt, setPublishedAt] = useState('');
  const [sentiment, setSentiment] = useState<(typeof MEDIA_SENTIMENTS)[number]>('neutral');
  const [reach, setReach] = useState('');
  const [relatedMessageId, setRelatedMessageId] = useState('');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setOutlet(row.outlet);
      setHeadline(row.headline);
      setUrl(row.url ?? '');
      setPublishedAt(row.published_at ?? '');
      setSentiment(row.sentiment as (typeof MEDIA_SENTIMENTS)[number]);
      setReach(row.reach_estimate != null ? String(row.reach_estimate) : '');
      setRelatedMessageId(row.related_message_id ?? '');
      setSummary(row.summary ?? '');
    } else {
      setOutlet('');
      setHeadline('');
      setUrl('');
      setPublishedAt(format(new Date(), 'yyyy-MM-dd'));
      setSentiment('neutral');
      setReach('');
      setRelatedMessageId('');
      setSummary('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!outlet.trim() || !headline.trim()) {
      setError('Outlet and headline are required.');
      return;
    }
    const reachNum = reach.trim() ? Number(reach) : null;
    if (reach.trim() && (reachNum === null || !Number.isFinite(reachNum))) {
      setError('Reach estimate must be a number.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data: userResp } = await supabase.auth.getUser();
    const payload = {
      outlet: outlet.trim(),
      headline: headline.trim(),
      url: url.trim() || null,
      published_at: publishedAt || null,
      sentiment,
      reach_estimate: reachNum,
      related_message_id: relatedMessageId || null,
      summary: summary.trim() || null,
      logged_by: row?.logged_by ?? userResp.user?.id ?? null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_media_mentions').update(payload).eq('id', row.id)
      : await supabase.from('comms_media_mentions').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (!window.confirm('Delete this mention?')) return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_media_mentions').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit mention' : 'Log media mention'}
      subtitle="Coverage that mentions the ministry, a programme, or a key message."
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_140px]">
          <Field label="Outlet" required>
            <input
              type="text"
              value={outlet}
              onChange={(e) => setOutlet(e.target.value)}
              required
              className={inputClass}
              placeholder="e.g. Reuters Africa, BBC Africa, Awoko"
            />
          </Field>
          <Field label="Published">
            <input
              type="date"
              value={publishedAt}
              onChange={(e) => setPublishedAt(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Headline" required>
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            required
            className={inputClass}
            placeholder="Verbatim headline."
          />
        </Field>

        <Field label="URL">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className={inputClass}
            placeholder="https://…"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_180px]">
          <Field label="Related message" hint="Which key message did this land on?">
            <select
              value={relatedMessageId}
              onChange={(e) => setRelatedMessageId(e.target.value)}
              className={inputClass}
            >
              <option value="">— None</option>
              {messages.map((m) => (
                <option key={m.id} value={m.id}>
                  [{MESSAGE_TIER_LABELS[m.tier as (typeof MESSAGE_TIERS)[number]] ?? m.tier}] {m.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sentiment">
            <select
              value={sentiment}
              onChange={(e) => setSentiment(e.target.value as (typeof MEDIA_SENTIMENTS)[number])}
              className={inputClass}
            >
              {MEDIA_SENTIMENTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Reach estimate" hint="Rough audience size. Optional.">
          <input
            type="number"
            min="0"
            value={reach}
            onChange={(e) => setReach(e.target.value)}
            className={inputClass}
            placeholder="50000"
          />
        </Field>

        <Field label="Summary">
          <textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="What angle the piece took; what to do about it."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Log'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function ReachKpiModal({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row?: ReachKpi;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [quarter, setQuarter] = useState('');
  const [metric, setMetric] = useState('');
  const [value, setValue] = useState('');
  const [target, setTarget] = useState('');
  const [unit, setUnit] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (row) {
      setQuarter(row.quarter);
      setMetric(row.metric);
      setValue(String(row.value));
      setTarget(row.target != null ? String(row.target) : '');
      setUnit(row.unit ?? '');
      setNotes(row.notes ?? '');
    } else {
      setQuarter(currentQuarterLabel());
      setMetric('');
      setValue('');
      setTarget('');
      setUnit('');
      setNotes('');
    }
    setError(null);
    setBusy(false);
  }, [open, row]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!quarter.trim() || !metric.trim() || !value.trim()) {
      setError('Quarter, metric, and value are all required.');
      return;
    }
    const valueNum = Number(value);
    if (!Number.isFinite(valueNum)) {
      setError('Value must be a number.');
      return;
    }
    const targetNum = target.trim() ? Number(target) : null;
    if (target.trim() && (targetNum === null || !Number.isFinite(targetNum))) {
      setError('Target must be a number.');
      return;
    }
    setBusy(true);
    setError(null);
    const payload = {
      quarter: quarter.trim(),
      metric: metric.trim(),
      value: valueNum,
      target: targetNum,
      unit: unit.trim() || null,
      notes: notes.trim() || null,
    };
    const { error: dbErr } = row
      ? await supabase.from('comms_reach_kpis').update(payload).eq('id', row.id)
      : await supabase.from('comms_reach_kpis').insert(payload);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  async function del() {
    if (!row) return;
    if (!window.confirm('Delete this KPI snapshot?')) return;
    setBusy(true);
    const { error: dbErr } = await supabase.from('comms_reach_kpis').delete().eq('id', row.id);
    setBusy(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={row ? 'Edit KPI' : 'Log KPI'}
      subtitle="Quarterly snapshot of a comms reach metric."
    >
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Quarter" required hint="e.g. 2026 Q2.">
            <input
              type="text"
              value={quarter}
              onChange={(e) => setQuarter(e.target.value)}
              required
              className={inputClass}
              placeholder="2026 Q2"
            />
          </Field>
          <Field label="Unit" hint="e.g. mentions, USD, impressions.">
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Metric" required>
          <input
            type="text"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
            required
            className={inputClass}
            placeholder="e.g. Earned media mentions / Op-eds placed / Social impressions"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Value" required>
            <input
              type="number"
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
              className={inputClass}
            />
          </Field>
          <Field label="Target" hint="Optional. Drives the progress bar.">
            <input
              type="number"
              step="any"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className={textareaClass}
            placeholder="Method, source, caveats."
          />
        </Field>

        {error && (
          <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12.5px] text-status-blocked">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            {row && (
              <Button type="button" variant="danger" onClick={del} disabled={busy}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving' : row ? 'Save changes' : 'Log'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function currentQuarterLabel(): string {
  const d = new Date();
  const q = Math.floor(d.getMonth() / 3) + 1;
  return `${d.getFullYear()} Q${q}`;
}

// -----------------------------------------------------------------------------
// Shared helpers
// -----------------------------------------------------------------------------

function EmptyState({ label }: { label?: string }) {
  return (
    <div className="px-5 py-10 text-center text-[13px] text-muted">
      {label ?? 'Nothing here yet. Click the button above to add the first entry.'}
    </div>
  );
}

function ComingSoon({ label }: { label: string }) {
  return (
    <div className="card flex flex-col items-center justify-center gap-2 px-5 py-12 text-center">
      <p className="text-[14px] font-extrabold text-text">{label}</p>
      <p className="max-w-md text-[12.5px] leading-relaxed text-text-2">
        Schema is in place — the editor lands in the next chunk. The data is
        already queryable via Supabase, so backfill via SQL works in the
        meantime.
      </p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    draft: { label: 'draft', cls: 'bg-surface-3 text-text-2' },
    review: { label: 'review', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    approved: { label: 'approved', cls: 'bg-status-on-track/15 text-status-on-track' },
    retired: { label: 'retired', cls: 'bg-surface-3 text-text-2 opacity-70' },
  };
  const m = map[status] ?? { label: status, cls: 'bg-surface-3 text-text-2' };
  return (
    <span
      className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

function SentimentBadge({ sentiment, kind }: { sentiment: string; kind: 'press' | 'media' }) {
  const press: Record<string, { label: string; cls: string }> = {
    friendly: { label: 'friendly', cls: 'bg-status-on-track/15 text-status-on-track' },
    neutral: { label: 'neutral', cls: 'bg-surface-3 text-text-2' },
    critical: { label: 'critical', cls: 'bg-status-blocked/15 text-status-blocked' },
    unknown: { label: 'unknown', cls: 'bg-surface-3 text-muted' },
  };
  const media: Record<string, { label: string; cls: string }> = {
    positive: { label: 'positive', cls: 'bg-status-on-track/15 text-status-on-track' },
    neutral: { label: 'neutral', cls: 'bg-surface-3 text-text-2' },
    negative: { label: 'negative', cls: 'bg-status-blocked/15 text-status-blocked' },
    mixed: { label: 'mixed', cls: 'bg-status-at-risk/15 text-status-at-risk' },
  };
  const map = kind === 'press' ? press : media;
  const m = map[sentiment] ?? { label: sentiment, cls: 'bg-surface-3 text-text-2' };
  return (
    <span
      className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

function BriefingBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    briefed: { label: 'briefed', cls: 'bg-status-on-track/15 text-status-on-track' },
    not_briefed: { label: 'not briefed', cls: 'bg-status-at-risk/15 text-status-at-risk' },
    needs_refresh: { label: 'needs refresh', cls: 'bg-status-blocked/15 text-status-blocked' },
  };
  const m = map[status] ?? { label: status, cls: 'bg-surface-3 text-text-2' };
  return (
    <span
      className={`inline-flex w-fit shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}

