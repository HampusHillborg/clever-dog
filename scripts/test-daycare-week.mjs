import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMissingLocalRows, countByWeekday, importWeekRows, normalizeDays, rowStatus, weekOverviewText } from '../src/lib/daycareWeek.ts';

const seq = () => { let i=0; return () => 'draft-' + ++i; };
test('imports full-time proposals but never invents part-time days', () => {
  const { rows, problems } = importWeekRows('\uFEFFHund;Plats\r\nHund A;Heltid\r\nHund B\tDeltid\r\nHund C;2', [], seq());
  assert.deepEqual(problems, []);
  assert.deepEqual(rows.map(r => [r.plan, r.days]), [
    ['fulltime',[0,1,2,3,4]], ['parttime',[]], ['parttime-2',[]],
  ]);
  assert.deepEqual(countByWeekday(rows), [1,1,1,1,1]);
  assert.equal(rowStatus(rows[1]), 'Saknar dagar');
});
test('preserves imported drafts, flags malformed rows and handles duplicate names', () => {
  const first = importWeekRows('Voff;Heltid', [], seq()).rows;
  const r = importWeekRows(' voff ;Deltid\nFEL;okänd\nNästa;3', first, seq());
  assert.equal(r.duplicates,1);
  assert.deepEqual(r.problems,[2]);
  assert.deepEqual(first[0].days,[0,1,2,3,4]);
  assert.equal(r.rows[0].plan, 'parttime-3');
});
test('counts chosen days and distinguishes incomplete and overplanned weeks', () => {
  const [r] = importWeekRows('Test;2', [], seq()).rows;
  assert.deepEqual(normalizeDays([4,1,1,-1,7,2.5]), [1,4]);
  assert.equal(rowStatus({...r, days:[0]}),'1 dag kvar');
  assert.equal(rowStatus({...r, days:[0,1]}),'Planerad');
  assert.equal(rowStatus({...r, days:[0,1,2]}),'1 dag för många');
  assert.deepEqual(countByWeekday([{...r,days:[1,3]}]),[0,1,0,1,0]);
});

test('copies table with totals and neutralizes spreadsheet formulas in names', () => {
  const text = weekOverviewText([{id:'fake', name:'=1+1', plan:'parttime-2', days:[2,3]}]);
  assert.match(text, /^'=1\+1\tDeltid 2 dagar/m);
  assert.match(text, /Planerade hundar per dag\t\t0\t0\t1\t1\t0/);
});

test('recovering a local draft never overrides existing name, ID, or linked dog', () => {
  const shared = [{ id: 'one', name: 'Koda', dogId: 'dog', plan: 'fulltime', days: [0] }];
  const local = [
    { ...shared[0], days: [1] },
    { ...shared[0], id: 'two', name: 'Other' },
    { id: 'one', name: 'Changed', plan: 'parttime', days: [] },
    { id: 'three', name: ' KODA ', plan: 'parttime', days: [] },
    { id: 'four', name: 'Tage', plan: 'parttime', days: [] },
  ];
  assert.deepEqual(addMissingLocalRows(shared, local), [shared[0], local[4]]);
});
