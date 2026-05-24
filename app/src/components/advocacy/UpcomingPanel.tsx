import { useEffect, useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../lib/database.types';
import {
  alertState,
  daysRemaining,
  type AlertState,
  type LeadTimeTier,
  type ProductionStatus,
} from './leadTime';
import { AlertDot, TierPill } from './LeadTimeBadge';

type RecognisedDay = Tables<'recognised_days'>;
type PrincipalMoment = Tables<'principal_moments'>;

type DayItem = {
  kind: 'day';
  id: string;
  date: string;
  name: string;
  tier: LeadTimeTier;
  status: ProductionStatus;
  owner: string | null;
  state: AlertState;
};

type MomentItem = {
  kind: 'moment';
  id: string;
  date: string;
  endDate: string | null;
  principal: string;
  event: string;
  location: string | null;
  talkingPointsStatus: string;
};

type Item = DayItem | MomentItem;

const WINDOW_DAYS = 21;

function todayIso(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

function endWindowIso(): string {
  return format(addDays(new Date(), WINDOW_DAYS), 'yyyy-MM-dd');
}

export function UpcomingPanel() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const from = todayIso();
      const to = endWindowIso();
      const today = new Date();
      const [daysR, momentsR] = await Promise.all([
        supabase
          .from('recognised_days')
          .select('id,date,name,lead_time_tier,production_status,owner')
          .gte('date', from)
          .lte('date', to)
          .order('date'),
        supabase
          .from('principal_moments')
          .select('id,date,end_date,principal,event_name,location,talking_points_status')
          .gte('date', from)
          .lte('date', to)
          .order('date'),
      ]);
      if (cancelled) return;
      if (daysR.error || momentsR.error) {
        setError(daysR.error?.message ?? momentsR.error?.message ?? 'Unknown error');
        return;
      }
      const dayItems = (daysR.data ?? []).map<DayItem>((d: RecognisedDay) => ({
        kind: 'day',
        id: d.id,
        date: d.date,
        name: d.name,
        tier: d.lead_time_tier as LeadTimeTier,
        status: d.production_status as ProductionStatus,
        owner: d.owner,
        state: alertState({
          date: d.date,
          tier: d.lead_time_tier as LeadTimeTier,
          status: d.production_status as ProductionStatus,
          today,
        }),
      }));
      const momentItems = (momentsR.data ?? []).map<MomentItem>((m: PrincipalMoment) => ({
        kind: 'moment',
        id: m.id,
        date: m.date,
        endDate: m.end_date,
        principal: m.principal,
        event: m.event_name,
        location: m.location,
        talkingPointsStatus: m.talking_points_status,
      }));
      const merged: Item[] = [...dayItems, ...momentItems].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      setItems(merged);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="card px-5 py-4 text-[12.5px] text-status-blocked">
        Could not load upcoming items: {error}
      </div>
    );
  }

  if (!items) {
    return <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />;
  }

  if (items.length === 0) {
    return (
      <div className="card flex items-center justify-between px-5 py-4">
        <div>
          <p className="kicker mb-1">Upcoming · next 21 days</p>
          <p className="text-[13px] text-text-2">
            Nothing on the calendar in the next three weeks.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-5 py-3">
        <p className="kicker">Upcoming · next 21 days</p>
        <p className="font-mono text-[10.5px] text-muted">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </p>
      </div>
      <ul>
        {items.map((it) => (
          <li key={`${it.kind}:${it.id}`} className="border-b border-border-soft last:border-b-0">
            {it.kind === 'day' ? <DayRow item={it} /> : <MomentRow item={it} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DayRow({ item }: { item: DayItem }) {
  const remaining = daysRemaining(item.date);
  const remainingLabel =
    remaining === 0 ? 'today' : remaining === 1 ? 'tomorrow' : `${remaining} days`;
  return (
    <a
      href={`/advocacy/day?id=${item.id}`}
      className="grid grid-cols-[24px_72px_1fr_auto_auto] items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-2"
    >
      <AlertDot state={item.state} />
      <div>
        <p className="font-mono text-[11px] text-text-2">
          {format(parseISO(item.date), 'd MMM').toUpperCase()}
        </p>
        <p className="font-mono text-[10px] text-muted">{remainingLabel}</p>
      </div>
      <p className="truncate text-[13px] font-medium text-text">{item.name}</p>
      <TierPill tier={item.tier} />
      <p className="font-mono text-[11px] text-text-2">{item.owner ?? 'TBC'}</p>
    </a>
  );
}

function MomentRow({ item }: { item: MomentItem }) {
  const remaining = daysRemaining(item.date);
  const remainingLabel =
    remaining === 0 ? 'today' : remaining === 1 ? 'tomorrow' : `${remaining} days`;
  return (
    <a
      href={`/advocacy/moment?id=${item.id}`}
      className="grid grid-cols-[24px_72px_1fr_auto_auto] items-center gap-4 px-5 py-3 transition-colors hover:bg-surface-2"
    >
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-accent"
        title="Principal moment"
      />
      <div>
        <p className="font-mono text-[11px] text-text-2">
          {format(parseISO(item.date), 'd MMM').toUpperCase()}
        </p>
        <p className="font-mono text-[10px] text-muted">{remainingLabel}</p>
      </div>
      <p className="truncate text-[13px] font-medium text-text">
        <span className="text-accent">{item.principal}</span> · {item.event}
      </p>
      <span className="inline-block rounded-sm bg-surface-2 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-accent">
        Moment
      </span>
      <p className="font-mono text-[11px] text-text-2">{item.location ?? 'TBC'}</p>
    </a>
  );
}
