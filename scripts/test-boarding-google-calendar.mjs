import assert from 'node:assert/strict';
import { test } from 'node:test';
import { googleBoardingCalendarUrls } from '../src/lib/boardingGoogleCalendar.ts';

test('constructs the fixed Google view for a dedicated calendar in Stockholm time', () => {
  const id = 'non-secret-calendar-id@group.calendar.google.com';
  const url = new URL(googleBoardingCalendarUrls(id).embed);
  assert.equal(url.origin, 'https://calendar.google.com');
  assert.equal(url.pathname, '/calendar/embed');
  assert.equal(url.searchParams.get('src'), id);
  assert.equal(url.searchParams.get('ctz'), 'Europe/Stockholm');
});
test('does not accept an URL, personal calendar, token or unexpected host', () => {
  for (const value of [undefined, 'private@gmail.com', 'https://calendar.google.com/secret.ics', 'id@other.invalid', 'x@y@group.calendar.google.com', 'calendar-name@group.calendar.google.com?fake=true'])
    assert.equal(googleBoardingCalendarUrls(value), null);
});
test('overlays two dedicated calendars without leaking rejected IDs or duplicating calendars', () => {
  const boarding = 'non-secret-boarding-id@group.calendar.google.com';
  const daycare = 'non-secret-daycare-id@group.calendar.google.com';
  const url = new URL(googleBoardingCalendarUrls(boarding, 'private@gmail.com', ' ' + daycare + ' ', boarding).embed);
  assert.deepEqual(url.searchParams.getAll('src'), [boarding, daycare]);
  assert.deepEqual(new URL(googleBoardingCalendarUrls(undefined, daycare).embed).searchParams.getAll('src'), [daycare]);
});
