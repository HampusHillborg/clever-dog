import React from 'react';
import { createRoot } from 'react-dom/client';

// Browser smoke fixture. No real data, real auth, or remote network is used.
const project = 'http://fixture.invalid';
const uid = 'd471cc9a-d354-415c-9e03-cec6993ed479';
const cid = '754f1766-78a1-49f7-b98e-d2cc2213b6a2';
const dogId = 'c4991629-7ab4-45df-878b-eba1669712f9';
const token = `${btoa('{}')}.${btoa(JSON.stringify({ sub: uid, role: 'authenticated' }))}.fixture`;
localStorage.setItem('sb-fixture-auth-token', JSON.stringify({
  access_token: token, refresh_token: 'fixture', expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: uid },
}));
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='), x => x.charCodeAt(0));
const when = new Date().toISOString();
const legacy = `${project}/storage/v1/object/public/chat-images/${cid}/old.png`;
const priv = `chat-images-v2:${uid}/new.png`;
const denied = `chat-images-v2:${uid}/denied.png`;
const rows = [legacy, priv, denied].map((image_url, i) => ({
  id: `m${i}`, customer_id: cid, dog_id: dogId, sender_role: 'staff', sender_name: 'Fixture Staff',
  created_at: when, is_read: true, read_at: when, body: '', image_url,
  customers: {name: 'Fixture Owner', email: 'fixture@example.invalid'}, dogs: {name: 'Fixture Dog'},
}));
const storageCalls: string[] = [];
const uploads: string[] = [];
// The fixture is independent of realtime delivery; do not make a network
// connection to the fictitious Supabase host even for subscriptions.
window.WebSocket = class {
  readyState = 0;
  addEventListener() {}
  removeEventListener() {}
  send() {}
  close() { this.readyState = 3; }
} as unknown as typeof WebSocket;
const realFetch = window.fetch;
window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (url.origin !== project) {
    if (url.origin === location.origin) return realFetch(input, init);
    throw new Error('Unexpected non-fixture address');
  }
  const json = (data: unknown, status = 200) => Response.json(data, { status });
  const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
  if (url.pathname.startsWith('/storage/')) {
    storageCalls.push(url.pathname);
    if (!headers.get('authorization')?.startsWith('Bearer ')) return json({ message: 'No auth' }, 401);
    if (init?.method === 'POST') { uploads.push(url.pathname); return json({ Id: 'upload', Key: 'fixture' }); }
    if (url.pathname.endsWith('/denied.png')) return json({ message: 'Forbidden' }, 403);
    return new Response(png, { headers: { 'content-type': url.pathname.endsWith('/old.png') ? 'application/octet-stream' : 'image/png' } });
  }
  if (url.pathname.endsWith('/rest/v1/messages')) return json(rows);
  if (url.pathname.endsWith('/rpc/current_customer_id')) return json(cid);
  if (url.pathname.endsWith('/rpc/chat_thread_customers')) return json([{chat_thread_customers: cid}]);
  if (url.pathname.endsWith('/rest/v1/customers')) return json({id: cid, name: 'Fixture Owner'});
  if (url.pathname.endsWith('/rest/v1/dogs')) return json([]);
  if (url.pathname.endsWith('/auth/v1/logout')) return new Response(null, {status: 204});
  return json([]);
};

async function until(test: () => boolean, fail: string) {
  for (let i = 0; i < 80; i++) {
    if (test()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(fail);
}
const check = (v: unknown, msg: string) => { if (!v) throw new Error(msg); };
const result = document.getElementById('result')!;
try {
  const [{ default: MessagesTab }, { default: MessagesAdminTab }, { supabase }, { uploadChatAttachment }] = await Promise.all([
    import('../../src/components/customer/MessagesTab'), import('../../src/components/admin/MessagesAdminTab'),
    import('../../src/lib/supabase'), import('../../src/lib/chatImageAttachment'),
  ]);
  createRoot(document.getElementById('root')!).render(<><section id="customer"><MessagesTab dog={{ id: dogId, name: 'Fixture Dog' } as never} /></section><section id="admin"><MessagesAdminTab /></section></>);
  const images = (area: string) => document.querySelectorAll<HTMLImageElement>(`${area} img[alt="Bifogad bild"]`);
  await until(() => images('#customer').length === 2 && [...images('#customer')].every(img => img.naturalWidth > 0), 'Customer chat did not render both allowed photos');
  const open = document.querySelector<HTMLButtonElement>('#customer button[aria-label="Öppna bifogad bild"]')!;
  open.click();
  check(document.querySelector('#customer dialog[open] [download]'), 'Full-size customer preview missing save link');
  document.querySelector<HTMLDialogElement>('#customer dialog[open]')?.close();
  await until(() => Array.from(document.querySelectorAll('#admin button')).some(b => b.textContent?.includes('Fixture Owner')), 'Admin chat thread unavailable');
  Array.from(document.querySelectorAll<HTMLButtonElement>('#admin button')).find(b => b.textContent?.includes('Fixture Owner'))!.click();
  await until(() => images('#admin').length === 2 && [...images('#admin')].every(img => img.naturalWidth > 0), 'Admin chat did not render both allowed photos');
  check(document.body.textContent?.includes('Bilden kunde inte visas. Försök igen.'), 'Denied attachment did not leave an honest retry state');
  check(storageCalls.every(path => !path.includes('/object/public/')), 'Client must never fall back to unauthenticated URLs');
  check([...images('#customer'), ...images('#admin')].every(img => img.src.startsWith('blob:')), 'Image DOM leaked a remote image URL');
  const uploaded = await uploadChatAttachment(uid, cid, new File([png], 'demo.png', {type:'image/png'}));
  const privateWrite = import.meta.env.VITE_PRIVATE_CHAT_WRITES === 'true';
  check(privateWrite ? uploaded.startsWith(`chat-images-v2:${uid}/`) : uploaded.startsWith(`${project}/storage/v1/object/public/chat-images/${cid}/`), 'Writer went to wrong rollout bucket');
  check(uploads.length === 1, 'Expected one image upload');
  const oldBlob = images('#customer')[0].src;
  await supabase!.auth.signOut();
  await until(() => images('#customer').length === 0 && images('#admin').length === 0, 'Images remained visible after sign-out');
  check(await realFetch(oldBlob).then(() => false, () => true), 'Logged-out blob URL was not revoked');
  result.textContent = `PASS customer/admin preview, authorized legacy+private read, deny/no fallback, ${privateWrite ? 'private' : 'legacy'} writer, logout cleanup`;
} catch (error) {
  result.textContent = `FAIL: ${error instanceof Error ? error.message : String(error)}`;
}
