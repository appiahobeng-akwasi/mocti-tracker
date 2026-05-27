import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';

type AuditRow = Tables<'audit_log'>;

/*
  Admin-only audit log viewer. Reads from public.audit_log (admin-read-only
  RLS). Filterable by table, operation, and actor. Side panel shows the
  JSON diff between old_row and new_row so admins can see exactly what was
  changed.

  We deliberately don't allow deletes from the UI — audit_log is append-only.
*/
export function AuditLogPage() {
  return (
    <PageShell active="admin" requireAdmin>
      <div className="px-4 py-8 sm:px-8">
        <AuditLog />
      </div>
    </PageShell>
  );
}

const TABLE_LABELS: Record<string, string> = {
  partners: 'Partners',
  recognised_days: 'Recognised days',
  principal_moments: 'Principal moments',
  workstreams: 'Activities',
  network_links: 'Network links',
  allowed_emails: 'Allowed emails',
  profiles: 'Profiles',
  profile_workstreams: 'Profile workstreams',
  pillars: 'Workstreams (pillars)',
  themes: 'Themes',
  // RBAC phase 2.3 additions
  minister_bookings: 'Minister bookings',
  ministry_events: 'Ministry events',
  // Phase 4+ delivery layer
  outcomes: 'Outcomes',
  risks: 'Risks',
  decisions: 'Decisions',
  weekly_highlights: 'Weekly highlights',
  // Phase 4 fundraising
  pipeline_engagements: 'Pipeline engagements',
  funding_commitments: 'Funding commitments',
  funder_interactions: 'Funder interactions',
  engagement_closures: 'Engagement closures',
  grant_cycles: 'Grant cycles',
  // Phase 6 comms
  comms_messages: 'Comms messages',
  comms_assets: 'Comms assets',
};

const OP_BADGES: Record<string, { label: string; cls: string }> = {
  INSERT: { label: 'Created', cls: 'bg-status-on-track/15 text-status-on-track' },
  UPDATE: { label: 'Updated', cls: 'bg-status-done/15 text-status-done' },
  DELETE: { label: 'Deleted', cls: 'bg-status-blocked/15 text-status-blocked' },
};

const PAGE_SIZE = 100;

