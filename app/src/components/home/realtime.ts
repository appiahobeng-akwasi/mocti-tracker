import { supabase } from '../../lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

/*
  Sets up the Realtime subscriptions for the home page:
    minister_bookings        — pings refreshBookings on insert OR update
    minister_booking_events  — pings refreshBookingUpdates on insert (RLS
                               delivers a requester only their own bookings'
                               events), so "your meeting was X" inbox cards
                               appear instantly instead of on the 60s poll
    chat_messages            — pings refreshMentions on insert (only if it
                               @-mentions us)
    audit_log                — pings refreshActivity on insert

  Returns a teardown function. Caller owns lifecycle (mount → setup,
  unmount → tearDown).
*/
export function subscribeHomeRealtime({
  userId,
  refreshBookings,
  refreshBookingUpdates,
  refreshMentions,
  refreshActivity,
}: {
  userId: string;
  refreshBookings: () => void;
  refreshBookingUpdates: () => void;
  refreshMentions: () => void;
  refreshActivity: () => void;
}): () => void {
  const channels: RealtimeChannel[] = [];

  const bookings = supabase
    .channel('home:minister_bookings')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'minister_bookings' },
      () => refreshBookings(),
    )
    .subscribe();
  channels.push(bookings);

  const bookingEvents = supabase
    .channel('home:minister_booking_events')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'minister_booking_events' },
      () => refreshBookingUpdates(),
    )
    .subscribe();
  channels.push(bookingEvents);

  const chat = supabase
    .channel('home:chat_messages')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_messages' },
      (payload) => {
        const mentions = (payload.new as { mentions?: string[] | null }).mentions ?? [];
        if (mentions.includes(userId)) refreshMentions();
      },
    )
    .subscribe();
  channels.push(chat);

  const audit = supabase
    .channel('home:audit_log')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'audit_log' },
      () => refreshActivity(),
    )
    .subscribe();
  channels.push(audit);

  return () => {
    for (const ch of channels) {
      void supabase.removeChannel(ch);
    }
  };
}
