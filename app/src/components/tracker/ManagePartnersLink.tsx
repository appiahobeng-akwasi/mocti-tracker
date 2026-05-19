/*
  Shared admin entry point used on the three Partner Ecosystem tabs
  (Dashboard, Directory, Network Graph). Each tab calls it with its own
  label so the affordance reads naturally in context, but they all deep-
  link to /admin/network where the full CRUD lives.
*/
export function ManagePartnersLink({ label }: { label: string }) {
  return (
    <a
      href="/admin/network"
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2 transition-colors hover:border-accent hover:bg-accent hover:text-white"
      title="Open the network editor"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
        <path d="m15 5 4 4" />
      </svg>
      {label}
    </a>
  );
}
