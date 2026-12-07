import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shiftPlanningDate, planningWeekDates, planningWeekNumber,
  formatPlanningDate, assignPlanningDog, copyPlanningAssignments,
} from '../src/lib/planning.ts';

test('date navigation keeps local calendar dates across DST and year boundaries', () => {
  assert.equal(shiftPlanningDate('2027-03-29', -1), '2027-03-28');
  assert.equal(shiftPlanningDate('2027-03-28', -1), '2027-03-27');
  assert.equal(shiftPlanningDate('2027-01-01', -1), '2026-12-31');
  assert.equal(shiftPlanningDate('2027-01-31', 1), '2027-02-01');
  assert.deepEqual(planningWeekDates('2027-01-01'), [
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
    '2027-01-01', '2027-01-02', '2027-01-03',
  ]);
  assert.equal(planningWeekNumber('2027-01-01'), 53);
  assert.equal(planningWeekNumber('2027-01-04'), 1);
  assert.match(formatPlanningDate('2027-01-01', { weekday: 'long' }), /fredag/);
});

test('moving a dog removes old occurrences including same-box drops', () => {
  const cages = [{ id: 'one', dogs: ['A', 'B'] }, { id: 'two', dogs: ['A'] }, { id: 'three' }];
  const moved = assignPlanningDog(cages, 'two', 'A');
  assert.deepEqual(moved.map(cage => cage.dogs), [['B'], ['A'], []]);
  assert.deepEqual(assignPlanningDog(moved, 'two', 'A'), moved);
  assert.equal(assignPlanningDog(cages, 'none', 'A'), cages);
  assert.deepEqual(cages[0].dogs, ['A', 'B']);
});

test('copy produces independent lists and leaves excluded boarding dogs behind', () => {
  const cages = [{ id: 'one', dogs: ['Daycare', 'Boarding'] }, { id: 'two' }];
  const copied = copyPlanningAssignments(cages, new Set(['Boarding']));
  assert.deepEqual(copied.map(cage => cage.dogs), [['Daycare'], []]);
  assert.deepEqual(cages[0].dogs, ['Daycare', 'Boarding']);
  assert.deepEqual(copyPlanningAssignments(cages, new Set())[0].dogs, ['Daycare', 'Boarding']);
});
