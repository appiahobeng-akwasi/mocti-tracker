import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import { supabase } from '../../lib/supabase';
import { AiDraftButton, AiDraftNotice } from '../ui/AiDraftButton';
import type { ReviewDraft } from '../../lib/drafters/proposals-review';

/*
  Admin · proposals review queue.

  Lists every record across the proposable tables that's sitting at
  publish_status='draft', with Approve / Reject actions. RLS already
  filters drafts down to: rows the reviewer can publish (admins see all,
  sub-admins only those in their assigned pillar). The page just unions
  those reads into one queue.

  V1 covers the high-traffic surfaces (workstreams, pipeline, partners,
  recognised days, principal moments, comms messages, outcomes/risks/
  decisions/highlights). Coverage will widen as more CRUD surfaces wire
  in proposal mode.
*/
export function ProposalsPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <Proposals />
      </div>
    </PageShell>
  );
}

type ProposableTable =
  | 'workstreams'
  | 'pipeline_engagements'
  | 'partners'
  | 'recognised_days'
  | 'principal_moments'
  | 'comms_messages'
  | 'outcomes'
  | 'risks'
  | 'decisions'
  | 'weekly_highlights';

const TABLE_LABELS: Record<ProposableTable, string> = {
  workstreams: 'Activity',
  pipeline_engagements: 'Pipeline engagement',
  partners: 'Partner',
  recognised_days: 'Recognised day',
  principal_moments: 'Principal moment',
  comms_messages: 'Comms message',
  outcomes: 'Outcome',
  risks: 'Risk',
  decisions: 'Decision',
  weekly_highlights: 'Weekly highlight',
};

interface Proposal {
  table: ProposableTable;
  id: string;
  title: string;
  pillarId: string | null;
  proposedBy: string | null;
  proposedAt: string | null;
}

interface ProfileLite {
  id: string;
  email: string;
  full_name: string | null;
}

