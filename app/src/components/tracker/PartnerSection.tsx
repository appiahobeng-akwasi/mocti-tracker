import { useState } from 'react';
import { PartnerNetwork } from './PartnerNetwork';
import { PartnerDirectory } from './PartnerDirectory';

type View = 'graph' | 'directory';

/*
  Wrapper for the Partner Network section on /tracker. Owns the toggle
  between the D3 force graph (existing) and the searchable Partner
  Directory (new, fed by the 65-partner ecosystem map).
*/
export function PartnerSection() {
  const [view, setView] = useState<View>('directory');

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
          <ToggleButton active={view === 'directory'} onClick={() => setView('directory')}>
            Directory
          </ToggleButton>
          <ToggleButton active={view === 'graph'} onClick={() => setView('graph')}>
            Network graph
          </ToggleButton>
        </div>
      </div>

      {view === 'directory' ? <PartnerDirectory /> : <PartnerNetwork />}
    </div>
  );
}

function ToggleButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors ${
        active
          ? 'bg-accent text-white shadow-sm'
          : 'text-text-2 hover:bg-surface-2 hover:text-text'
      }`}
    >
      {children}
    </button>
  );
}
