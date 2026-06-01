import { useEffect, useState } from 'react';
import { AiDraftButton, AiDraftNotice } from '../ui/AiDraftButton';
import { mergeBooking, createBlock } from '../../lib/minister/actions';
import { type Booking } from '../../lib/minister/diary';
import type { ConflictResult } from '../../lib/drafters/diary-conflicts';
import type { MergeSuggestResult } from '../../lib/drafters/diary-merge-suggest';
import type { BlockSuggestResult } from '../../lib/drafters/diary-block-suggest';
import type { RequesterNoteResult } from '../../lib/drafters/diary-requester-note';
import type { BriefResult } from '../../lib/drafters/diary-brief';

type DraftSource = 'gemini' | 'fallback';

/*
  DiaryAiPanel — the "✨ AI suggestions" panel of the Minister's diary rail.

  Wires the five Phase-3 assist-only Drafters (diary-conflicts,
  diary-merge-suggest, diary-block-suggest, diary-brief, diary-requester-note)
  into the manager rail via the shared AiDraftButton. Every Drafter only
  SUGGESTS — nothing here auto-applies. The two suggestions that can change
  diary state (merge a pair, group a block) do so ONLY when the manager clicks
  the explicit Apply button below the suggestion; that click is the human
  approval. The rest are purely informational (conflicts to eyeball, a brief to
  read, a note to copy-paste).

  Holds its own per-section result state. After any Apply we call onChanged()
  so the caller reloads bookings + events, and we clear the now-stale
  suggestion set.
*/
export function DiaryAiPanel({
  selected,
  bookings,
  actorId,
  onChanged,
}: {
  selected: Booking | null;
  bookings: Booking[];
  actorId: string;
  onChanged: () => void;
}) {
  // Each AI button writes its structured result + the source (gemini/fallback)
  // into its own slot; null means "not run yet".
  const [conflicts, setConflicts] = useState<{ data: ConflictResult; source: DraftSource } | null>(null);
  const [merges, setMerges] = useState<{ data: MergeSuggestResult; source: DraftSource } | null>(null);
  const [blocks, setBlocks] = useState<{ data: BlockSuggestResult; source: DraftSource } | null>(null);
  const [brief, setBrief] = useState<{ data: BriefResult; source: DraftSource } | null>(null);
  const [note, setNote] = useState<{ data: RequesterNoteResult; source: DraftSource } | null>(null);

  // Local Apply busy/error, mirroring the rail's run() helper. Apply buttons
  // disable while a mutation is in flight.
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Reset the contextual note + copy affordance whenever the selection changes;
  // the diary-wide suggestions (conflicts/merges/blocks/brief) are not tied to a
  // selection, so they persist.
  useEffect(() => {
    setNote(null);
    setCopied(false);
  }, [selected?.id]);

  // Wraps an Apply mutation: guard double-submits, surface errors locally,
  // refresh the diary on success, and drop the now-stale suggestion set so the
  // manager re-runs against fresh data.
  async function apply(fn: () => Promise<void>, clear: () => void) {
    if (applying) return;
    setApplying(true);
    setApplyError(null);
    try {
      await fn();
      clear();
      onChanged();
    } catch (e) {
      setApplyError(e instanceof Error ? e.message : 'Could not apply the suggestion.');
    } finally {
      setApplying(false);
    }
  }

  function purposeFor(id: string): string {
    return bookings.find((b) => b.id === id)?.purpose ?? 'a meeting';
  }

  const today = new Date().toISOString().slice(0, 10);
  const blockDateIso = (selected?.start_at ?? new Date().toISOString()).slice(0, 10);

  // Only offer the requester-note draft for a live, undecided/decided-pending
  // selection (requested | approved) — the Drafter input pins action='declined'.
  const showNote = selected != null && (selected.status === 'requested' || selected.status === 'approved');

  return (
    <div className="card px-5 py-5">
      <h3 className="kicker mb-1">
        <span aria-hidden>✨</span> AI suggestions
      </h3>
      <p className="mb-3 text-[11.5px] leading-snug text-muted">
        Suggestions only — nothing changes the diary until you click Apply.
      </p>

      {/* ── Diary-wide: conflicts ─────────────────────────────────────── */}
      <section className="space-y-2">
        <AiDraftButton<ConflictResult>
          kind="diary-conflicts"
          input={{}}
          label="Find conflicts"
          onDraft={(data, meta) => setConflicts({ data, source: meta.source })}
        />
        {conflicts && (
          <div>
            <AiDraftNotice source={conflicts.source} />
            {conflicts.data.conflicts.length === 0 ? (
              <p className="text-[12px] text-muted">No suggestions.</p>
            ) : (
              <ul className="space-y-1.5">
                {conflicts.data.conflicts.map((c, i) => (
                  <li
                    key={`${c.aId}-${c.bId}-${i}`}
                    className="rounded-md border border-border-soft bg-surface-2 px-2.5 py-2 text-[12px] leading-snug text-text-2"
                  >
                    {c.summary}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* ── Diary-wide: merge suggestions (Apply available) ───────────── */}
      <section className="mt-5 space-y-2">
        <AiDraftButton<MergeSuggestResult>
          kind="diary-merge-suggest"
          input={{}}
          label="Suggest merges"
          onDraft={(data, meta) => setMerges({ data, source: meta.source })}
        />
        {merges && (
          <div>
            <AiDraftNotice source={merges.source} />
            {merges.data.pairs.length === 0 ? (
              <p className="text-[12px] text-muted">No suggestions.</p>
            ) : (
              <ul className="space-y-2">
                {merges.data.pairs.map((p, i) => (
                  <li
                    key={`${p.aId}-${p.bId}-${i}`}
                    className="rounded-md border border-border-soft bg-surface-2 px-2.5 py-2"
                  >
                    <p className="text-[12px] font-semibold text-text">
                      {purposeFor(p.aId)} <span className="text-muted">+</span> {purposeFor(p.bId)}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-text-2">{p.why}</p>
                    <button
                      type="button"
                      onClick={() =>
                        // Merge the SECOND meeting (bId) into the FIRST (aId):
                        // bId is absorbed, aId stays canonical.
                        void apply(() => mergeBooking(p.bId, p.aId, actorId), () => setMerges(null))
                      }
                      disabled={applying}
                      className="mt-2 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {applying ? '…' : 'Apply merge'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* ── Diary-wide: block suggestions (Apply available) ───────────── */}
      <section className="mt-5 space-y-2">
        <AiDraftButton<BlockSuggestResult>
          kind="diary-block-suggest"
          input={{ dateIso: blockDateIso }}
          label="Suggest blocks"
          onDraft={(data, meta) => setBlocks({ data, source: meta.source })}
        />
        {blocks && (
          <div>
            <AiDraftNotice source={blocks.source} />
            {blocks.data.blocks.length === 0 ? (
              <p className="text-[12px] text-muted">No suggestions.</p>
            ) : (
              <ul className="space-y-2">
                {blocks.data.blocks.map((blk, i) => {
                  const members = blk.bookingIds
                    .map((id) => bookings.find((b) => b.id === id))
                    .filter((b): b is Booking => b != null);
                  return (
                    <li
                      key={`${blk.label}-${i}`}
                      className="rounded-md border border-border-soft bg-surface-2 px-2.5 py-2"
                    >
                      <p className="text-[12px] font-semibold text-text">{blk.label}</p>
                      {members.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-[11.5px] leading-snug text-text-2">
                          {members.map((m) => (
                            <li key={m.id} className="truncate">{m.purpose}</li>
                          ))}
                        </ul>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          // Span the block across its members: earliest start →
                          // latest end. Resolve ids via `bookings`; skip Apply if
                          // none resolved (stale suggestion).
                          if (members.length === 0) {
                            setApplyError('Those meetings are no longer available.');
                            return;
                          }
                          const minStart = members.reduce(
                            (min, m) => (m.start_at < min ? m.start_at : min),
                            members[0].start_at,
                          );
                          const maxEnd = members.reduce(
                            (max, m) => (m.end_at > max ? m.end_at : max),
                            members[0].end_at,
                          );
                          void apply(
                            () => createBlock(blk.label, minStart, maxEnd, blk.bookingIds, actorId),
                            () => setBlocks(null),
                          );
                        }}
                        disabled={applying}
                        className="mt-2 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {applying ? '…' : 'Apply block'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* ── Diary-wide: day / week brief ──────────────────────────────── */}
      <section className="mt-5 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <AiDraftButton<BriefResult>
            kind="diary-brief"
            input={{ scope: 'day', dateIso: today }}
            label="Brief: day"
            onDraft={(data, meta) => setBrief({ data, source: meta.source })}
          />
          <AiDraftButton<BriefResult>
            kind="diary-brief"
            input={{ scope: 'week', dateIso: today }}
            label="Brief: week"
            onDraft={(data, meta) => setBrief({ data, source: meta.source })}
          />
        </div>
        {brief && (
          <div className="rounded-md border border-border bg-surface-2 px-3 py-2.5">
            <AiDraftNotice source={brief.source} />
            <p className="whitespace-pre-line text-[12.5px] leading-snug text-text">
              {brief.data.summary}
            </p>
          </div>
        )}
      </section>

      {/* ── Contextual: note to requester for the selected meeting ────── */}
      {showNote && (
        <section className="mt-5 space-y-2 border-t border-border-soft pt-4">
          <AiDraftButton<RequesterNoteResult>
            kind="diary-requester-note"
            input={{ bookingId: selected.id, action: 'declined' }}
            label="Draft note to requester"
            onDraft={(data, meta) => {
              setNote({ data, source: meta.source });
              setCopied(false);
            }}
          />
          {note && (
            <div className="rounded-md border border-border bg-surface-2 px-3 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <AiDraftNotice source={note.source} />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(note.data.note).then(
                      () => setCopied(true),
                      () => setCopied(false),
                    );
                  }}
                  className="shrink-0 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="whitespace-pre-line text-[12.5px] leading-snug text-text">
                {note.data.note}
              </p>
            </div>
          )}
        </section>
      )}

      {applyError && (
        <p className="mt-3 text-[12px] leading-snug text-status-blocked">{applyError}</p>
      )}
    </div>
  );
}
