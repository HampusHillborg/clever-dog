import { useEffect, useState } from 'react';
import { todayLocalIso } from '../../lib/localDate';
import { supabase } from '../../lib/supabase';

const DAYCARE_WEB_TYPES = ['daycare', 'partTime', 'parttime', 'part_time'];
const BOOKING_WEB_TYPES = ['boarding', 'singleDay', 'singleday', 'single_day'];
const ACTIVE_WEB_STATUSES = ['new', 'reviewed'];

export type RequestSection = 'daycare' | 'boarding' | 'other';
export function webRequestSection(serviceType: string): RequestSection {
  if (DAYCARE_WEB_TYPES.includes(serviceType)) return 'daycare';
  if (BOOKING_WEB_TYPES.includes(serviceType)) return 'boarding';
  return 'other';
}

export type AdminBadges = {
  pendingBookings: number;
  unreadMessages: number;
  requests: (Record<RequestSection, number | null> & { portal: number | null }) | null;
  attendance: { here: number; left: number } | null;
  nextMeeting: { date: string; time: string; dog_name: string | null } | null;
};

const INITIAL_COUNTS: AdminBadges = { pendingBookings: 0, unreadMessages: 0, requests: null, attendance: null, nextMeeting: null };
const POLL_INTERVAL = 30_000;

type BadgeOptions = { overview?: boolean; manager?: boolean; refreshKey?: string };
export function useAdminBadges(enabled: boolean, { overview = false, manager = false, refreshKey = '' }: BadgeOptions = {}): AdminBadges {
  const [counts, setCounts] = useState<AdminBadges>(INITIAL_COUNTS);

  useEffect(() => {
    const db = supabase;
    if (!enabled || !db) return;
    let cancelled = false;
    let inFlight = false;
    const fetch = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const baseWebQuery = () => db.from('applications').select('id', { count: 'exact', head: true }).in('status', ACTIVE_WEB_STATUSES);
        const date = todayLocalIso();
        const time = new Date().toTimeString().slice(0, 8);
        const attendanceQuery = () => db.from('dog_attendance').select('id', { count: 'exact', head: true }).eq('date', date).not('checked_in_at', 'is', null);
        const [portal, messages, daycare, boarding, other, here, left, meeting] = await Promise.all([
          !overview || manager ? db.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending') : null,
          db.from('messages').select('id', { count: 'exact', head: true }).eq('sender_role', 'customer').eq('is_read', false),
          overview && manager ? baseWebQuery().in('service_type', DAYCARE_WEB_TYPES) : null,
          overview && manager ? baseWebQuery().in('service_type', BOOKING_WEB_TYPES) : null,
          overview && manager ? baseWebQuery().not('service_type', 'in', `(${[...DAYCARE_WEB_TYPES, ...BOOKING_WEB_TYPES].join(',')})`) : null,
          overview ? attendanceQuery().is('checked_out_at', null) : null,
          overview ? attendanceQuery().not('checked_out_at', 'is', null) : null,
          overview && manager ? db.from('meetings').select('date,time,dog_name')
            .or(`date.gt.${date},and(date.eq.${date},time.gte.${time})`)
            .order('date', { ascending: true }).order('time', { ascending: true }).limit(1).maybeSingle() : null,
        ]);

        if (cancelled) return;
        const count = (result: { count: number | null; error: unknown } | null) => result && !result.error ? result.count : null;
        const nHere = count(here);
        const nLeft = count(left);
        setCounts({
          pendingBookings: count(portal) ?? 0,
          unreadMessages: count(messages) ?? 0,
          requests: overview && manager ? { daycare: count(daycare), boarding: count(boarding), other: count(other), portal: count(portal) } : null,
          attendance: nHere !== null && nLeft !== null ? { here: nHere, left: nLeft } : null,
          nextMeeting: meeting && !meeting.error ? meeting.data : null,
        });
      } catch {
        if (!cancelled) setCounts(INITIAL_COUNTS);
      } finally {
        inFlight = false;
      }
    };

    void fetch();
    const handle = window.setInterval(fetch, POLL_INTERVAL);
    window.addEventListener('focus', fetch);
    return () => {
      cancelled = true;
      window.clearInterval(handle);
      window.removeEventListener('focus', fetch);
    };
  }, [enabled, overview, manager, refreshKey]);

  return enabled ? counts : INITIAL_COUNTS;
}
