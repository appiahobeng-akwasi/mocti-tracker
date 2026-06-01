import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import type { ProposableTable } from '../proposals';

/*
  The grounded Drafter contract. A Drafter is a per-`kind` config the
  generic /api/drafts/[kind] route looks up and runs:
    authorize -> ground (read record + grounding rows by id) ->
    prompt -> (Gemini ?? fallback) -> parse -> structured draft.

  The route NEVER writes a content row. For write-draft kinds it returns
  the draft for the human to edit + submit through the existing
  proposalMode path; for assist-only kinds it returns text and writes
  nothing. See docs/superpowers/specs/2026-05-27-grounded-drafter-design.md.
*/

export interface DraftCtx {
  userId: string;
  userEmail: string | undefined;
  admin: SupabaseClient<Database>; // service-role, for grounding reads
  user: SupabaseClient<Database>;  // caller's JWT, for authz checks
}

export interface Drafter<TGround, TDraft> {
  kind: string;
  mode: 'write-draft' | 'assist-only';
  /* Required when mode === 'write-draft'. */
  proposalTarget?: ProposableTable;

  authorize: (input: unknown, ctx: DraftCtx) => Promise<boolean>;
  ground: (input: unknown, ctx: DraftCtx) => Promise<TGround | null>;
  prompt: (g: TGround) => { system: string; user: string };
  fallback: (g: TGround) => TDraft;
  parse: (text: string, g: TGround) => TDraft;
}

/* What the route returns to the client. */
export interface DraftResult<TDraft> {
  ok: true;
  draft: TDraft;
  usedGemini: boolean;
  source: 'gemini' | 'fallback';
  runId: string;
}
