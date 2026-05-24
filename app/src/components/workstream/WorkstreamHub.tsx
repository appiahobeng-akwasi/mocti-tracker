import { useEffect, useState } from 'react';
import { PageShell } from '../PageShell';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import { PartnersWorkstream } from './PartnersWorkstream';
import { CommsWorkstream } from './CommsWorkstream';
import { AdvocacyWorkstream } from './AdvocacyWorkstream';

type Pillar = Tables<'pillars'>;

/*
  Top-level container for a dedicated workstream page. Loads the pillar
  meta (name, description, drive folder URL) once, renders a per-pillar
  hero strip, then dispatches to the appropriate Workstream subview based
  on the pillar id.

  P2/P3/P4 are the supported "deep" hubs — they each have a status strip
  + organised tab navigation. P1 falls back to a placeholder that links
  out to the existing /tracker#pillar-p1 focused-column UX until we
  build out the same depth for it.
*/

type SupportedPillar = 'p1' | 'p2' | 'p3' | 'p4';

export function WorkstreamHub({ pillarId }: { pillarId: string }) {
  const id = pillarId as SupportedPillar;
  const [pillar, setPillar] = useState<Pillar | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('pillars')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setPillar((data as Pillar) ?? null);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <PageShell active={id}>
      <div className="px-4 py-6 sm:px-6 lg:px-8">
        {loading ? (
          <div className="card h-[320px] animate-pulse" />
        ) : !pillar ? (
          <UnknownWorkstream />
        ) : (
          <>
            <Hero pillar={pillar} />
            {id === 'p2' && <PartnersWorkstream pillar={pillar} />}
            {id === 'p3' && <CommsWorkstream pillar={pillar} />}
            {id === 'p4' && <AdvocacyWorkstream pillar={pillar} />}
            {id === 'p1' && <P1Placeholder pillar={pillar} />}
          </>
        )}
      </div>
    </PageShell>
  );
}

function Hero({ pillar }: { pillar: Pillar }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="kicker text-text-2">{pillar.num} · Workstream</p>
        <h1 className="text-[32px] font-extrabold tracking-[-0.02em] text-text">
          {pillar.name}
        </h1>
        {pillar.description && (
          <p className="mt-1 max-w-3xl text-[13.5px] leading-relaxed text-text-2">
            {pillar.description}
          </p>
        )}
      </div>
      {pillar.drive_folder_url && (
        <a
          href={pillar.drive_folder_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-[12.5px] font-semibold text-text-2 transition-colors hover:border-accent hover:text-accent"
        >
          <FolderIcon /> Open Drive folder
          <ExternalIcon />
        </a>
      )}
    </div>
  );
}

function UnknownWorkstream() {
  return (
    <div className="card p-8 text-center">
      <p className="kicker mb-2 text-status-blocked">Not found</p>
      <h1 className="text-[22px] font-bold text-text">
        We couldn't find that workstream.
      </h1>
      <p className="mx-auto mt-2 max-w-md text-[13px] text-text-2">
        Workstreams are identified as <code>p1</code>, <code>p2</code>,{' '}
        <code>p3</code>, <code>p4</code>. Use the sidebar links to jump to one.
      </p>
      <a
        href="/tracker"
        className="kicker mt-4 inline-block text-accent transition-opacity hover:opacity-80"
      >
        ← Back to tracker
      </a>
    </div>
  );
}

function P1Placeholder({ pillar }: { pillar: Pillar }) {
  return (
    <div className="card p-8 text-center">
      <p className="kicker mb-2 text-accent">Coming next</p>
      <h2 className="text-[20px] font-bold text-text">
        The {pillar.name} workstream hub is on its way.
      </h2>
      <p className="mx-auto mt-2 max-w-lg text-[13px] text-text-2">
        For now, the focused {pillar.num} column lives on the main tracker
        page — click below to open it there with all funding pipeline
        context inline.
      </p>
      <a
        href={`/tracker#pillar-${pillar.id}`}
        className="mt-5 inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-[13.5px] font-semibold text-white shadow-sm shadow-accent/30 transition-opacity hover:opacity-90"
      >
        Open on tracker
        <ArrowRightIcon />
      </a>
    </div>
  );
}

function FolderIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="opacity-60"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function ArrowRightIcon() {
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
