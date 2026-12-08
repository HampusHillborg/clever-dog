import { supabase } from './supabase';
import { dateRangeForMonth, makeBillingPreview, type BillingPreview } from './billingMath';
export type { CustomerCost } from './billingMath';

export const computeBillingForMonth = async (year: number, month: number, signal: AbortSignal): Promise<BillingPreview> => {
  if (!supabase) throw new Error('Ekonomi är inte anslutet till databasen.');
  const range = dateRangeForMonth(year, month);
  const [customers, links, bookings, payers] = await Promise.all([
    supabase.from('customers').select('id,name,email', { count: 'exact' }).abortSignal(signal),
    supabase.from('customer_dogs').select('customer_id,dog_id,dogs(id,name,type,is_active)', { count: 'exact' }).abortSignal(signal),
    supabase.from('bookings').select('dog_id,booking_type,status,start_date,end_date', { count: 'exact' })
      .in('booking_type', ['extra', 'boarding', 'single_day']).eq('status', 'confirmed')
      .lte('start_date', range.end).gte('end_date', range.start).abortSignal(signal),
    supabase.from('dog_billing_payers').select('dog_id,customer_id', { count: 'exact' }).abortSignal(signal),
  ]);
  if (customers.error || links.error || bookings.error || payers.error) {
    throw new Error('Fakturaunderlaget kunde inte hämtas fullständigt.');
  }
  if ([customers, links, bookings, payers].some(result => result.count !== result.data?.length)) {
    throw new Error('Fakturaunderlaget är större än den aktuella vyn kan läsa fullständigt.');
  }
  return makeBillingPreview(range, customers.data, links.data, bookings.data, payers.data);
};
export const saveBillingPayer = async (dogId: string, customerId: string, expectedPayer: string | null) => {
  if (!supabase) throw new Error('Ekonomi är inte anslutet till databasen.');
  const table = supabase.from('dog_billing_payers');
  const save = expectedPayer
    ? table.update({ customer_id: customerId }).eq('dog_id', dogId).eq('customer_id', expectedPayer)
    : table.insert({ dog_id: dogId, customer_id: customerId });
  const { data, error } = await save.select('dog_id,customer_id').single();
  if (error || data?.dog_id !== dogId || data.customer_id !== customerId) throw new Error('Betalaren kunde inte sparas.');
};
