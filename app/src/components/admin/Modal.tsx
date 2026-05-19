import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/*
  Reusable modal. Renders into document.body via portal so the backdrop
  covers the whole viewport regardless of the originating component's
  z-index context.

  - Esc to close.
  - Click outside the card to close.
  - First focusable element in the modal receives focus on open.
  - Body scroll is locked while open.
*/

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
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

    // Focus first focusable child once the modal is mounted.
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
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-text/40 px-4 py-12 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => {
        // Close only if the press started on the backdrop, not inside the card.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        className={`card w-full ${SIZE_CLASSES[size]} overflow-hidden`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border bg-surface-2 px-6 py-4">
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
            className="-mr-2 -mt-1 rounded-md p-1.5 text-muted transition-colors hover:bg-surface-3 hover:text-text"
          >
            <CloseIcon />
          </button>
        </header>
        <div className="px-6 py-5">{children}</div>
      </div>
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
    primary:
      'bg-accent text-white shadow-sm shadow-accent/30 hover:opacity-90 disabled:opacity-40',
    secondary:
      'bg-surface-2 text-text hover:bg-surface-3 disabled:opacity-40',
    danger:
      'bg-status-blocked text-white hover:opacity-90 disabled:opacity-40',
    ghost:
      'bg-transparent text-text-2 hover:bg-surface-2 disabled:opacity-40',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-[13.5px] font-semibold transition-all disabled:cursor-not-allowed ${variants[variant]}`}
    >
      {children}
    </button>
  );
}
