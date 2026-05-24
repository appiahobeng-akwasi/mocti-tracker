import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/*
  Right-side drawer (was a centered modal). Slides in from the right edge
  at ~1/3 viewport width, matching the Ramp / Linear / Stripe edit-panel
  pattern. The API is unchanged from the old centered modal so every
  existing consumer (PartnerEditModal, PipelineEditModal, OutcomeModal,
  etc.) becomes a drawer with zero touch-up.

  - Esc closes
  - Click outside the drawer closes
  - First focusable element receives focus on open
  - Body scroll locked while open
  - 220ms slide + 180ms backdrop fade; both respect
    prefers-reduced-motion
*/

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  /*
    Drawer width. Default 'md' (~576px / about 1/3 of a standard desktop)
    is the Ramp default. Use 'sm' for confirmation-style edits and 'lg'
    for forms with many sections.
  */
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
};

export function Modal({ open, onClose, title, subtitle, children, size = 'md' }: ModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);

    const t = setTimeout(() => {
      const focusable = cardRef.current?.querySelector<HTMLElement>(
        'input, select, textarea, button:not([data-modal-close])'
      );
      focusable?.focus();
    }, 30);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      clearTimeout(t);
    };
  }, [open, onClose]);

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50"
    >
      {/* Backdrop — closes the drawer on click. */}
      <button
        type="button"
        aria-label="Close"
        data-modal-close
        onClick={onClose}
        className="modal-backdrop absolute inset-0 bg-text/40 backdrop-blur-sm"
      />

      {/* Drawer panel */}
      <aside
        ref={cardRef}
        className={`modal-drawer absolute inset-y-0 right-0 flex h-screen w-full ${SIZE_CLASSES[size]} flex-col bg-surface shadow-2xl`}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border bg-surface px-6 py-5">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-[18px] font-semibold text-text">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 text-[13px] leading-relaxed text-text-2">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            data-modal-close
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-text"
          >
            <CloseIcon />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </aside>

      <style>{`
        .modal-backdrop { animation: modal-fade-in 180ms ease-out; }
        .modal-drawer   { animation: modal-slide-in 220ms ease-out; }
        @keyframes modal-fade-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes modal-slide-in {
          from { transform: translateX(100%); }
          to   { transform: translateX(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .modal-backdrop, .modal-drawer { animation: none !important; }
        }
      `}</style>
    </div>,
    document.body
  );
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

// -----------------------------------------------------------------------------
// Form primitives used by the edit modals
// -----------------------------------------------------------------------------

interface FieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}

export function Field({ label, required, hint, children }: FieldProps) {
  return (
    <label className="block">
      <span className="kicker mb-1.5 flex items-center gap-1.5">
        {label}
        {required && <span className="text-status-blocked">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-md border border-border bg-surface px-3 py-2 text-[13.5px] text-text placeholder:text-dim transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15';

export const textareaClass = `${inputClass} resize-y min-h-[80px]`;

interface ButtonProps {
  type?: 'button' | 'submit';
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  children: ReactNode;
}

export function Button({ type = 'button', onClick, disabled, variant = 'primary', children }: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    // Primary CTA: solid ink-black background, white text. Ramp's
    // signature button — high-contrast, monochrome, no shadow.
    primary:
      'bg-text text-surface hover:bg-text/85 disabled:opacity-40',
    // Secondary: paper-coloured fill with a hairline border.
    secondary:
      'bg-surface text-text border border-border hover:bg-surface-2 disabled:opacity-40',
    // Destructive: outlined red. Subtle enough to fit the mono
    // palette but clearly distinct from primary so the action stays
    // unmistakable.
    danger:
      'bg-transparent text-status-blocked border border-status-blocked/40 hover:bg-status-blocked/5 disabled:opacity-40',
    // Ghost: text only, no chrome.
    ghost:
      'bg-transparent text-text-2 hover:bg-surface-2 disabled:opacity-40',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-[13.5px] font-medium transition-all disabled:cursor-not-allowed ${variants[variant]}`}
    >
      {children}
    </button>
  );
}
