import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Cache-Control': 'no-store',
};
const response = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const callback = 'https://cleverdog.se/login/accept-invite';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return response(405, { error: 'Metoden stöds inte.' });
  const jwt = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!jwt) return response(401, { error: 'Logga in igen.' });
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return response(503, { error: 'Utskick är inte tillgängligt.' });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const identity = await db.auth.getUser(jwt);
    if (identity.error || !identity.data.user) return response(401, { error: 'Logga in igen.' });
    const body = await req.json().catch(() => null);
    const id = body?.customer_id;
    const resend = body?.resend === true;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      return response(400, { error: 'Kundkontot är ogiltigt.' });
    }
    const lease = await db.rpc('reserve_cleverdog_invite', {
      p_customer: id, p_sender: identity.data.user.id, p_resend: resend,
    });
    const reserved = Array.isArray(lease.data) && lease.data.length === 1 ? lease.data[0] : null;
    if (lease.error || typeof reserved?.recipient !== 'string') {
      if (!lease.error) return response(409, { error: 'Ett utskick har nyligen begärts. Kontrollera statusen och vänta tre minuter innan du försöker igen.' });
      if (lease.error.code === '42501') return response(403, { error: 'Du saknar behörighet att bjuda in kunder.' });
      if (lease.error.code === '22023') return response(409, { error: 'Kontrollera kundens e-postadress och inbjudningsstatus. Aktiva och inaktiverade konton kan inte bjudas in på nytt.' });
      return response(503, { error: 'Utskick är inte tillgängligt.' });
    }
    const recipient = reserved.recipient;
    const sent = await db.auth.admin.inviteUserByEmail(recipient, {
      redirectTo: callback,
      data: { account_type: 'customer' },
    });
    if (sent.error || !sent.data.user) {
      if (sent.error?.code === 'email_exists' || sent.error?.code === 'user_already_exists') {
        return response(409, { error: 'Adressen har redan ett bekräftat konto. Kunden kan logga in eller använda Glömt lösenord.' });
      }
      return response(502, { error: 'Mejltjänsten bekräftade inte att inbjudan skickades.' });
    }
    const { data: recorded, error } = await db.from('customers')
      .update({ invite_status: 'invited', invited_at: new Date().toISOString() })
      .eq('id', id).eq('email', recipient).is('auth_user_id', null)
      .eq('invite_status', resend ? 'invited' : 'not_invited').select('id').maybeSingle();
    if (!error && recorded?.id === id) return response(200, { ok: true, provider_accepted: true, status_recorded: true });
    const latest = await db.from('customers').select('auth_user_id,invite_status').eq('id', id).eq('email', recipient).maybeSingle();
    if (!latest.error && latest.data?.invite_status === 'accepted' && latest.data.auth_user_id === sent.data.user.id) {
      return response(200, { ok: true, provider_accepted: true, status_recorded: true });
    }
    return response(502, { error: 'Mejltjänsten tog emot utskicket, men status kunde inte sparas. Kontrollera kunden innan du skickar igen.' });
  } catch {
    return response(502, { error: 'Utskicket kunde inte bekräftas. Kontrollera kundens status innan du försöker igen.' });
  }
});
