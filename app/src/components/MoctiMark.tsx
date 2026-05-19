/*
  Placeholder MOCTI mark. Pure typography — no third-party assets — so it
  renders without any image file present. Swap this out for the real logo
  once Akwasi sends it: drop a file at app/public/mocti-logo.svg and
  replace the inner contents of each size variant with
    <img src="/mocti-logo.svg" alt="MOCTI" />
  while keeping the outer container sizing.
*/

interface MoctiMarkProps {
  variant?: 'inline' | 'stacked' | 'hero';
  tone?: 'dark' | 'light';
  className?: string;
}

export function MoctiMark({ variant = 'inline', tone = 'dark', className = '' }: MoctiMarkProps) {
  const isLight = tone === 'light';
  const accentClass = isLight ? 'text-accent-2' : 'text-accent';
  const wordClass = isLight ? 'text-sidebar-text' : 'text-text';
  const subClass = isLight ? 'text-sidebar-text-2' : 'text-text-2';

  if (variant === 'inline') {
    return (
      <div className={`flex items-center gap-2.5 ${className}`}>
        <Emblem className={`h-7 w-7 ${accentClass}`} />
        <span className={`font-sans text-[15px] font-extrabold tracking-tight ${wordClass}`}>
          MOCTI
        </span>
      </div>
    );
  }

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col items-center gap-3 ${className}`}>
        <Emblem className={`h-16 w-16 ${accentClass}`} />
        <div className="text-center">
          <p className={`font-sans text-[40px] font-extrabold leading-none tracking-tight ${wordClass}`}>
            MOCTI
          </p>
          <p
            className={`mt-2 max-w-xs font-mono text-[10.5px] uppercase tracking-[0.18em] ${subClass}`}
          >
            Ministry of Communication,<br />Technology and Innovation
          </p>
        </div>
      </div>
    );
  }

  // hero
  return (
    <div className={`flex flex-col items-center gap-5 ${className}`}>
      <Emblem className={`h-28 w-28 ${accentClass}`} />
      <div className="text-center">
        <p className={`font-sans text-[88px] font-extrabold leading-none tracking-[-0.04em] ${wordClass}`}>
          MOCTI
        </p>
        <p
          className={`mt-4 max-w-md font-mono text-[12px] uppercase tracking-[0.22em] ${subClass}`}
        >
          Sierra Leone · Ministry of Communication,<br />Technology and Innovation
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
