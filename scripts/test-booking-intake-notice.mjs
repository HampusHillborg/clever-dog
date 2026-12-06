import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBookingIntakeNotice, sendBookingIntakeNotice } from '../src/lib/bookingIntakeNotice.ts';

const sample = { inquiryType: 'boarding', dogName: '  Test-Hund ', startDate: '2027-01-03', endDate: '2027-01-05' };

test('only allowlisted fields appear, and they match the deployed HTML form', () => {
  const body = buildBookingIntakeNotice({ ...sample, owner_email: 'private@example.test', personnummer: 'sensitive', note: 'private' });
  assert.deepEqual(Object.fromEntries(body), {
    'form-name': 'clever-dog-bokningsnotis', 'bot-field': '', tjanst: 'Hundpensionat',
    status: 'Förfrågan, inte bekräftad', hund: 'Test-Hund', startdatum: '2027-01-03', slutdatum: '2027-01-05',
  });
  const html = readFileSync(new URL('../public/booking-intake-notice.html', import.meta.url), 'utf8');
  assert.match(html, /data-netlify="true"/);
  assert.match(html, /netlify-honeypot="bot-field"/);
  assert.deepEqual(new Set([...html.matchAll(/<input[^>]+name="([^"]+)"/g)].map((match) => match[1])), new Set(body.keys()));
});

test('general questions are ignored; invalid values are omitted', () => {
  assert.equal(buildBookingIntakeNotice({ ...sample, inquiryType: 'question' }), null);
  const body = buildBookingIntakeNotice({ ...sample, dogName: 'person@example.test', startDate: '2027-02-31', endDate: '' });
  for (const field of ['hund', 'startdatum', 'slutdatum']) assert.equal(body.has(field), false);
  assert.equal(buildBookingIntakeNotice({ ...sample, inquiryType: 'partTime' }).get('slutdatum'), null);
  assert.equal(buildBookingIntakeNotice({ ...sample, endDate: '2027-01-02' }).get('slutdatum'), null);
});

test('submits to the same-origin form and reports rejected delivery attempts', async () => {
  let calls = 0;
  await sendBookingIntakeNotice(sample, async (url, options) => {
    calls++;
    assert.equal(url, '/booking-intake-notice.html');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(new URLSearchParams(options.body).get('hund'), 'Test-Hund');
    return new Response(null, { status: 204 });
  });
  await sendBookingIntakeNotice({ ...sample, inquiryType: 'question' }, async () => { calls++; });
  assert.equal(calls, 1);
  await assert.rejects(sendBookingIntakeNotice(sample, async () => new Response(null, { status: 429 })));
});

test('the website keeps the company and receipt templates and the notice defaults off', () => {
  const source = readFileSync(new URL('../src/components/BookingForm.tsx', import.meta.url), 'utf8');
  assert.match(source, /emailStaff: \(\) => emailjs\.send\([\s\S]*?VITE_EMAILJS_BOOKING_TEMPLATE_ID/);
  assert.match(source, /emailReceipt: \(\) => emailjs\.send\([\s\S]*?VITE_EMAILJS_AUTOREPLY_TEMPLATE_ID/);
  assert.match(source, /notify: import\.meta\.env\.VITE_BOOKING_INTAKE_NOTICE === 'true'[\s\S]*?: undefined/);
});
