import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { Button, Field, inputClass } from './Modal';
import { PartnerEditModal } from './PartnerEditModal';
import { SectionHead } from '../tracker/StatusPill';

type Partner = Tables<'partners'>;
type Theme = Tables<'themes'>;
type Track = Tables<'tracks'>;
type Pillar = Tables<'pillars'>;
type NetworkLink = Tables<'network_links'>;

type NodeType = 'partner' | 'pillar' | 'track' | 'theme';

interface NodeOption {
  type: NodeType;
  id: string;
  name: string;
}

export function NetworkEditorPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <NetworkEditor />
    </PageShell>
  );
}

function NetworkEditor() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [links, setLinks] = useState<NetworkLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [partnerModal, setPartnerModal] = useState<
    | { open: false }
    | { open: true; mode: 'create' }
    | { open: true; mode: 'edit'; partner: Partner }
  >({ open: false });

  const load = useCallback(async () => {
    const [partnersR, themesR, tracksR, pillarsR, linksR] = await Promise.all([
      supabase.from('partners').select('*').order('id'),
      supabase.from('themes').select('*').order('id'),
      supabase.from('tracks').select('*').order('id'),
      supabase.from('pillars').select('*').order('id'),
      supabase.from('network_links').select('*').order('source_type'),
    ]);
    const err =
      partnersR.error ?? themesR.error ?? tracksR.error ?? pillarsR.error ?? linksR.error;
    if (err) {
      setError(err.message);
      return;
    }
    setPartners(partnersR.data ?? []);
    setThemes(themesR.data ?? []);
    setTracks(tracksR.data ?? []);
    setPillars(pillarsR.data ?? []);
    setLinks(linksR.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Lookup map from "type:id" to display name, for link rendering.
  const nodeLabels = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of partners) m.set(`partner:${p.id}`, p.name);
    for (const t of themes) m.set(`theme:${t.id}`, t.name);
    for (const t of tracks) m.set(`track:${t.id}`, t.name);
    for (const p of pillars) m.set(`pillar:${p.id}`, p.name);
    return m;
  }, [partners, themes, tracks, pillars]);

  const nodeOptions = useMemo<NodeOption[]>(() => {
    return [
      ...partners.map<NodeOption>((p) => ({ type: 'partner', id: p.id, name: p.name })),
      ...pillars.map<NodeOption>((p) => ({ type: 'pillar', id: p.id, name: p.name })),
      ...tracks.map<NodeOption>((t) => ({ type: 'track', id: t.id, name: t.name })),
      ...themes.map<NodeOption>((t) => ({ type: 'theme', id: t.id, name: t.name })),
    ];
  }, [partners, pillars, tracks, themes]);

  return (
    <div className="px-8 py-8">
      <p className="text-[14px] text-text-2">Admin · Network editor</p>
      <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
        Manage the partner network
      </h1>
      <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
        Add and remove partners, themes, and the links between any nodes. Changes here
        flow into the live network graph on the tracker. Workstreams and sub-tracks are
        fixed (4 and 3 respectively) and are read-only.
      </p>

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <section className="mt-10">
        <SectionHead
          kicker="01 · Partners"
          title="Partners on the map"
          meta={`${partners.length} on the books`}
        />
        <div className="mb-3 flex items-center justify-end">
          <Button onClick={() => setPartnerModal({ open: true, mode: 'create' })}>
            Add partner
          </Button>
        </div>
        <div className="card overflow-hidden">
          <div className="grid grid-cols-[100px_1.4fr_0.7fr_0.8fr_0.7fr_60px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
            <div>ID</div>
            <div>Name</div>
            <div>Status</div>
            <div>Stage</div>
            <div>Lead</div>
            <div></div>
          </div>
          {partners.map((p) => (
            <div
              key={p.id}
              className="grid grid-cols-[100px_1.4fr_0.7fr_0.8fr_0.7fr_60px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
            >
              <div className="font-mono text-[11px] text-muted">{p.id}</div>
              <div className="font-bold text-text">
                {p.name}
                {p.is_ta && (
                  <span className="ml-1.5 inline-block rounded-sm bg-status-done/10 px-1 py-px align-middle font-mono text-[9.5px] tracking-[0.05em] text-status-done">
                    TA
                  </span>
                )}
              </div>
              <div className="font-mono text-[11.5px] text-text-2">{p.status}</div>
              <div className="font-mono text-[11.5px] text-text-2">{p.stage ?? '—'}</div>
              <div className="font-mono text-[11.5px] text-text-2">{p.lead ?? '—'}</div>
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => setPartnerModal({ open: true, mode: 'edit', partner: p })}
                  className="kicker text-accent transition-opacity hover:opacity-80"
                >
                  Edit
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <SectionHead
          kicker="02 · Themes"
          title="Focus area themes"
          meta={`${themes.length} themes`}
        />
        <ThemesEditor themes={themes} onChanged={load} setError={setError} />
      </section>

      <section className="mt-12">
        <SectionHead
          kicker="03 · Network links"
          title="Edges between nodes"
          meta={`${links.length} links`}
        />
        <LinksEditor
          links={links}
          nodeOptions={nodeOptions}
          nodeLabels={nodeLabels}
          onChanged={load}
          setError={setError}
        />
      </section>

      <PartnerEditModal
        open={partnerModal.open}
        onClose={() => setPartnerModal({ open: false })}
        mode={partnerModal.open ? partnerModal.mode : 'create'}
        partner={partnerModal.open && partnerModal.mode === 'edit' ? partnerModal.partner : undefined}
        onSaved={load}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Themes (id + name; lightweight inline add/remove)
// -----------------------------------------------------------------------------

function ThemesEditor({
  themes,
  onChanged,
  setError,
}: {
  themes: Theme[];
  onChanged: () => void;
  setError: (s: string | null) => void;
}) {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!id.trim() || !name.trim()) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase
      .from('themes')
      .insert({ id: id.trim(), name: name.trim() });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setId('');
    setName('');
    onChanged();
  }

  async function handleDelete(theme: Theme) {
    if (!window.confirm(`Delete theme "${theme.name}"? Any links referencing it will be orphaned.`))
      return;
    const { error } = await supabase.from('themes').delete().eq('id', theme.id);
    if (error) {
      setError(error.message);
      return;
    }
    onChanged();
  }

  return (
    <>
      <form onSubmit={handleAdd} className="card mb-3 flex flex-wrap items-end gap-3 p-4">
        <div className="w-32">
          <Field label="ID" required>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              required
              placeholder="th10"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="min-w-[200px] flex-1">
          <Field label="Name" required>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="New theme name"
              className={inputClass}
            />
          </Field>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? 'Adding' : 'Add theme'}
        </Button>
      </form>

      <div className="card overflow-hidden">
        <div className="grid grid-cols-[100px_1fr_80px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
          <div>ID</div>
          <div>Name</div>
          <div></div>
        </div>
        {themes.map((t) => (
          <div
            key={t.id}
            className="grid grid-cols-[100px_1fr_80px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
          >
            <div className="font-mono text-[11px] text-muted">{t.id}</div>
            <div className="text-text">{t.name}</div>
            <div className="text-right">
              <button
                type="button"
                onClick={() => handleDelete(t)}
                className="kicker text-status-blocked transition-opacity hover:opacity-80"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
// Network links (source type+id -> target type+id, with delete)
// -----------------------------------------------------------------------------

function LinksEditor({
  links,
  nodeOptions,
  nodeLabels,
  onChanged,
  setError,
}: {
  links: NetworkLink[];
  nodeOptions: NodeOption[];
  nodeLabels: Map<string, string>;
  onChanged: () => void;
  setError: (s: string | null) => void;
}) {
  const [sourceKey, setSourceKey] = useState('');
  const [targetKey, setTargetKey] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!sourceKey || !targetKey || sourceKey === targetKey) {
      setError('Source and target must be different nodes.');
      return;
    }
    const [sType, sId] = sourceKey.split(':');
    const [tType, tId] = targetKey.split(':');
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('network_links').insert({
      source_id: sId,
      source_type: sType,
      target_id: tId,
      target_type: tType,
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setSourceKey('');
    setTargetKey('');
    onChanged();
  }

  async function handleDelete(link: NetworkLink) {
    const { error } = await supabase.from('network_links').delete().eq('id', link.id);
    if (error) {
      setError(error.message);
      return;
    }
    onChanged();
  }

  return (
    <>
      <form onSubmit={handleAdd} className="card mb-3 grid grid-cols-1 items-end gap-3 p-4 md:grid-cols-[1fr_1fr_auto]">
        <Field label="From" required>
          <select
            value={sourceKey}
            onChange={(e) => setSourceKey(e.target.value)}
            required
            className={inputClass}
          >
            <option value="">Select a source node</option>
            <NodeOptionGroup options={nodeOptions} />
          </select>
        </Field>
        <Field label="To" required>
          <select
            value={targetKey}
            onChange={(e) => setTargetKey(e.target.value)}
            required
            className={inputClass}
          >
            <option value="">Select a target node</option>
            <NodeOptionGroup options={nodeOptions} />
          </select>
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Adding' : 'Add link'}
        </Button>
      </form>

      <div className="card overflow-hidden">
        <div className="grid grid-cols-[1fr_1fr_80px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
          <div>From</div>
          <div>To</div>
          <div></div>
        </div>
        {links.map((l) => (
          <div
            key={l.id}
            className="grid grid-cols-[1fr_1fr_80px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
          >
            <NodeLabel type={l.source_type} id={l.source_id} labels={nodeLabels} />
            <NodeLabel type={l.target_type} id={l.target_id} labels={nodeLabels} />
            <div className="text-right">
              <button
                type="button"
                onClick={() => handleDelete(l)}
                className="kicker text-status-blocked transition-opacity hover:opacity-80"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function NodeOptionGroup({ options }: { options: NodeOption[] }) {
  const groups: NodeType[] = ['partner', 'pillar', 'track', 'theme'];
  const groupLabel: Record<NodeType, string> = {
    partner: 'Partners',
    pillar: 'Workstreams',
    track: 'Tracks',
    theme: 'Themes',
  };
  return (
    <>
      {groups.map((type) => {
        const items = options.filter((o) => o.type === type);
        if (items.length === 0) return null;
        return (
          <optgroup key={type} label={groupLabel[type]}>
            {items.map((o) => (
              <option key={`${type}:${o.id}`} value={`${type}:${o.id}`}>
                {o.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

function NodeLabel({
  type,
  id,
  labels,
}: {
  type: string;
  id: string;
  labels: Map<string, string>;
}) {
  const name = labels.get(`${type}:${id}`) ?? id;
  const typeColors: Record<string, string> = {
    partner: 'bg-accent/10 text-accent',
    pillar: 'bg-sidebar/10 text-sidebar',
    track: 'bg-status-done/10 text-status-done',
    theme: 'bg-surface-2 text-text-2',
  };
  const typeLabel: Record<string, string> = {
    partner: 'partner',
    pillar: 'workstream',
    track: 'track',
    theme: 'theme',
  };
  return (
    <div className="flex items-center gap-2">
      <span
        className={`inline-block rounded-sm px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] ${
          typeColors[type] ?? ''
        }`}
      >
        {typeLabel[type] ?? type}
      </span>
      <span className="text-[13px] text-text">{name}</span>
    </div>
  );
}