function AuditLog() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<string>('');
  const [opFilter, setOpFilter] = useState<string>('');
  const [actorFilter, setActorFilter] = useState<string>('');
  const [activeRow, setActiveRow] = useState<AuditRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (tableFilter) q = q.eq('table_name', tableFilter);
    if (opFilter) q = q.eq('operation', opFilter);
    if (actorFilter) q = q.ilike('actor_email', `%${actorFilter}%`);
    const { data, error: dbErr } = await q;
    if (dbErr) {
      setError(dbErr.message);
      setLoading(false);
      return;
    }
    setRows((data ?? []) as AuditRow[]);
    setError(null);
    setLoading(false);
  }, [tableFilter, opFilter, actorFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const distinctTables = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) s.add(r.table_name);
    return [...s].sort();
  }, [rows]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[14px] text-text-2">Admin · Audit log</p>
          <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
            Who did what, when
          </h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-text-2">
            Every INSERT, UPDATE, and DELETE on sensitive tables is logged here
            with the actor and a full JSON diff. Append-only — entries cannot
            be edited or removed from the UI.
          </p>
        </div>
        <p className="font-mono text-[11px] text-muted">
          showing {rows.length} most recent
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <select
          value={tableFilter}
          onChange={(e) => setTableFilter(e.target.value)}
          className="rounded-md border border-border bg-surface px-3 py-2 text-[12.5px] text-text focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
        >
          <option value="">All tables</option>
          {Object.entries(TABLE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={opFilter}
          onChange={(e) => setOpFilter(e.target.value)}
          className="rounded-md border border-border bg-surface px-3 py-2 text-[12.5px] text-text focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
        >
          <option value="">All operations</option>
          <option value="INSERT">Created</option>
          <option value="UPDATE">Updated</option>
          <option value="DELETE">Deleted</option>
        </select>
        <input
          type="text"
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          placeholder="Actor email…"
          className="rounded-md border border-border bg-surface px-3 py-2 text-[12.5px] text-text placeholder:text-dim focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
        />
        {(tableFilter || opFilter || actorFilter) && (
          <button
            type="button"
            onClick={() => {
              setTableFilter('');
              setOpFilter('');
              setActorFilter('');
            }}
            className="kicker text-muted transition-colors hover:text-accent"
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2.5 text-[12.5px] text-status-blocked">
          {error}
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-[180px_140px_100px_1fr_180px] items-center gap-3 border-b border-border bg-surface-2 px-4 py-3 font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2">
                <div>When</div>
                <div>Actor</div>
                <div>Op</div>
                <div>Table · row</div>
                <div></div>
              </div>
              {loading ? (
                <div className="px-4 py-8 text-center text-[13px] text-muted">Loading…</div>
              ) : rows.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-muted">
                  Nothing to show with these filters.
                </div>
              ) : (
                rows.map((r) => {
                  const op = OP_BADGES[r.operation] ?? {
                    label: r.operation,
                    cls: 'bg-surface-3 text-text-2',
                  };
                  const isActive = activeRow?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setActiveRow(r)}
                      className={`grid w-full grid-cols-[180px_140px_100px_1fr_180px] items-center gap-3 border-b border-border-soft px-4 py-2.5 text-left last:border-b-0 transition-colors hover:bg-surface-2 ${
                        isActive ? 'bg-surface-2' : ''
                      }`}
                    >
                      <p className="font-mono text-[11.5px] text-text-2">
                        {format(parseISO(r.created_at), 'd MMM HH:mm:ss')}
                      </p>
                      <p
                        className={`truncate font-mono text-[11.5px] ${r.actor_email ? 'text-text' : 'text-muted'}`}
                        title={r.actor_email ?? ''}
                      >
                        {r.actor_email ?? '(system)'}
                      </p>
                      <span
                        className={`inline-flex w-fit rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.1em] ${op.cls}`}
                      >
                        {op.label}
                      </span>
                      <p className="truncate text-[12.5px] text-text">
                        <span className="font-mono text-[11px] text-text-2">
                          {TABLE_LABELS[r.table_name] ?? r.table_name}
                        </span>
                        <span className="ml-2 truncate font-mono text-[11px] text-muted">
                          {r.row_id.length > 18 ? r.row_id.slice(0, 18) + '…' : r.row_id}
                        </span>
                      </p>
                      <span className="text-right kicker text-accent">View diff</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <DiffPanel row={activeRow} />
      </div>

      {distinctTables.length === 0 && rows.length === 0 && (
        <p className="mt-3 font-mono text-[11.5px] text-muted">
          No entries yet — make any edit on a tracked table and it'll show up here.
        </p>
      )}
    </div>
  );
}

function DiffPanel({ row }: { row: AuditRow | null }) {
  if (!row) {
    return (
      <aside className="card flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
        <p className="kicker mb-2 text-muted">Diff</p>
        <p className="text-[12.5px] text-text-2">
          Pick a row on the left to see what changed.
        </p>
      </aside>
    );
  }
  return (
    <aside className="card flex h-full flex-col p-5">
      <p className="kicker mb-2 text-muted">{row.operation} · {row.table_name}</p>
      <p className="text-[12.5px] text-text-2">
        Row <span className="font-mono">{row.row_id}</span> at{' '}
        <span className="font-mono">{format(parseISO(row.created_at), 'd MMM HH:mm:ss')}</span>
        {row.actor_email && (
          <>
            {' '}
            by <span className="font-mono text-text">{row.actor_email}</span>
          </>
        )}.
      </p>

      {row.old_row && (
        <details open={row.operation !== 'INSERT'} className="mt-4">
          <summary className="cursor-pointer font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2 hover:text-text">
            Before
          </summary>
          <pre className="mt-2 max-h-[260px] overflow-auto rounded-md bg-surface-2 p-3 font-mono text-[11px] leading-relaxed text-text">
            {JSON.stringify(row.old_row, null, 2)}
          </pre>
        </details>
      )}

      {row.new_row && (
        <details open className="mt-3">
          <summary className="cursor-pointer font-mono text-[10.5px] uppercase tracking-[0.1em] text-text-2 hover:text-text">
            After
          </summary>
          <pre className="mt-2 max-h-[260px] overflow-auto rounded-md bg-surface-2 p-3 font-mono text-[11px] leading-relaxed text-text">
            {JSON.stringify(row.new_row, null, 2)}
          </pre>
        </details>
      )}
    </aside>
  );
}