function Proposals() {
  const { can } = useAuth();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [profilesById, setProfilesById] = useState<Map<string, ProfileLite>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<ProposableTable | ''>('');
  const [aiRecordIds, setAiRecordIds] = useState<Set<string>>(new Set());
  const [brief, setBrief] = useState<{ id: string; data: ReviewDraft; source: 'gemini' | 'fallback' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        wsR,
        peR,
        prR,
        rdR,
        pmR,
        cmR,
        ocR,
        rkR,
        dcR,
        whR,
        profR,
      ] = await Promise.all([
        supabase.from('workstreams').select('id, title, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('pipeline_engagements').select('id, track_or_theme, partner_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('partners').select('id, name, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('recognised_days').select('id, name, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('principal_moments').select('id, event_name, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('comms_messages').select('id, title, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('outcomes').select('id, title, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('risks').select('id, title, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('decisions').select('id, title, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('weekly_highlights').select('id, body, pillar_id, proposed_by, created_at').eq('publish_status', 'draft'),
        supabase.from('profiles').select('id, email, full_name'),
      ]);

      const firstErr =
        wsR.error || peR.error || prR.error || rdR.error || pmR.error || cmR.error ||
        ocR.error || rkR.error || dcR.error || whR.error || profR.error;
      if (firstErr) {
        setError(firstErr.message);
        setLoading(false);
        return;
      }

      const merged: Proposal[] = [
        ...(wsR.data ?? []).map((r): Proposal => ({
          table: 'workstreams', id: r.id, title: r.title,
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(peR.data ?? []).map((r): Proposal => ({
          table: 'pipeline_engagements', id: r.id, title: `${r.track_or_theme} (engagement)`,
          pillarId: 'p1', proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(prR.data ?? []).map((r): Proposal => ({
          table: 'partners', id: r.id, title: r.name,
          pillarId: 'p2', proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(rdR.data ?? []).map((r): Proposal => ({
          table: 'recognised_days', id: r.id, title: r.name,
          pillarId: 'p4', proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(pmR.data ?? []).map((r): Proposal => ({
          table: 'principal_moments', id: r.id, title: r.event_name,
          pillarId: 'p4', proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(cmR.data ?? []).map((r): Proposal => ({
          table: 'comms_messages', id: r.id, title: r.title.slice(0, 80),
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(ocR.data ?? []).map((r): Proposal => ({
          table: 'outcomes', id: r.id, title: r.title,
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(rkR.data ?? []).map((r): Proposal => ({
          table: 'risks', id: r.id, title: r.title,
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(dcR.data ?? []).map((r): Proposal => ({
          table: 'decisions', id: r.id, title: r.title,
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
        ...(whR.data ?? []).map((r): Proposal => ({
          table: 'weekly_highlights', id: r.id, title: (r.body ?? '').slice(0, 80),
          pillarId: r.pillar_id, proposedBy: r.proposed_by, proposedAt: r.created_at,
        })),
      ];

      // Newest proposals first.
      merged.sort((a, b) => (b.proposedAt ?? '').localeCompare(a.proposedAt ?? ''));
      setProposals(merged);
      setProfilesById(new Map((profR.data ?? []).map((p) => [p.id, p])));

      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const { data: runs } = await supabase
        .from('agent_runs')
        .select('record_id')
        .not('record_id', 'is', null)
        .gte('created_at', since);
      setAiRecordIds(new Set((runs ?? []).map((r) => r.record_id as string)));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load proposals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function approve(p: Proposal) {
    if (busyId) return;
    setBusyId(p.id);
    setError(null);
    const { error: dbError } = await supabase
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .from(p.table as any)
      .update({ publish_status: 'published' })
      .eq('id', p.id);
    setBusyId(null);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    setProposals((rows) => rows.filter((r) => !(r.table === p.table && r.id === p.id)));
  }

  async function reject(p: Proposal) {
    if (busyId) return;
    const suggested = brief?.id === p.id ? brief.data.suggestion : '';
    const reason = window.prompt(`Reject "${p.title}"? Optional reason for the proposer:`, suggested);
    if (reason === null) return; // cancelled
    setBusyId(p.id);
    setError(null);
    const { error: dbError } = await supabase
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .from(p.table as any)
      .update({ publish_status: 'rejected', rejection_reason: reason.trim() || null })
      .eq('id', p.id);
    setBusyId(null);
    if (dbError) {
      setError(dbError.message);
      return;
    }
    setProposals((rows) => rows.filter((r) => !(r.table === p.table && r.id === p.id)));
  }

  const visible = useMemo(
    () => (tableFilter ? proposals.filter((p) => p.table === tableFilter) : proposals),
    [proposals, tableFilter],
  );

  const tableCounts = useMemo(() => {
    const map = new Map<ProposableTable, number>();
    for (const p of proposals) {
      map.set(p.table, (map.get(p.table) ?? 0) + 1);
    }
    return map;
  }, [proposals]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · Proposals</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Review queue
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Drafts submitted by sub-admins and assigned users. Approve to publish into the live
            tracker. Reject keeps the row but marks it withdrawn — the proposer can resubmit a
            fresh draft.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="kicker text-muted transition-colors hover:text-accent"
        >
          Refresh
        </button>
      </div>

      {!can.isAdmin && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          You aren't a publisher of any workstream — there's nothing here you can act on yet.
        </p>
      )}

      {error && (
        <p className="mt-6 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      {/* Filter chips */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <FilterChip
          active={tableFilter === ''}
          onClick={() => setTableFilter('')}
          label={`All · ${proposals.length}`}
        />
        {(Object.keys(TABLE_LABELS) as ProposableTable[])
          .filter((t) => (tableCounts.get(t) ?? 0) > 0)
          .map((t) => (
            <FilterChip
              key={t}
              active={tableFilter === t}
              onClick={() => setTableFilter(t)}
              label={`${TABLE_LABELS[t]} · ${tableCounts.get(t)}`}
            />
          ))}
      </div>

      <div className="card mt-8 overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[920px]">
            <div className="grid grid-cols-[1.3fr_2.2fr_1.4fr_1fr_220px] items-center gap-4 border-b border-border bg-surface-2 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
              <div>Kind</div>
              <div>Title</div>
              <div>Proposer</div>
              <div>Submitted</div>
              <div></div>
            </div>

            {loading ? (
              <div className="px-5 py-8 text-center text-[13px] text-muted">Loading…</div>
            ) : visible.length === 0 ? (
              <div className="px-5 py-10 text-center text-[13px] text-muted">
                {proposals.length === 0
                  ? 'Inbox zero. No drafts awaiting review.'
                  : 'No proposals match the active filter.'}
              </div>
            ) : (
              visible.map((p) => {
                const proposer = p.proposedBy ? profilesById.get(p.proposedBy) : null;
                const subDate = p.proposedAt ? format(parseISO(p.proposedAt), 'd MMM, HH:mm') : '—';
                return (
                  <div
                    key={`${p.table}:${p.id}`}
                    className="grid grid-cols-[1.3fr_2.2fr_1.4fr_1fr_220px] items-center gap-4 border-b border-border-soft px-5 py-3 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <span className="inline-block rounded-sm bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
                        {TABLE_LABELS[p.table]}
                      </span>
                      {p.pillarId && (
                        <span className="ml-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted">
                          {p.pillarId}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[13.5px] font-bold text-text">{p.title || '(untitled)'}</p>
                        {aiRecordIds.has(p.id) && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-2" title="AI-assisted draft">
                            <span aria-hidden>✨</span> AI
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-text">
                        {proposer?.full_name ?? proposer?.email ?? '—'}
                      </p>
                      {proposer?.full_name && proposer?.email && (
                        <p className="truncate font-mono text-[10.5px] text-text-2">{proposer.email}</p>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-text-2">{subDate}</div>
                    <div className="flex flex-col items-end gap-1.5">
                      <AiDraftButton<ReviewDraft>
                        kind="proposals-review"
                        input={{ table: p.table, recordId: p.id }}
                        label="Brief me"
                        onDraft={(data, meta) => setBrief({ id: p.id, data, source: meta.source })}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => reject(p)}
                          disabled={busyId === p.id}
                          className="rounded-md border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-status-blocked hover:text-status-blocked disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => approve(p)}
                          disabled={busyId === p.id}
                          className="rounded-md bg-text px-3 py-1.5 text-[11.5px] font-semibold text-surface transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busyId === p.id ? '…' : 'Approve'}
                        </button>
                      </div>
                    </div>
                    {brief?.id === p.id && (
                      <div className="col-span-full mt-2 rounded-md border border-border bg-surface-2 px-3 py-2.5">
                        <AiDraftNotice source={brief.source} />
                        <p className="text-[12.5px] text-text">{brief.data.summary}</p>
                        {brief.data.checklist.length > 0 && (
                          <ul className="mt-1.5 list-disc pl-4 text-[11.5px] text-text-2">
                            {brief.data.checklist.map((c, i) => <li key={i}>{c}</li>)}
                          </ul>
                        )}
                        {brief.data.suggestion && (
                          <p className="mt-1.5 font-mono text-[11px] text-text-2">{brief.data.suggestion}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors ${
        active
          ? 'bg-text text-surface'
          : 'border border-border bg-surface text-text-2 hover:border-accent hover:text-accent'
      }`}
    >
      {label}
    </button>
  );
}
