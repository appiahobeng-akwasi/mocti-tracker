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

export async function mergeBooking(absorbedId: string, canonicalId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ merged_into: canonicalId, status: 'merged' }).eq('id', absorbedId);
  if (error) throw error;
  await logEvent(absorbedId, actorId, 'merged', `Merged into ${canonicalId}`);
  await logEvent(canonicalId, actorId, 'merged', `Absorbed ${absorbedId}`);
  void notifyMinisterBooking(absorbedId, 'merged');
}

export async function unmergeBooking(absorbedId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings')
    .update({ merged_into: null, status: 'approved' }).eq('id', absorbedId);
  if (error) throw error;
  await logEvent(absorbedId, actorId, 'changed', 'Un-merged');
}

export async function createBlock(label: string, startIso: string, endIso: string, bookingIds: string[], actorId: string) {
  const { data, error } = await supabase.from('minister_blocks')
    .insert({ label, start_at: startIso, end_at: endIso, created_by: actorId }).select('id').single();
  if (error) throw error;
  const blockId = data.id as string;
  const { error: upErr } = await supabase.from('minister_bookings').update({ block_id: blockId }).in('id', bookingIds);
  if (upErr) throw upErr;
  for (const id of bookingIds) await logEvent(id, actorId, 'blocked', `Added to block "${label}"`);
  return blockId;
}

export async function unblock(bookingId: string, actorId: string) {
  const { error } = await supabase.from('minister_bookings').update({ block_id: null }).eq('id', bookingId);
  if (error) throw error;
  await logEvent(bookingId, actorId, 'changed', 'Removed from block');
}
