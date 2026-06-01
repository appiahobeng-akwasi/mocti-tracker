import { useCallback, useEffect, useState } from 'react';
import { PageShell } from '../PageShell';
import { useAuth } from '../AuthGate';
import type { Card } from '../../lib/home/cards';
import type { ActivityItem, ScoreboardData } from '../../lib/home/loaders';
import {
  loadDraftCards,
  loadBookingCards,
  loadMyMinisterUpdates,
  loadDecisionCards,
  loadRiskCards,
  loadDayCards,
  loadMentionCards,
  loadPipelineCards,
  loadActivity,
  loadScoreboard,
} from '../../lib/home/loaders';
import { HomeQueue } from './HomeQueue';
import { ActivityRail } from './ActivityRail';
import { EmptyScoreboard } from './EmptyScoreboard';
import { subscribeHomeRealtime } from './realtime';

/*
  The new /tracker landing — an actionable inbox.

  Mount lifecycle:
    1. Fire all 9 loaders in parallel (7 card kinds + activity + scoreboard).
       Each renders its own slot as it resolves.
    2. Wire 3 Realtime subscriptions (bookings, mentions, audit).
    3. On window-focus and every 60s, re-run the polled loaders
       (drafts/decisions/risks/days/pipeline).

  Failure model:
    - Per-loader failures collected into `loaderErrors` and rendered
      as inline pills under the queue. Other slots still render.
    - The page never goes blank.
*/
export function TrackerHomePage() {
  return (
    <PageShell active="tracker">
      <div className="px-4 py-8 sm:px-8">
        <TrackerHome />
      </div>
    </PageShell>
  );
}

interface LoaderState<T> {
  data: T;
  error?: string;
}

