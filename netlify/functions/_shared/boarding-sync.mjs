const DAY = /^20\d\d-\d\d-\d\d$/;
export const MAX_LINKS = 20;
export const CALENDAR_ID = /^[a-z0-9._-]{10,128}@group\.calendar\.google\.com$/i;
const EVENT_ID = /^[a-z0-9_-]{8,1024}$/i;
export const exactDay = value => {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const time = Date.parse(value + 'T12:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value;
};
export function shiftDay(day, count) {
  if (!exactDay(day) || !Number.isInteger(count)) return null;
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0,10);
}
const dates = (start, checkout) => exactDay(start) && exactDay(checkout) && start <= checkout ? {start,checkout} : null;
const equal = (left, right) => left?.start === right?.start && left?.checkout === right?.checkout;
export function googleDates(event, expectedId) {
  if (!event || event.id !== expectedId || event.status !== 'confirmed' || !event.etag ||
      (event.eventType && event.eventType !== 'default') || event.recurringEventId || event.recurrence?.length ||
      event.transparency === 'transparent' || event.attendees?.length ||
      event.attendeesOmitted || event.organizer?.self !== true || event.start?.dateTime || event.end?.dateTime ||
      !/^bokat hundpensionat\b/i.test(event.summary ?? '')) return null;
  return dates(event.start?.date, shiftDay(event.end?.date, -1));
}
export function stockholmToday(now = new Date()) {
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}

export function acceptableFutureStay(stay,today) {
  return !!stay && exactDay(today) && stay.start >= today && stay.start <= shiftDay(today,366) && stay.checkout <= shiftDay(stay.start,90);
}

export function planPair(link, record, event, today) {
  if (!CALENDAR_ID.test(link.calendar_id) || !EVENT_ID.test(link.google_event_id) ||
      !link.enabled || !record || record.id !== link.boarding_record_id || record.is_archived) return { action:'review', reason:'unavailable_record' };
  const last = dates(link.last_start_date, link.last_checkout_date);
  const local = dates(record.start_date, record.end_date);
  const google = googleDates(event,link.google_event_id);
  if (!last || !local || !google) return { action:'review', reason:'unsupported_event_or_dates' };
  if(today && (![last,local,google].every(stay=>acceptableFutureStay(stay,today)))) return {action:'review',reason:'outside_future_window'};
  if (equal(local,google)) return equal(local,last) ? {action:'none'} : {action:'ack', next:local};
  if (equal(google,last)) return {action:'to_google', next:local, etag:event.etag};
  if (equal(local,last)) return {action:'to_admin', next:google};
  return { action:'review', reason:'different_edits_on_both_sides' };
}

// All durable updates belong to a reviewed link. Dry runs acquire no data-write lock
// and never write dates, statuses, snapshots, or calendar events.
export async function syncPair(link, ports, apply = false, today) {
  const [record,event] = await Promise.all([ports.getRecord(link.boarding_record_id),ports.getEvent(link.google_event_id)]);
  const result = planPair(link,record,event,today);
  if (!apply || result.action === 'review' || result.action === 'none') return result.action;
  if (result.action === 'to_google') {
    // Recheck local vs first snapshot just before external write.
    if (!await ports.adminStillMatches(link, record)) return 'retry';
    if (!await ports.updateEvent(link.google_event_id,result.next,result.etag)) return 'retry';
  }
  const done = await ports.ack(link,record,result.next,result.action === 'to_admin');
  return done ? result.action : 'retry';
}
