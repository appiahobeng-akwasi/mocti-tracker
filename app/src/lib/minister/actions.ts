import { supabase } from '../supabase';
import { notifyMinisterBooking } from '../proposals';

async function logEvent(bookingId: string, actorId: string, action: string, detail: string | null) {
  // RLS allows managers to insert; non-managers never call these helpers.
  await supabase.from('minister_booking_events').insert({
    booking_id: bookingId, actor_id: actorId, action, detail,
  });
}

export async function approveBooking(id: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'approved', decided_by: actorId, decided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'approved', null);
  void notifyMinisterBooking(id, 'decided');
}

export async function declineBooking(id: string, actorId: string, note: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'declined', decided_by: actorId, decided_at: new Date().toISOString(), decision_note: note || null })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'declined', note || null);
  void notifyMinisterBooking(id, 'decided');
}

export async function cancelBooking(id: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ status: 'cancelled', decided_by: actorId, decided_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'cancelled', null);
  void notifyMinisterBooking(id, 'decided');
}

export async function rescheduleBooking(id: string, actorId: string, startIso: string, endIso: string, oldLabel: string, newLabel: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ start_at: startIso, end_at: endIso })
    .eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'rescheduled', `${oldLabel} → ${newLabel}`);
  void notifyMinisterBooking(id, 'rescheduled');
}

export async function changeBooking(
  id: string, actorId: string,
  fields: { purpose?: string; engagement_type?: string | null; confidential?: boolean; location?: string | null },
  detail: string,
) {
  const { error } = await supabase.from('minister_bookings').update(fields).eq('id', id);
  if (error) throw error;
  await logEvent(id, actorId, 'changed', detail);
  void notifyMinisterBooking(id, 'changed');
}
