import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';

const { JSDOM } = await import(process.env.ADMIN_JSDOM_MODULE
  ? pathToFileURL(process.env.ADMIN_JSDOM_MODULE).href : 'jsdom');

const fixture = await build({
  stdin: {
    contents: `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { onAuthStateChange } from './src/lib/auth';
      import EconomyTab from './src/components/admin/EconomyTab';
      window.subscribeFixture = onAuthStateChange;
      createRoot(document.querySelector('#root')).render(React.createElement(EconomyTab));
    `, resolveDir: process.cwd(), loader: 'tsx',
  },
  bundle: true, write: false, format: 'iife', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'admin-loading-fixture',
    setup(builder) {
      builder.onResolve({ filter: /^(\.\/supabase|\.\.\/\.\.\/lib\/billing)$/ },
        a => ({ path: a.path, namespace: 'fixture' }));
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({
        contents: a.path === './supabase'
          ? 'export const supabase = window.supabaseFixture'
          : 'export const computeBillingForMonth = (...args) => window.billingFixture(...args); export const saveBillingPayer = () => Promise.reject(new Error("not used"));',
      }));
    },
  }],
});
const { window } = new JSDOM('<div id="root"></div>', { runScripts: 'outside-only' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(assertion) {
  let error;
  for (let i=0; i<40; i++) {
    try { assertion(); return; } catch (e) { error=e; }
    await pause(10);
  }
  throw error;
}
try {
  let emit, locked = false, callsInsideLock = 0, unsubscribed = 0;
  let getRole = async () => ({ data: { role:'admin', email:'fixture@example.invalid' } });
  const session = { user: { id:'fixture', email:'fixture@example.invalid' } };
  window.supabaseFixture = {
    auth: {
      onAuthStateChange(callback) {
        emit = (event, next) => {
          locked=true;
          const returned=callback(event,next);
          locked=false;
          assert.equal(returned,undefined,'Auth notifications must not await a nested client call');
        };
        return { data: { subscription: { unsubscribe: () => { unsubscribed++; } } } };
      },
      async getSession() {
        if (locked) { callsInsideLock++; return new Promise(() => {}); }
        return { data: { session } };
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ single: () => getRole() }) }) }),
  };
  const timer = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => timer(fn, ms === 12_000 ? 60 : ms, ...args);
  let billingCalls=0, timedOutSignal, resolveSlow;
  window.billingFixture = (_y,_m,signal) => {
    billingCalls++;
    if (billingCalls>1) return Promise.resolve({ customers: [], choices: [], unmatchedBookings: 0 });
    timedOutSignal=signal;
    return new Promise(resolve => { resolveSlow=resolve; });
  };
  window.eval(fixture.outputFiles[0].text);

  const observed=[];
  const sub=window.subscribeFixture(user => observed.push(user?.role ?? null));
  emit('SIGNED_IN',session);
  await until(() => assert.deepEqual(observed,['admin']));
  assert.equal(callsInsideLock,0);
  let resolveRole;
  getRole=() => new Promise(resolve => { resolveRole=resolve; });
  emit('TOKEN_REFRESHED',session);
  await until(() => assert.equal(typeof resolveRole,'function'));
  emit('SIGNED_OUT',null);
  await until(() => assert.deepEqual(observed,['admin',null]));
  resolveRole({ data: { role:'admin', email:'fixture@example.invalid' } });
  await pause(20);
  assert.deepEqual(observed,['admin',null],'An older role lookup cannot restore a signed-out view');
  sub.data.subscription.unsubscribe();
  assert.equal(unsubscribed,1);
  emit('SIGNED_IN', session);
  await pause(20);
  assert.deepEqual(observed,['admin',null]);

  await until(() => assert.match(window.document.querySelector('[role=alert]')?.textContent ?? '', /svarade inte i tid/));
  assert.equal(timedOutSignal.aborted,true);
  assert.doesNotMatch(window.document.body.textContent,/Beräknar…|Beräknat inkl moms/);
  window.document.querySelector('[role=alert] button').click();
  await until(() => assert.match(window.document.body.textContent,/Inga beräknade belopp i underlaget/));
  resolveSlow({ customers: [], choices: [], unmatchedBookings: 99 });
  await pause(20);
  assert.doesNotMatch(window.document.body.textContent,/99 bokningar/);
  assert.equal(billingCalls,2);
  console.log('Admin auth lock, sign-out ordering, economy timeout, abort, retry and stale result passed.');
} finally {
  window.close();
}
