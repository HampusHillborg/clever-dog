import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/deepLinks.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
let launchUrl;
let liveListener;
let removed = 0;
const navigations = [];
const reloads = [];
const storage = new Map();
const exports = {};
const App = {
  addListener: async (_event, callback) => {
    liveListener = callback;
    return { remove: async () => { removed++; } };
  },
  getLaunchUrl: async () => launchUrl ? { url: launchUrl } : undefined,
};
runInNewContext(outputText, {
  URL,
  exports,
  require: (id) => ({ '@capacitor/app': { App }, './platform': { isNativeApp: () => true } })[id],
  window: {
    sessionStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    location: { pathname: '/', search: '', hash: '', replace: (target) => reloads.push(target) },
  },
});
const { nativeRoute, initDeepLinks } = exports;
const invite = 'cleverdog://login/accept-invite#access_token=demo&refresh_token=demo';
assert.equal(nativeRoute(invite)?.path, '/login/accept-invite#access_token=demo&refresh_token=demo');
assert.equal(nativeRoute('cleverdog://kund')?.path, '/kund');
assert.equal(nativeRoute('cleverdog:///kund/hund/demo-123?tab=album#ignored')?.path, '/kund/hund/demo-123?tab=album');
assert.equal(nativeRoute('cleverdog://admin'), null);
assert.equal(nativeRoute('https://cleverdog.se/kund'), null);
assert.equal(nativeRoute('cleverdog://other@kund'), null);
assert.equal(nativeRoute('not a url'), null);

const drain = () => new Promise((resolve) => setImmediate(resolve));
launchUrl = invite;
const stop = initDeepLinks((route) => navigations.push(route));
await drain();
assert.equal(reloads.length, 1);
stop();
const stopAfterReload = initDeepLinks((route) => navigations.push(route));
await drain();
assert.equal(reloads.length, 1, 'a one-time launch callback must not replay upon WebView reload');
assert.equal(removed, 1);
liveListener({ url: 'cleverdog://kund?tab=messages' });
assert.deepEqual(navigations, ['/kund?tab=messages']);
stopAfterReload();
liveListener({ url: 'cleverdog://kund' });
assert.equal(navigations.length, 1, 'disposed bridges must not navigate');
console.log('Mobile route parsing, cold launch, reload and listener cleanup passed');
