import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CURRENT_VISIT_ADDRESS } from '../src/lib/facility.ts';
import { PRICES } from '../src/lib/prices.ts';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('each customer language has one facility, with no second-site promotion', () => {
  for (const locale of ['sv','en','pl']) {
    const {translation} = JSON.parse(read(`src/i18n/locales/${locale}.json`));
    assert.ok(translation.facility.description.includes('Staffanstorp'));
    assert.equal(translation.locationSelector,undefined);
    assert.doesNotMatch(JSON.stringify(translation),/Videdal|two locations|två platser|dwie lokalizacje/i);
    assert.ok(translation.moveBanner.message.includes('Johan Anders'));
  }
});
test('retired second-site artifacts do not replace the live unified enquiry form', () => {
  assert.equal(existsSync(new URL('../netlify/functions/webhook-handler.cjs',import.meta.url)),false);
  assert.match(read('public/booking-intake-notice.html'),/clever-dog-bokningsnotis/);
  assert.doesNotMatch(read('netlify/email-templates/booking.txt'),/\{\{(?:#if )?location\}\}/i);
  assert.doesNotMatch(read('netlify/email-templates/replymail.txt'),/\{\{(?:#if )?location\}\}/i);
});
test('contract templates use only the current address and prices are preserved', () => {
  assert.equal(CURRENT_VISIT_ADDRESS,'Malmövägen 7, Staffanstorp');
  assert.equal((read('src/components/AdminPage.tsx').match(/\$\{CURRENT_VISIT_ADDRESS\}/g)||[]).length,3);
  assert.deepEqual([PRICES.fulltime,PRICES.parttime3,PRICES.parttime2,PRICES.singleDay,PRICES.boarding,PRICES.boardingHoliday],
    [3700,3100,2800,350,400,800]);
});
