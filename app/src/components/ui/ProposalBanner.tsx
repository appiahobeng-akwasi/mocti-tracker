/*
  Banner shown at the top of CRUD modals when the current user lacks publish
  rights but is proposing a new record. Sets expectations: the row goes into
  the review queue, a publisher will approve or reject, the user can track
  status from /admin/proposals once it lands.
*/
export function ProposalBanner({
  message = 'This proposal will appear as a draft until a publisher of the workstream reviews it.',
}: {
  message?: string;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-status-at-risk/30 bg-status-at-risk/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-text-2">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 shrink-0 text-status-at-risk"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
      <p>{message}</p>
    </div>
  );
}
