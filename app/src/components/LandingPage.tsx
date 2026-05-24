import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { MoctiMark } from './MoctiMark';

/*
  Public-facing landing rendered at /. Unauthenticated visitors see a
  marketing-style split: copy + CTA on the left, MOCTI mark on the right.
  Authenticated users are redirected to /tracker on mount so they don't
  bounce through the landing.
*/
export function LandingPage() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) {
        window.location.href = '/tracker';
      } else {
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-sidebar text-sidebar-text">
        <p className="kicker text-sidebar-muted">Loading</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-sidebar text-sidebar-text lg:flex-row">
      <header className="flex items-center justify-between border-b border-white/5 px-8 py-5 lg:hidden">
        <MoctiMark variant="inline" tone="light" />
        <a
          href="/login"
          className="font-mono text-[11px] uppercase tracking-[0.12em] text-sidebar-text-2 hover:text-sidebar-text"
        >
          Sign in →
        </a>
      </header>

      <div className="flex flex-1 items-center px-8 py-12 sm:px-12 lg:px-20 lg:py-0">
        <div className="max-w-xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-sidebar-text-2">
            Sierra Leone · MOCTI
          </p>
          <h1 className="mt-3 text-[44px] font-extrabold leading-[1.05] tracking-[-0.03em] text-sidebar-text sm:text-[56px]">
            Digital Delivery Tracker
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-sidebar-text-2 sm:text-[16px]">
            One live view across the four workstreams of the Tech and Innovation
            programme: the workplan, the fundraising pipeline, the partner
            network, and the advocacy calendar. For the team in the Minister's
            office and our partners across government.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <a
              href="/login"
              className="inline-flex items-center gap-2 rounded-lg bg-sidebar-text px-6 py-3 text-[14px] font-semibold text-sidebar shadow-md transition-opacity hover:opacity-90"
            >
              Sign in
              <ArrowRight />
            </a>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-sidebar-muted">
              Magic link, no password
            </p>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-4 sm:max-w-md">
            <Stat label="Workstreams" value="4" />
            <Stat label="Recognised days" value="34" />
            <Stat label="Partners on the map" value="65" />
            <Stat label="Activities in flight" value="17" />
          </div>
        </div>
      </div>

      <div className="hidden flex-1 items-center justify-center border-l border-white/5 bg-sidebar-2 px-12 py-24 lg:flex">
        <MoctiMark variant="hero" tone="light" />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/5 bg-white/5 px-4 py-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-sidebar-muted">
        {label}
      </p>
      <p className="mt-1 text-[20px] font-bold text-sidebar-text">{value}</p>
    </div>
  );
}

function ArrowRight() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
