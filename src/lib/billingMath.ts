import { PRICES, VAT_RATE } from './prices.ts';
import { holidayName } from './swedishHolidays.ts';

export type DogType = 'fulltime' | 'parttime-3' | 'parttime-2' | string | null;
export type DogCostLine = {
  dog_id: string; dog_name: string; dog_type: DogType;
  monthly_base: number; extra_days_count: number; extra_days_cost: number;
  boarding_nights: number; boarding_cost: number; subtotal: number;
};
export type CustomerCost = {
  customer_id: string; customer_name: string; customer_email: string; dogs: DogCostLine[];
  total_inkl_moms: number; total_excl_moms: number; vat: number;
};
export type BillingCustomer = { id: string; name: string; email: string };
export type BillingDog = { id: string; name: string; type: DogType; is_active: boolean | null };
export type BillingLink = { customer_id: string; dog_id: string; dogs: BillingDog | null };
export type BillingBooking = { dog_id: string; booking_type: string; status: string; start_date: string; end_date: string };
export type BillingPayer = { dog_id: string; customer_id: string };
export type PayerChoice = {
  dog_id: string; dog_name: string; subtotal: number;
  candidates: BillingCustomer[]; assignedCustomerId: string | null;
};
export type BillingPreview = { customers: CustomerCost[]; choices: PayerChoice[]; unmatchedBookings: number };

const DAY = 86_400_000;
const epoch = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s ? d.getTime() : NaN;
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const dateRangeForMonth = (year: number, month: number) => ({
  start: iso(Date.UTC(year, month, 1)),
  until: iso(Date.UTC(year, month + 1, 1)),
  end: iso(Date.UTC(year, month + 1, 1) - DAY),
});

// Half-open night ranges: charge by the calendar date on which the night starts.
export const billingDates = (start: string, end: string, checkoutExclusive: boolean, range?: { start: string; until: string }) => {
  const s = epoch(start);
  const e = epoch(end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return [];
  const from = range ? Math.max(s, epoch(range.start)) : s;
  const until = Math.min(e + (checkoutExclusive ? 0 : DAY), range ? epoch(range.until) : Infinity);
  // Malformed multi-year ranges are not silently expanded into a quote.
  if (!Number.isFinite(from) || !Number.isFinite(until) || until - from > 366 * DAY) return [];
  const result: string[] = [];
  for (let d = from; d < until; d += DAY) result.push(iso(d));
  return result;
};

export const isPremiumBoardingNight = (date: string) => {
  const holiday = holidayName(date);
  return new Date(epoch(date)).getUTCDay() === 0 || (holiday !== null && holiday !== 'Allhelgonaafton');
};
export const estimateBoarding = (start: string, checkout: string) => {
  const dates = billingDates(start, checkout, true);
  const redDays = dates.filter(isPremiumBoardingNight).length;
  const regularDays = dates.length - redDays;
  const redDaysCost = redDays * PRICES.boardingHoliday;
  const regularCost = regularDays * PRICES.boarding;
  return { redDays, regularDays, redDaysCost, regularCost, total: redDaysCost + regularCost };
};
const monthlyBaseFor = (type: DogType) =>
  type === 'fulltime' ? PRICES.fulltime :
  type === 'parttime-3' ? PRICES.parttime3 :
  type === 'parttime-2' ? PRICES.parttime2 : 0;

export function makeBillingPreview(
  range: { start: string; until: string }, customers: BillingCustomer[], links: BillingLink[],
  bookings: BillingBooking[], explicitPayers: BillingPayer[],
): BillingPreview {
  const customerById = new Map(customers.map(c => [c.id, c]));
  const payerByDog = new Map(explicitPayers.map(p => [p.dog_id, p.customer_id]));
  const dogs = new Map<string, { dog: BillingDog; candidateIds: Set<string> }>();
  for (const link of links) {
    if (!link.dogs || !customerById.has(link.customer_id)) continue;
    if (!dogs.has(link.dog_id)) dogs.set(link.dog_id, { dog: link.dogs, candidateIds: new Set() });
    dogs.get(link.dog_id)!.candidateIds.add(link.customer_id);
  }
  const daysByDog = new Map<string, { nights: Set<string>; extras: Set<string> }>();
  let unmatchedBookings = 0;
  for (const row of bookings) {
    if (row.status !== 'confirmed' || !['extra', 'single_day', 'boarding'].includes(row.booking_type)) continue;
    const boarding = row.booking_type === 'boarding';
    const dates = billingDates(row.start_date, row.end_date, boarding, range);
    // A boarding booking starting and ending on the same day is not an
    // overnight stay. Flag it for manual pricing rather than guess a tariff.
    if (!dogs.has(row.dog_id) || (boarding && row.end_date <= row.start_date)) {
      unmatchedBookings++;
      continue;
    }
    if (!daysByDog.has(row.dog_id)) daysByDog.set(row.dog_id, { nights: new Set(), extras: new Set() });
    const dimensions = daysByDog.get(row.dog_id)!;
    for (const date of dates) (boarding ? dimensions.nights : dimensions.extras).add(date);
  }
  const customerLines = new Map<string, DogCostLine[]>();
  const choices: PayerChoice[] = [];
  for (const [dogId, { dog, candidateIds }] of dogs) {
    const days = daysByDog.get(dogId);
    const boarding_nights = days?.nights.size ?? 0;
    const extra_days_count = days?.extras.size ?? 0;
    const monthly_base = dog.is_active === false ? 0 : monthlyBaseFor(dog.type);
    const boarding_cost = [...(days?.nights ?? [])].reduce((sum, date) =>
      sum + (isPremiumBoardingNight(date) ? PRICES.boardingHoliday : PRICES.boarding), 0);
    const extra_days_cost = extra_days_count * PRICES.singleDay;
    const subtotal = monthly_base + boarding_cost + extra_days_cost;
    if (!subtotal) continue;
    const assigned = payerByDog.get(dogId);
    const candidates = [...candidateIds].map(id => customerById.get(id)!);
    let payer = candidates.length === 1 ? candidates[0].id : null;
    if (candidates.length > 1) {
      payer = assigned && candidateIds.has(assigned) ? assigned : null;
      choices.push({ dog_id: dogId, dog_name: dog.name, subtotal, candidates, assignedCustomerId: payer });
    }
    if (!payer) continue;
    if (!customerLines.has(payer)) customerLines.set(payer, []);
    customerLines.get(payer)!.push({ dog_id: dogId, dog_name: dog.name, dog_type: dog.type,
      monthly_base, extra_days_count, extra_days_cost, boarding_nights, boarding_cost, subtotal });
  }
  return {
    choices: choices.sort((a,b) => a.dog_name.localeCompare(b.dog_name, 'sv')),
    unmatchedBookings,
    customers: [...customerLines].map(([id, dogs]) => {
      const c = customerById.get(id)!;
      const total_inkl_moms = dogs.reduce((sum, d) => sum + d.subtotal, 0);
      const total_excl_moms = total_inkl_moms / (1 + VAT_RATE);
      return { customer_id: id, customer_name: c.name, customer_email: c.email, dogs, total_inkl_moms,
        total_excl_moms, vat: total_inkl_moms - total_excl_moms };
    }).sort((a,b) => a.customer_name.localeCompare(b.customer_name, 'sv'))
  };
}
