import { useState } from 'react';

/*
  MOCTI mark.

  Loads the official logo file from app/public/mocti-logo.png. The file
  has WHITE wordmark text on a transparent background, so it is designed
  to be placed on dark surfaces (the sidebar navy, the dark side of
  /landing, the dark login page). On a light surface the wordmark would
  disappear; put the mark on bg-sidebar or similar.

  If the file is missing, the component falls back to a typography-only
  placeholder so the page still renders.
*/

interface MoctiMarkProps {
  variant?: 'inline' | 'stacked' | 'hero';
  tone?: 'dark' | 'light';
  className?: string;
}

const LOGO_SRC = '/mocti-logo.png';

const IMG_HEIGHT: Record<NonNullable<MoctiMarkProps['variant']>, string> = {
  inline: 'h-9',
  stacked: 'h-20',
  hero: 'h-36',
};

export function MoctiMark({ variant = 'inline', tone = 'dark', className = '' }: MoctiMarkProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <FallbackMark variant={variant} tone={tone} className={className} />;
  }

  return (
    <div className={`inline-flex items-center ${className}`}>
      <img
        src={LOGO_SRC}
        alt="Ministry of Communication, Technology and Innovation"
        onError={() => setFailed(true)}
        className={`${IMG_HEIGHT[variant]} w-auto select-none`}
        draggable={false}
      />
    </div>
  );
}

// -----------------------------------------------------------------------------
// Fallback (used only if /mocti-logo.png is missing — typography placeholder)
// -----------------------------------------------------------------------------

function FallbackMark({ variant, tone, className = '' }: MoctiMarkProps) {
  const isLight = tone === 'light';

  if (variant === 'inline') {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <Emblem className={`h-7 w-7 ${isLight ? 'text-accent-2' : 'text-accent'}`} />
        <span
          className={`font-sans text-[15px] font-extrabold tracking-tight ${
            isLight ? 'text-sidebar-text' : 'text-text'
          }`}
        >
          MOCTI
        </span>
      </div>
    );
  }

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col items-center gap-3 ${className}`}>
        <Emblem className={`h-16 w-16 ${isLight ? 'text-accent-2' : 'text-accent'}`} />
        <div className="text-center">
          <p
            className={`font-sans text-[40px] font-extrabold leading-none tracking-tight ${
              isLight ? 'text-sidebar-text' : 'text-text'
            }`}
          >
            MOCTI
          </p>
          <p
            className={`mt-2 max-w-xs font-mono text-[10.5px] uppercase tracking-[0.18em] ${
              isLight ? 'text-sidebar-text-2' : 'text-text-2'
            }`}
          >
            Ministry of Communication,
            <br />
            Technology and Innovation
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center gap-5 ${className}`}>
      <Emblem className={`h-28 w-28 ${isLight ? 'text-accent-2' : 'text-accent'}`} />
      <div className="text-center">
        <p
          className={`font-sans text-[88px] font-extrabold leading-none tracking-[-0.04em] ${
            isLight ? 'text-sidebar-text' : 'text-text'
          }`}
        >
          MOCTI
        </p>
        <p
          className={`mt-4 max-w-md font-mono text-[12px] uppercase tracking-[0.22em] ${
            isLight ? 'text-sidebar-text-2' : 'text-text-2'
          }`}
        >
          Sierra Leone · Ministry of Communication,
          <br />
          Technology and Innovation
        </p>
      </div>
    </div>
  );
}

function Emblem({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      <path
        d="M32 4 L56 18 L56 46 L32 60 L8 46 L8 18 Z"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M22 24 L32 36 L42 24 M22 40 L42 40"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
