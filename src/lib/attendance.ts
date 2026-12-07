import { supabase } from './supabase';
import { todayLocalIso } from './localDate';

export type AttendanceEntry = {
  id: string | null;          // null until first check-in
  dog_id: string | null;      // null for free-text guest entries
  dog_name: string;
  breed: string;
  owner: string;
  source: 'recurring' | 'booking' | 'manual' | 'guest';
  booking_type?: string;       // 'scheduled' | 'extra' | 'boarding' | 'single_day' | 'manual'
  checked_in_at: string | null;
  checked_out_at: string | null;
};

const toMonFirst = (jsDay: number) => (jsDay + 6) % 7;
const todayIso = () => todayLocalIso();

type AttendanceDog = { name: string; breed: string; owner: string; is_active: boolean | null };
type RecurringRow = { dog_id: string; dogs: AttendanceDog | null };
type BookingRow = RecurringRow & { booking_type: string; status: string; start_date: string; end_date: string };
const BOOKING_PRIORITY = { scheduled: 1, single_day: 2, extra: 3, boarding: 4 } as const;

export function mergeExpectedDogs(recurring: RecurringRow[], bookings: BookingRow[], date: string): Map<string, AttendanceEntry> {
  const byDog = new Map<string, AttendanceEntry>();
  const priorities = new Map<string, number>();
  const daycareCancelled = new Set(bookings.filter(row =>
    row.booking_type === 'cancelled' &&
    (row.status === 'cancelled' || row.status === 'confirmed') &&
    row.start_date === date && row.end_date === date
  ).map(row => row.dog_id));
  const add = (row: RecurringRow, source: 'recurring' | 'booking', bookingType: keyof typeof BOOKING_PRIORITY, priority: number) => {
    if (!row.dogs || row.dogs.is_active === false || (priorities.get(row.dog_id) ?? -1) >= priority) return;
    if (bookingType === 'scheduled' && daycareCancelled.has(row.dog_id)) return;
    priorities.set(row.dog_id, priority);
    byDog.set(row.dog_id, {
      id: null, dog_id: row.dog_id, dog_name: row.dogs.name, breed: row.dogs.breed, owner: row.dogs.owner,
      source, booking_type: bookingType, checked_in_at: null, checked_out_at: null,
    });
  };
  for (const row of recurring) add(row, 'recurring', 'scheduled', 0);
  for (const row of bookings) {
    if (row.status !== 'confirmed' || row.start_date > date || row.end_date < date) continue;
    const type = row.booking_type;
    if (type !== 'scheduled' && type !== 'boarding' && type !== 'single_day' && type !== 'extra') continue;
    add(row, 'booking', type, BOOKING_PRIORITY[type]);
  }
  return byDog;
}

// Returns the set of dogs that are expected today: recurring-schedule dogs
// for today's weekday plus confirmed bookings spanning today. An explicit
// same-day daycare cancellation only suppresses the regular daycare entries. Joined with existing
// dog_attendance rows so the caller sees current check-in/out timestamps.
export const getTodaysScheduledDogs = async (): Promise<AttendanceEntry[]> => {
  if (!supabase) return [];
  const date = todayIso();
  const weekday = toMonFirst(new Date().getDay());

  const [recurringRes, bookingsRes, attendanceRes] = await Promise.all([
    supabase
      .from('recurring_schedule')
      .select('dog_id, dogs(name, breed, owner, is_active)')
      .eq('weekday', weekday)
      .eq('active', true),
    supabase
      .from('bookings')
      .select('dog_id, booking_type, status, start_date, end_date, dogs(name, breed, owner, is_active)')
      .lte('start_date', date)
      .gte('end_date', date),
    supabase.from('dog_attendance').select('*').eq('date', date),
  ]);

  if (recurringRes.error || bookingsRes.error || attendanceRes.error) {
    throw new Error('Dagens lista kunde inte hämtas fullständigt.');
  }
  const byDog = mergeExpectedDogs(recurringRes.data ?? [], bookingsRes.data ?? [], date);

  type AttendanceRow = {
    id: string;
    dog_id: string | null;
    guest_name: string | null;
    guest_owner: string | null;
    checked_in_at: string | null;
    checked_out_at: string | null;
  };
  const guestEntries: AttendanceEntry[] = [];
  for (const a of (attendanceRes.data ?? []) as AttendanceRow[]) {
    if (a.dog_id) {
      const entry = byDog.get(a.dog_id);
      if (entry) {
        entry.id = a.id;
        entry.checked_in_at = a.checked_in_at;
        entry.checked_out_at = a.checked_out_at;
        continue;
      }
      // Confirmed-attendance for a dog that isn't on today's roster
      // (e.g. recurring schedule was off, or admin added manually).
      // Show it anyway so staff can still check it out.
      byDog.set(a.dog_id, {
        id: a.id,
        dog_id: a.dog_id,
        dog_name: '?',
        breed: '',
        owner: '',
        source: 'manual',
        booking_type: 'manual',
        checked_in_at: a.checked_in_at,
        checked_out_at: a.checked_out_at,
      });
      continue;
    }
    if (a.guest_name) {
      guestEntries.push({
        id: a.id,
        dog_id: null,
        dog_name: a.guest_name,
        breed: '',
        owner: a.guest_owner ?? '',
        source: 'guest',
        booking_type: 'manual',
        checked_in_at: a.checked_in_at,
        checked_out_at: a.checked_out_at,
      });
    }
  }

  return [
    ...Array.from(byDog.values()),
    ...guestEntries,
  ].sort((a, b) => a.dog_name.localeCompare(b.dog_name));
};

