import { useState } from 'react';
import { supabase } from '../../lib/supabase';

/*
  Shared "Draft with AI" affordance. POSTs to /api/drafts/{kind} with the
  caller's JWT, shows a busy state, and hands the structured draft back to
  the caller via onDraft. The caller decides how to render it (pre-fill a
  modal field vs a read-only panel). Degrades silently: when the server
  used the deterministic fallback (no GEMINI_API_KEY), the hint explains
  why the prose is plainer.
*/
export function AiDraftButton<TDraft>({
  kind,
  input,
  label,
  onDraft,
  className,
}: {
  kind: string;
  input: unknown;
  label: string;
  onDraft: (draft: TDraft, meta: { source: 'gemini' | 'fallback'; runId: string | null }) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const token = sessionRes.session?.access_token;
      if (!token) {
        setError('Not signed in.');
        return;
      }
      const resp = await fetch(`/api/drafts/${kind}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ input }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        draft?: TDraft;
        source?: 'gemini' | 'fallback';
        runId?: string | null;
        error?: string;
      };
      if (!resp.ok || !body.ok || body.draft === undefined) {
        setError(body.error ?? `Request failed (${resp.status}).`);
        return;
      }
      onDraft(body.draft, { source: body.source ?? 'fallback', runId: body.runId ?? null });
    } catch {
      setError('Could not reach the drafter.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className={
          className ??
          'inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50'
        }
      >
        <span aria-hidden>✨</span> {busy ? 'Drafting…' : label}
      </button>
      {error && <span className="text-[11px] text-status-blocked">{error}</span>}
    </div>
  );
}

/*
  The "AI draft — verify" notice + optional fallback hint. Rendered above
  any AI-prefilled field/panel so the human-edit gate looks identical
  everywhere.
*/
export function AiDraftNotice({ source }: { source: 'gemini' | 'fallback' }) {
  return (
    <p className="mb-1.5 inline-flex items-center gap-1.5 rounded-sm bg-surface-2 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
      <span aria-hidden>✨</span> AI draft — verify
      {source === 'fallback' && (
        <span className="normal-case tracking-normal text-muted">· AI offline, generated from your data</span>
      )}
    </p>
  );
}
