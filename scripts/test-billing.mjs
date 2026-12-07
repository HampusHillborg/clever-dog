import assert from 'node:assert/strict';
import test from 'node:test';
import { billingDates, dateRangeForMonth, estimateBoarding, makeBillingPreview } from '../src/lib/billingMath.ts';

const id = 'dog';
const ada = {id:'a',name:'Ada',email:'ada@example.invalid'};
const kim = {id:'k',name:'Kim',email:'kim@example.invalid'};
const customers = [ada,kim];
const dog = {id,name:'Testhund',type:'fulltime',is_active:true};
const link = (c) => ({customer_id:c.id,dog_id:id,dogs:dog});
const stay = (start_date,end_date,booking_type='boarding',status='confirmed') =>
  ({dog_id:id,booking_type,status,start_date,end_date});

test('pensionat bills nights, other day services keep same-day dates', () => {
  assert.deepEqual(billingDates('2026-12-18','2026-12-20',true),['2026-12-18','2026-12-19']);
  assert.deepEqual(billingDates('2026-12-18','2026-12-18',false),['2026-12-18']);
  assert.deepEqual(billingDates('2026-12-18','2026-12-18',true),[]);
  assert.deepEqual(billingDates('2026-02-29','2026-03-01',true),[]);
});
test('December into January: bill each night start month, no Jan 2 pickup, premium per night', () => {
  const b = stay('2026-12-30','2027-01-02');
  const dec = makeBillingPreview(dateRangeForMonth(2026,11),customers,[link(ada)],[b],[]);
  const jan = makeBillingPreview(dateRangeForMonth(2027,0),customers,[link(ada)],[b],[]);
  assert.deepEqual(dec.customers[0].dogs.map(d=>[d.boarding_nights,d.boarding_cost]),[[2,1200]]);
  assert.deepEqual(jan.customers[0].dogs.map(d=>[d.boarding_nights,d.boarding_cost]),[[1,800]]);
  assert.equal(estimateBoarding('2026-12-20','2026-12-21').total,800);
  assert.equal(estimateBoarding('2026-12-24','2026-12-25').total,800);
  assert.equal(estimateBoarding('2026-12-26','2026-12-27').total,800);
});
test('co-owner billing is excluded until explicitly resolved, then only one billed', () => {
  const range = dateRangeForMonth(2026,11);
  const links=[link(ada),link(kim)];
  const booking = stay('2026-12-18','2026-12-20');
  const pending = makeBillingPreview(range,customers,links,[booking],[]);
  assert.equal(pending.customers.length,0);
  assert.equal(pending.choices[0].subtotal,4500);
  const resolved = makeBillingPreview(range,customers,links,[booking,booking],[{dog_id:id,customer_id:kim.id}]);
  assert.deepEqual(resolved.customers.map(c=>[c.customer_id,c.total_inkl_moms]),[['k',4500]]);
  const invalid = makeBillingPreview(range,customers,links,[booking],[{dog_id:id,customer_id:'not-linked'}]);
  assert.equal(invalid.customers.length,0);
});
test('checkout-only month, cancellations, unlinked bookings and day-only pensionat', () => {
  const range = dateRangeForMonth(2027,0);
  const data = [
    stay('2026-12-30','2027-01-01'), stay('2027-01-02','2027-01-09','boarding','cancelled'),
    stay('2027-01-03','2027-01-03','boarding'), stay('2027-01-05','2027-01-05','extra'),
    {...stay('2027-01-03','2027-01-04'),dog_id:'not-linked'}
  ];
  const preview=makeBillingPreview(range,customers,[link(ada)],data,[]);
  assert.equal(preview.unmatchedBookings,2);
  assert.equal(preview.customers[0].dogs[0].boarding_nights,0);
  assert.equal(preview.customers[0].dogs[0].extra_days_count,1);
});
