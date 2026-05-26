import { useState } from 'react';

/*
  Drop-in replacement for the "Save" button on CRUD modals when the
  current user lacks publish rights for the target pillar. The caller
  supplies a submit function that inserts the row with
  status='draft' + proposed_by=session.user.id.
*/
export function SubmitForReviewButton({
  onSubmit,
  disabled,
  label = 'Submit for review',
}: {
  onSubmit: () => Promise<void> | void;
  disabled?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await onSubmit();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy || disabled}
      className="inline-flex items-center gap-2 rounded-md border border-text bg-surface px-4 py-2 text-[13.5px] font-medium text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {busy ? 'Submitting…' : label}
    </button>
  );
}
