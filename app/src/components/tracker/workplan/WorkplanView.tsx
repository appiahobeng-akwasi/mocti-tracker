import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { Tables } from '../../../lib/database.types';
import { useAuth } from '../../AuthGate';
import { WorkstreamEditModal } from '../../admin/WorkstreamEditModal';
import { PillarBoard } from './PillarBoard';
import { StatusBoard } from './StatusBoard';
import { ListView } from './ListView';
import { TimelineView } from './TimelineView';
import { OwnerView } from './OwnerView';

type Workstream = Tables<'workstreams'>;
type Pillar = Tables<'pillars'>;

export type ViewKey = 'pillar' | 'status' | 'list' | 'timeline' | 'owner';

const VIEWS: Array<{ key: ViewKey; label: string }> = [
  { key: 'pillar', label: 'Workstream' },
  { key: 'status', label: 'Status' },
  { key: 'list', label: 'List' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'owner', label: 'Owner' },
];

/*
  Workplan wrapper. Owns the data fetch, the view toggle, and the edit
  modal. Each view receives the same data + shared callbacks; they
  differ in how they group and render workstreams.
*/
export function WorkplanView() {
  const { session, can } = useAuth();
  // For the per-row pencil + drag handles each child view still asks "can this
  // user edit?" — but with the 4-role model the right answer depends on the
  // workstream's pillar. We keep a coarse isAdmin for cross-pillar surfaces
  // (List, Timeline, Owner — which don't carry pillar context per row) and let
  // PillarBoard/StatusBoard tighten the check per row.
  const isAdmin = can.isAdmin;

  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewKey>('pillar');
  const [modal, setModal] = useState<
    | { open: false }
    | { open: true; mode: 'create'; defaultPillarId?: string }
    | { open: true; mode: 'edit'; workstream: Workstream }
  >({ open: false });

  const load = useCallback(async () => {
    const [pillarsR, workstreamsR] = await Promise.all([
      supabase.from('pillars').select('*').order('id'),
      supabase.from('workstreams').select('*').order('pillar_id').order('sort_order'),
    ]);
    if (pillarsR.error || workstreamsR.error) {
      setError(pillarsR.error?.message ?? workstreamsR.error?.message ?? 'Unknown error');
      return;
    }
    setPillars(pillarsR.data ?? []);
    setWorkstreams(workstreamsR.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // If the URL hash points at a specific pillar (the sidebar's per-pillar
  // links use #pillar-{id}), make sure we're on the Pillar view so the
  // PillarBoard's focused-column behaviour can take over.
  useEffect(() => {
    function snapToPillarView() {
      if (typeof window === 'undefined') return;
      if (/^#pillar-([\w-]+)$/.test(window.location.hash)) {
        setView('pillar');
      }
    }
    snapToPillarView();
    window.addEventListener('hashchange', snapToPillarView);
    return () => window.removeEventListener('hashchange', snapToPillarView);
  }, []);

  if (error) {
    return (
      <p className="rounded border border-status-blocked/30 bg-status-blocked/5 p-4 text-sm text-status-blocked">
        Could not load activities: {error}
      </p>
    );
  }

  const handleEdit = (w: Workstream) =>
    setModal({ open: true, mode: 'edit', workstream: w });
  const handleAdd = (pillarId?: string) =>
    setModal({ open: true, mode: 'create', defaultPillarId: pillarId });

  // Loading skeleton: just hide details until the first load completes.
  const loaded = pillars.length > 0 || workstreams.length > 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              onClick={() => setView(v.key)}
              className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
                view === v.key
                  ? 'bg-text text-surface'
                  : 'text-text-2 hover:bg-surface-2 hover:text-text'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {!loaded ? (
        <div className="h-[320px] animate-pulse rounded-lg border border-border bg-surface" />
      ) : (
        <>
          {view === 'pillar' && (
            <PillarBoard
              pillars={pillars}
              workstreams={workstreams}
              isAdmin={isAdmin}
              onEdit={handleEdit}
              onAdd={handleAdd}
              onReload={load}
              setError={setError}
            />
          )}
          {view === 'status' && (
            <StatusBoard
              pillars={pillars}
              workstreams={workstreams}
              isAdmin={isAdmin}
              onEdit={handleEdit}
              onReload={load}
              setError={setError}
            />
          )}
          {view === 'list' && (
            <ListView
              pillars={pillars}
              workstreams={workstreams}
              isAdmin={isAdmin}
              onEdit={handleEdit}
            />
          )}
          {view === 'timeline' && (
            <TimelineView
              pillars={pillars}
              workstreams={workstreams}
              isAdmin={isAdmin}
              onEdit={handleEdit}
            />
          )}
          {view === 'owner' && (
            <OwnerView
              pillars={pillars}
              workstreams={workstreams}
              isAdmin={isAdmin}
              onEdit={handleEdit}
            />
          )}
        </>
      )}

      <WorkstreamEditModal
        open={modal.open}
        onClose={() => setModal({ open: false })}
        mode={modal.open ? modal.mode : 'create'}
        workstream={
          modal.open && modal.mode === 'edit' ? modal.workstream : undefined
        }
        defaultPillarId={
          modal.open && modal.mode === 'create' ? modal.defaultPillarId : undefined
        }
        pillars={pillars}
        proposalMode={(() => {
          const pid =
            modal.open && modal.mode === 'create'
              ? modal.defaultPillarId
              : modal.open && modal.mode === 'edit'
              ? modal.workstream.pillar_id
              : null;
          return pid
            ? !can.editWorkstream(pid) && can.proposeInWorkstream(pid)
            : false;
        })()}
        currentUserId={session.user.id}
        onSaved={load}
      />
    </div>
  );
}