// Standalone register, not a portal booking or a check-in record.
export const getTodayManualBoarding = async (date = todayIso()) => {
  if (!supabase) return [];
  const { data, error } = await supabase.from('boarding_records')
    .select('id,dog_id,dog_name,start_date,end_date')
    .or('is_archived.is.null,is_archived.eq.false').lte('start_date', date).gte('end_date', date)
    .order('start_date').order('dog_name');
  if (error || !data) throw new Error('Dagens manuella pensionatsvistelser kunde inte hämtas.');
  return data;
};

// Manually add a known dog to today's roster (creates a checked-in row).
export const addDogToToday = async (dogId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Ej inloggad');
  const now = new Date().toISOString();
  const { error } = await supabase.from('dog_attendance').upsert(
    {
      dog_id: dogId,
      date: todayIso(),
      checked_in_at: now,
      checked_in_by: session.user.id,
      updated_at: now,
    },
    { onConflict: 'dog_id,date' },
  );
  if (error) throw error;
};

// Free-text guest (no dog row in DB). Checks them in immediately.
export const addGuestToToday = async (params: { name: string; owner?: string }): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Ej inloggad');
  const now = new Date().toISOString();
  const { error } = await supabase.from('dog_attendance').insert({
    dog_id: null,
    guest_name: params.name,
    guest_owner: params.owner ?? null,
    date: todayIso(),
    checked_in_at: now,
    checked_in_by: session.user.id,
    updated_at: now,
  });
  if (error) throw error;
};

// Helper for picker UI: every active dog, name-sorted.
export type DogPickerItem = { id: string; name: string; breed: string; owner: string };

export const listAllDogsForPicker = async (): Promise<DogPickerItem[]> => {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('dogs')
    .select('id, name, breed, owner, is_active')
    .eq('is_active', true)
    .order('name');
  if (error || !data) { console.error('listAllDogsForPicker', error); return []; }
  return data.map(d => ({ id: d.id, name: d.name, breed: d.breed, owner: d.owner }));
};

export const checkInDog = async (dogId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Ej inloggad');
  const now = new Date().toISOString();
  const { error } = await supabase.from('dog_attendance').upsert(
    {
      dog_id: dogId,
      date: todayIso(),
      checked_in_at: now,
      checked_in_by: session.user.id,
      updated_at: now,
    },
    { onConflict: 'dog_id,date' },
  );
  if (error) throw error;
};

// Batch check-in for multiple dogs at once (e.g. "Mark all pending as arrived").
export const checkInBulk = async (dogIds: string[]): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  if (dogIds.length === 0) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Ej inloggad');
  const now = new Date().toISOString();
  const date = todayIso();
  const rows = dogIds.map(dog_id => ({
    dog_id,
    date,
    checked_in_at: now,
    checked_in_by: session.user.id,
    updated_at: now,
  }));
  const { error } = await supabase.from('dog_attendance').upsert(rows, { onConflict: 'dog_id,date' });
  if (error) throw error;
};

export const checkOutDog = async (dogId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Ej inloggad');
  const now = new Date().toISOString();
  const { error } = await supabase.from('dog_attendance').upsert(
    {
      dog_id: dogId,
      date: todayIso(),
      checked_out_at: now,
      checked_out_by: session.user.id,
      updated_at: now,
    },
    { onConflict: 'dog_id,date' },
  );
  if (error) throw error;
};

// Undo a check-in or check-out (e.g. staff tapped wrong button).
export const undoCheckIn = async (dogId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { error } = await supabase
    .from('dog_attendance')
    .update({ checked_in_at: null, checked_in_by: null, updated_at: new Date().toISOString() })
    .eq('dog_id', dogId).eq('date', todayIso());
  if (error) throw error;
};

export const undoCheckOut = async (dogId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { error } = await supabase
    .from('dog_attendance')
    .update({ checked_out_at: null, checked_out_by: null, updated_at: new Date().toISOString() })
    .eq('dog_id', dogId).eq('date', todayIso());
  if (error) throw error;
};

// Guest / manual-entry variants — operate by the attendance row id, since
// a guest doesn't have a dogs row to key off.
export const checkOutGuest = async (entryId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { data: { session } } = await supabase.auth.getSession();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('dog_attendance')
    .update({ checked_out_at: now, checked_out_by: session?.user.id ?? null, updated_at: now })
    .eq('id', entryId);
  if (error) throw error;
};

export const undoCheckOutGuest = async (entryId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { error } = await supabase
    .from('dog_attendance')
    .update({ checked_out_at: null, checked_out_by: null, updated_at: new Date().toISOString() })
    .eq('id', entryId);
  if (error) throw error;
};

// Remove a guest entry entirely (undo manual add).
export const removeAttendanceEntry = async (entryId: string): Promise<void> => {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  const { error } = await supabase.from('dog_attendance').delete().eq('id', entryId);
  if (error) throw error;
};