function TrackerHome() {
  const { session, fullName } = useAuth();
  const userId = session.user.id;
  const userEmail = session.user.email;

  const [drafts, setDrafts] = useState<LoaderState<Card[]>>({ data: [] });
  const [bookings, setBookings] = useState<LoaderState<Card[]>>({ data: [] });
  const [bookingUpdates, setBookingUpdates] = useState<LoaderState<Card[]>>({ data: [] });
  const [decisions, setDecisions] = useState<LoaderState<Card[]>>({ data: [] });
  const [risks, setRisks] = useState<LoaderState<Card[]>>({ data: [] });
  const [days, setDays] = useState<LoaderState<Card[]>>({ data: [] });
  const [mentions, setMentions] = useState<LoaderState<Card[]>>({ data: [] });
  const [pipeline, setPipeline] = useState<LoaderState<Card[]>>({ data: [] });
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [scoreboard, setScoreboard] = useState<ScoreboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshDrafts = useCallback(async () => {
    try {
      setDrafts({ data: await loadDraftCards() });
    } catch (e) {
      setDrafts({ data: [], error: errMsg(e, "Couldn't load drafts") });
    }
  }, []);
  const refreshBookings = useCallback(async () => {
    try {
      setBookings({ data: await loadBookingCards() });
    } catch (e) {
      setBookings({ data: [], error: errMsg(e, "Couldn't load bookings") });
    }
  }, []);
  const refreshBookingUpdates = useCallback(async () => {
    try {
      setBookingUpdates({ data: await loadMyMinisterUpdates(userId) });
    } catch (e) {
      setBookingUpdates({ data: [], error: errMsg(e, "Couldn't load booking updates") });
    }
  }, [userId]);
  const refreshDecisions = useCallback(async () => {
    try {
      setDecisions({ data: await loadDecisionCards() });
    } catch (e) {
      setDecisions({ data: [], error: errMsg(e, "Couldn't load decisions") });
    }
  }, []);
  const refreshRisks = useCallback(async () => {
    try {
      setRisks({ data: await loadRiskCards() });
    } catch (e) {
      setRisks({ data: [], error: errMsg(e, "Couldn't load risks") });
    }
  }, []);
  const refreshDays = useCallback(async () => {
    try {
      setDays({ data: await loadDayCards(userId) });
    } catch (e) {
      setDays({ data: [], error: errMsg(e, "Couldn't load days") });
    }
  }, [userId]);
  const refreshMentions = useCallback(async () => {
    try {
      setMentions({ data: await loadMentionCards(userId) });
    } catch (e) {
      setMentions({ data: [], error: errMsg(e, "Couldn't load mentions") });
    }
  }, [userId]);
  const refreshPipeline = useCallback(async () => {
    try {
      setPipeline({ data: await loadPipelineCards(userId, userEmail, fullName) });
    } catch (e) {
      setPipeline({ data: [], error: errMsg(e, "Couldn't load pipeline") });
    }
  }, [userId, userEmail, fullName]);
  const refreshActivity = useCallback(async () => {
    try {
      setActivity(await loadActivity(userId));
    } catch {
      // silent — activity rail is non-critical
    }
  }, [userId]);
  const refreshScoreboard = useCallback(async () => {
    try {
      setScoreboard(await loadScoreboard());
    } catch {
      // silent — scoreboard only shows on empty state
    }
  }, []);

  // Initial parallel load.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.all([
        refreshDrafts(),
        refreshBookings(),
        refreshBookingUpdates(),
        refreshDecisions(),
        refreshRisks(),
        refreshDays(),
        refreshMentions(),
        refreshPipeline(),
        refreshActivity(),
        refreshScoreboard(),
      ]);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    refreshDrafts, refreshBookings, refreshBookingUpdates, refreshDecisions, refreshRisks,
    refreshDays, refreshMentions, refreshPipeline, refreshActivity, refreshScoreboard,
  ]);

  // Realtime subscriptions.
  useEffect(() => {
    return subscribeHomeRealtime({
      userId,
      refreshBookings,
      refreshBookingUpdates,
      refreshMentions,
      refreshActivity,
    });
  }, [userId, refreshBookings, refreshBookingUpdates, refreshMentions, refreshActivity]);

  // Window-focus + 60s polling for the cards Realtime doesn't cover, plus
  // the scoreboard so the empty-state tiles refresh as the team's week
  // changes underneath a user who's hanging out on inbox-zero.
  useEffect(() => {
    function pollOthers() {
      void refreshDrafts();
      void refreshBookingUpdates();
      void refreshDecisions();
      void refreshRisks();
      void refreshDays();
      void refreshPipeline();
      void refreshScoreboard();
    }
    window.addEventListener('focus', pollOthers);
    const id = window.setInterval(pollOthers, 60_000);
    return () => {
      window.removeEventListener('focus', pollOthers);
      window.clearInterval(id);
    };
  }, [refreshDrafts, refreshBookingUpdates, refreshDecisions, refreshRisks, refreshDays, refreshPipeline, refreshScoreboard]);

  const allCards: Card[] = [
    ...drafts.data, ...bookings.data, ...bookingUpdates.data, ...decisions.data, ...risks.data,
    ...days.data, ...mentions.data, ...pipeline.data,
  ];
  const errorMessages = [
    drafts.error, bookings.error, bookingUpdates.error, decisions.error, risks.error,
    days.error, mentions.error, pipeline.error,
  ].filter((m): m is string => Boolean(m));

  const displayName = fullName ?? userEmail?.split('@')[0] ?? 'there';
  const queueIsEmpty = !loading && allCards.length === 0;

  return (
    <div>
      <div className="mb-6">
        <p className="text-[14px] text-text-2">{greeting()}, {displayName}</p>
        <h1 className="text-[34px] font-extrabold tracking-[-0.02em] text-text">
          {queueIsEmpty ? "You're clear" : `${allCards.length} thing${allCards.length === 1 ? '' : 's'} waiting on you`}
        </h1>
      </div>

      <div className="flex flex-col gap-8 lg:flex-row">
        <div className="min-w-0 flex-1 max-w-[720px]">
          {queueIsEmpty ? (
            <EmptyScoreboard data={scoreboard} loading={loading} />
          ) : (
            <HomeQueue cards={allCards} loading={loading} errorMessages={errorMessages} />
          )}
        </div>
        <ActivityRail items={activity} loading={loading} />
      </div>
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function errMsg(e: unknown, fallback: string): string {
  if (e instanceof Error) return `${fallback} — ${e.message}`;
  return fallback;
}
