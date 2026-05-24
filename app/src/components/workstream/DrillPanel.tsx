import { useEffect, type ReactNode } from 'react';

interface DrillPanelProps {
  open: boolean;
  onClose: () => void;
  /* Wide pillar header content — usually a title h2 with viewTransitionName
     for continuity, plus a status chip / subtitle. The X close button is
     drawn automatically alongside. */
  header: ReactNode;
  /* Optional right-side actions before the X (e.g. an admin Edit button). */
  headerActions?: ReactNode;
  /* The scrollable body. Already inside an overflow-y-auto container so
     callers don't need to set their own scroll. */
  children: ReactNode;
  /* Optional max width override. Defaults to 3xl (~768px). */
  size?: 'md' | 'lg' | 'xl';
}

/*
  Shared right-side drill-in shell — every per-entity detail panel
  (PartnerDetailPanel, MessageDetailPanel, SpokespersonDetailPanel,
  PressContactDetailPanel, etc.) renders inside this.

  Behaviour:
    - Backdrop click + Escape key close the panel
    - Body scroll locked while open
    - 220ms slide-in from the right + 180ms backdrop fade-in
    - Both animations honour prefers-reduced-motion
    - Mount/unmount only when `open` flips — so the entry animation
      runs every time, and the body re-fetches data via useEffect on
      open

  Continuity transitions: callers set viewTransitionName on the title
  inside `header`; the matching name on the source element (e.g. the
  card) plus document.startViewTransition() in the caller drives the
  morph.
*/
export function DrillPanel({
  open,
  onClose,
  header,
  headerActions,
  children,
  size = 'lg',
}: DrillPanelProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const maxWidth =
    size === 'md' ? 'max-w-xl' : size === 'xl' ? 'max-w-5xl' : 'max-w-3xl';

  return (
    <>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="ws-drill-backdrop fixed inset-0 z-40 bg-text/40 backdrop-blur-sm"
      />
      <aside
        role="dialog"
        aria-modal="true"
        className={`ws-drill-panel fixed inset-y-0 right-0 z-50 flex h-screen w-full ${maxWidth} flex-col bg-surface shadow-2xl`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
          <div className="min-w-0 flex-1">{header}</div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-md text-text-2 transition-colors hover:bg-surface-2 hover:text-text"
            >
              <CloseIcon />
            </button>
          </div>
        </header>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>

      <style>{`
        .ws-drill-backdrop { animation: ws-drill-fade-in 180ms ease-out; }
        .ws-drill-panel    { animation: ws-drill-slide-in 220ms ease-out; }
        @keyframes ws-drill-fade-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes ws-drill-slide-in {
          from { transform: translateX(100%); }
          to   { transform: translateX(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .ws-drill-backdrop, .ws-drill-panel { animation: none !important; }
        }
      `}</style>
    </>
  );
}

/*
  Helper hook: wraps a state setter so it runs inside
  document.startViewTransition() when the browser supports it. Pass
  the result wherever you'd usually call setState. Continuity
  transitions (matching viewTransitionName on source and destination)
  fire automatically on browsers that support the View Transitions
  API; everywhere else, it's just a normal setState.
*/
export function withViewTransition<A extends unknown[]>(fn: (...args: A) => void) {
  return (...args: A) => {
    if (
      typeof document !== 'undefined' &&
      'startViewTransition' in document
    ) {
      (document as { startViewTransition: (cb: () => void) => void }).startViewTransition(
        () => fn(...args),
      );
    } else {
      fn(...args);
    }
  };
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
