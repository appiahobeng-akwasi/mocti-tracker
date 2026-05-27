import { supabase } from '../../lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';

/*
  Sets up the 3 Realtime subscriptions for the home page:
    minister_bookings — pings refreshBookings on insert OR update
    chat_messages     — pings refreshMentions on insert (only if it
                        @-mentions us)
    audit_log         — pings refreshActivity on insert

  Returns a teardown function. Caller owns lifecycle (mount → setup,
  unmount → tearDown).
*/
export function subscribeHomeRealtime({
  userId,
  refreshBookings,
  refreshMentions,
  refreshActivity,
}: {
  userId: string;
  refreshBookings: () => void;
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
