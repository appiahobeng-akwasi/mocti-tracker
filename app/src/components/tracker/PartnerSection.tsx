import { useState } from 'react';
import { PartnerNetwork } from './PartnerNetwork';
import { PartnerDirectory } from './PartnerDirectory';
import { PartnerDashboard } from './PartnerDashboard';
import { PartnerCoverage } from './PartnerCoverage';

type View = 'dashboard' | 'directory' | 'coverage' | 'graph';

/*
  Wrapper for the Partner Ecosystem section on /tracker. Four views over the
  same 65-partner dataset:
    - dashboard  minister-facing summary cards with funding, location, duration
    - directory  filterable / sortable table with status + funding + pillar
    - coverage   Sierra Leone district heatmap (drives geographic equity)
    - graph      D3 force layout (dark navy canvas, category-coloured nodes)
*/
export function PartnerSection() {
  const [view, setView] = useState<View>('dashboard');

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <div className="flex gap-1 rounded-md border border-border bg-surface p-1">
          <ToggleButton active={view === 'dashboard'} onClick={() => setView('dashboard')}>
            Dashboard
          </ToggleButton>
          <ToggleButton active={view === 'directory'} onClick={() => setView('directory')}>
            Directory
          </ToggleButton>
          <ToggleButton active={view === 'coverage'} onClick={() => setView('coverage')}>
            Coverage
          </ToggleButton>
          <ToggleButton active={view === 'graph'} onClick={() => setView('graph')}>
            Network graph
          </ToggleButton>
        </div>
      </div>

      {view === 'dashboard' && <PartnerDashboard />}
      {view === 'directory' && <PartnerDirectory />}
      {view === 'coverage' && <PartnerCoverage />}
      {view === 'graph' && <PartnerNetwork />}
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
