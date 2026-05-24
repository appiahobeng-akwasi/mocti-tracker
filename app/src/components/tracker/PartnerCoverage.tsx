import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';

type Partner = Tables<'partners'>;

// Sierra Leone districts (16, post-2017 reorganisation). Kept in canonical
// order so the grid is stable regardless of partner data.
const SL_DISTRICTS = [
  'Western Area Urban',
  'Western Area Rural',
  'Bo',
  'Bombali',
  'Bonthe',
  'Falaba',
  'Kailahun',
  'Kambia',
  'Karene',
  'Kenema',
  'Koinadugu',
  'Kono',
  'Moyamba',
  'Port Loko',
  'Pujehun',
  'Tonkolili',
] as const;

/*
  Geographic coverage view — answers "where does each partner work, and
  which districts have over/under-coverage?" Two halves:
    1. Heatmap grid — district name + partner count, shaded by density.
    2. Per-district drill-down — click a tile to see which partners cover it.

  Partners with no `districts` array land in a "Not yet tagged" tray so the
  team can complete the data.
*/
export function PartnerCoverage() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeDistrict, setActiveDistrict] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error: err } = await supabase
        .from('partners')
        .select('*')
        .order('name');
      if (cancelled) return;
      if (err) {
        setError(err.message);
        setLoading(false);
        return;
      }
      setPartners((data ?? []) as Partner[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { byDistrict, untagged, maxCount } = useMemo(() => {
    const byDistrict = new Map<string, Partner[]>();
    SL_DISTRICTS.forEach((d) => byDistrict.set(d, []));
    const untagged: Partner[] = [];
    for (const p of partners) {
      const list = p.districts ?? [];
      if (list.length === 0) {
        untagged.push(p);
        continue;
      }
      for (const d of list) {
        if (!byDistrict.has(d)) byDistrict.set(d, []);
        byDistrict.get(d)!.push(p);
      }
    }
    const maxCount = Math.max(0, ...Array.from(byDistrict.values()).map((v) => v.length));
    return { byDistrict, untagged, maxCount };
  }, [partners]);

  const activeList = activeDistrict ? byDistrict.get(activeDistrict) ?? [] : [];

  if (loading) {
    return <p className="font-mono text-[11px] text-muted">Loading partner coverage…</p>;
  }
  if (error) {
    return (
      <p className="rounded-md border border-status-blocked/30 bg-status-blocked/5 px-3 py-2 text-[12px] text-status-blocked">
        {error}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <div>
            <h3 className="text-[14px] font-extrabold text-text">Geographic coverage</h3>
            <p className="font-mono text-[11px] text-text-2">
              Partners by Sierra Leone district. Click a tile to drill in.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10.5px] text-muted">
            <span>density</span>
            <span className="h-3 w-3 rounded-sm bg-surface-2" />
            <span className="h-3 w-3 rounded-sm bg-surface-2" />
            <span className="h-3 w-3 rounded-sm bg-surface-2" />
            <span className="h-3 w-3 rounded-sm bg-accent" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
          {SL_DISTRICTS.map((d) => {
            const count = byDistrict.get(d)?.length ?? 0;
            const isActive = activeDistrict === d;
            const intensity = maxCount === 0 ? 0 : count / maxCount;
            const bg =
              intensity === 0
                ? 'bg-surface-2'
                : intensity < 0.25
                  ? 'bg-surface-2'
                  : intensity < 0.5
                    ? 'bg-surface-2'
                    : intensity < 0.75
                      ? 'bg-surface-2'
                      : 'bg-accent';
            const text = intensity >= 0.75 ? 'text-white' : 'text-text';
            return (
              <button
                key={d}
                type="button"
                onClick={() => setActiveDistrict(isActive ? null : d)}
                className={`rounded-md border px-3 py-3 text-left transition-all ${bg} ${text} ${
                  isActive
                    ? 'border-accent ring-2 ring-accent/40'
                    : 'border-border-soft hover:border-border'
                }`}
              >
                <p className="text-[12.5px] font-bold leading-tight">{d}</p>
                <p
                  className={`mt-1 font-mono text-[10.5px] ${
                    intensity >= 0.75 ? 'text-white/80' : 'text-text-2'
                  }`}
                >
                  {count === 0 ? 'no partners' : count === 1 ? '1 partner' : `${count} partners`}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {activeDistrict && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <div className="mb-2 flex items-baseline justify-between">
            <div>
              <p className="kicker text-accent">{activeDistrict}</p>
              <h3 className="text-[14px] font-extrabold text-text">
                {activeList.length === 0
                  ? 'No partners tagged here yet'
                  : activeList.length === 1
                    ? '1 partner active'
                    : `${activeList.length} partners active`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDistrict(null)}
              className="kicker text-muted transition-colors hover:text-text-2"
            >
              Close
            </button>
          </div>
          {activeList.length > 0 && (
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {activeList.map((p) => (
                <li
                  key={p.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-md bg-surface-2 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold text-text">{p.name}</p>
                    <p className="truncate font-mono text-[10.5px] text-muted">
                      {[p.status, p.organization_type, p.stage].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="kicker text-text-2">{p.is_ta ? 'TA' : 'Funder'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {untagged.length > 0 && (
        <div className="rounded-lg border border-status-warning/40 bg-status-warning/5 p-4">
          <div className="mb-2 flex items-baseline justify-between">
            <div>
              <p className="kicker text-status-warning">Action needed</p>
              <h3 className="text-[13px] font-extrabold text-text">
                {untagged.length} partner{untagged.length === 1 ? '' : 's'} not yet tagged with
                districts
              </h3>
              <p className="mt-0.5 font-mono text-[10.5px] text-text-2">
                Open each one and pick the districts they work in.
              </p>
            </div>
          </div>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {untagged.map((p) => (
              <li
                key={p.id}
                className="truncate rounded-md bg-surface px-3 py-1.5 font-mono text-[11px] text-text-2"
              >
                {p.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
