import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptableFutureStay, planPair, shiftDay, stockholmToday, syncPair } from '../netlify/functions/_shared/boarding-sync.mjs';

const link = {boarding_record_id:'local-id',google_event_id:'paired-event-id',calendar_id:'dedicated-calendar@group.calendar.google.com',
  last_start_date:'2027-01-04',last_checkout_date:'2027-01-06',enabled:true};
const record = { id:link.boarding_record_id,start_date:'2027-01-04',end_date:'2027-01-06',is_archived:false };
const event = {id:link.google_event_id,etag:'"known-etag"',summary:'Bokat hundpensionat – syntetiskt test',organizer:{self:true},
  status:'confirmed',start:{date:'2027-01-04'},end:{date:'2027-01-07'}};

test('converts inclusive pickup to exclusive Google dates and handles leap days',()=>{
  assert.equal(shiftDay('2027-01-06',1),'2027-01-07');
  assert.equal(shiftDay('2027-01-01',-1),'2026-12-31');
  assert.equal(shiftDay('2028-02-28',1),'2028-02-29');
  assert.equal(shiftDay('2027-02-29',1),null);
  assert.equal(planPair(link,record,event).action,'none');
});
test('plans dates in both directions and only advances a mutually agreed change',()=>{
  const admin={...record,end_date:'2027-01-08'};
  const google={...event,end:{date:'2027-01-09'}};
  assert.deepEqual(planPair(link,admin,event), {action:'to_google',next:{start:'2027-01-04',checkout:'2027-01-08'},etag:'"known-etag"'});
  assert.deepEqual(planPair(link,record,google), {action:'to_admin',next:{start:'2027-01-04',checkout:'2027-01-08'}});
  assert.equal(planPair(link,admin,google).action,'ack');
  assert.equal(planPair(link,{...admin,end_date:'2027-01-10'},google).reason,'different_edits_on_both_sides');
});
test('never touches inquiries, cancellations, guests, other organizer copies, recurring events or disabled links',()=>{
  for (const patch of [
    {transparency:'transparent'},{summary:'Bokningsförfrågan – test'},{status:'cancelled'},{attendees:[{}]},
    {attendeesOmitted:true},{organizer:{self:false}},{recurrence:['RRULE:FREQ=DAILY']},{recurringEventId:'another-id'},
    {start:{dateTime:'2027-01-04T07:00:00+01:00'}},{id:'a-different-event'},{etag:undefined},
  ]) assert.equal(planPair(link,record,{...event,...patch}).action,'review');
  assert.equal(planPair({...link,enabled:false},record,event).action,'review');
  assert.equal(planPair(link,{...record,is_archived:true},event).action,'review');
  assert.equal(planPair(link,record,null).action,'review');
});
test('dry run has no side effects; live updates pass expected ETag and local snapshot',async()=>{
  const calls=[];
  const local={...record,end_date:'2027-01-08'};
  const ports={
    getRecord:async()=>local, getEvent:async()=>event,
    adminStillMatches:async(l,r)=>{calls.push(['check',l,r]);return true;},
    updateEvent:async(id,next,etag)=>{calls.push(['google',id,next,etag]);return true;},
    ack:async(l,r,next,change)=>{calls.push(['ack',l,r,next,change]);return true;},
  };
  assert.equal(await syncPair(link,ports),'to_google');
  assert.deepEqual(calls,[]);
  assert.equal(await syncPair(link,ports,true),'to_google');
  assert.equal(calls[1][3],event.etag);
  assert.equal(calls[2][4],false);
  calls.length=0;
  assert.equal(await syncPair(link,{...ports,getRecord:async()=>record,getEvent:async()=>({...event,end:{date:'2027-01-11'}})},true),'to_admin');
  assert.equal(calls.length,1);
  assert.equal(calls[0][4],true);
});
test('if Google conditional write rejects, do not advance baseline',async()=>{
  const local={...record,end_date:'2027-01-08'};
  const ports={
    getRecord:async()=>local,getEvent:async()=>event,
    adminStillMatches:async()=>true,updateEvent:async()=>false,
    ack:async()=>{throw new Error('must not run');},
  };
  assert.equal(await syncPair(link,ports,true),'retry');
});

test('uses the Swedish calendar day and refuses historic or overlong date changes',()=>{
  assert.equal(stockholmToday(new Date('2027-01-03T23:15:00Z')),'2027-01-04');
  assert.equal(planPair(link,record,event,'2027-01-05').reason,'outside_future_window');
  assert.equal(acceptableFutureStay({start:'2027-01-04',checkout:'2027-05-04'},'2027-01-04'),false);
});
