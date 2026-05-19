import { useState } from 'react';

/*
  MOCTI mark.

  Expects the official logo file to live at app/public/mocti-logo.png (or
  .svg). Astro serves files in public/ from the site root, so the <img>
  src below is "/mocti-logo.png".

  If the file is missing, the component gracefully falls back to a
  typography-only placeholder so the page still renders.

  On a dark surface (e.g. the navy sidebar or the dark side of the public
  landing), pass tone="light" to wrap the image in a white pill so the
  blue wordmark in the logo stays readable. On a light surface, the logo
  is rendered directly.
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

const PILL_PADDING: Record<NonNullable<MoctiMarkProps['variant']>, string> = {
  inline: 'px-3 py-1.5',
  stacked: 'px-5 py-3',
  hero: 'px-7 py-4',
};

export function MoctiMark({ variant = 'inline', tone = 'dark', className = '' }: MoctiMarkProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <FallbackMark variant={variant} tone={tone} className={className} />;
  }

  const img = (
    <img
      src={LOGO_SRC}
      alt="Ministry of Communication, Technology and Innovation"
      onError={() => setFailed(true)}
      className={`${IMG_HEIGHT[variant]} w-auto select-none`}
      draggable={false}
    />
  );

  // On dark surfaces, wrap the logo in a white pill so the blue wordmark
  // and seal interior read against the dark backdrop.
  if (tone === 'light') {
    return (
      <div
        className={`inline-flex items-center rounded-md bg-white shadow-sm ${PILL_PADDING[variant]} ${className}`}
      >
        {img}
      </div>
    );
  }

  return <div className={`inline-flex items-center ${className}`}>{img}</div>;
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
