const { createClient } = require('@supabase/supabase-js');

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};
const response = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const redirectTo = 'https://cleverdog.se/login/accept-invite';

exports.handler = async function(event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') return response(405, { error: 'Metoden stöds inte.' });
  const jwt = /^Bearer\s+(\S+)$/i.exec(event.headers?.authorization || event.headers?.Authorization || '')?.[1];
  if (!jwt) return response(401, { error: 'Logga in igen.' });

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return response(503, { error: 'Kontoregistrering är inte tillgänglig.' });
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const identity = await db.auth.getUser(jwt);
    if (identity.error || !identity.data.user) return response(401, { error: 'Logga in igen.' });
    let body;
    try { body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body; }
    catch { return response(400, { error: 'Ogiltiga uppgifter.' }); }
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : null;
    const role = body?.role ?? 'employee';
    const password = body?.password == null ? '' : body.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name || name.length > 120 ||
        (phone && phone.length > 40) || !['admin', 'platschef', 'employee'].includes(role) ||
        typeof password !== 'string' || (password && password.length < 8)) {
      return response(400, { error: 'Kontrollera namn, e-post, roll och eventuellt lösenord (minst 8 tecken).' });
    }
    const reservation = await db.rpc('reserve_cleverdog_staff', {
      p_actor: identity.data.user.id, p_email: email, p_name: name, p_phone: phone, p_role: role,
    });
    if (reservation.error) {
      if (reservation.error.code === '42501') return response(403, { error: 'Bara en admin kan skapa personalkonton.' });
      if (reservation.error.code === '23505') return response(409, { error: 'Adressen är redan registrerad. Inget konto eller någon behörighet ändrades.' });
      return response(503, { error: 'Det gick inte att förbereda kontot.' });
    }
    if (!reservation.data) return response(409, { error: 'Kontot håller redan på att skapas. Vänta och kontrollera personallistan.' });
    const ticket = reservation.data;
    const metadata = { cleverdog_staff_ticket: ticket };
    const invited = !password;
    const result = invited
      ? await db.auth.admin.inviteUserByEmail(email, { redirectTo, data: metadata })
      : await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: metadata });
    if (result.error || !result.data.user?.id) {
      if (result.error?.status && result.error.status >= 400 && result.error.status < 500) {
        await db.rpc('release_cleverdog_staff', { p_ticket: ticket });
      }
      return response(502, { error: invited
        ? 'Servern bekräftade inte inbjudan eller kontot. Kontrollera personallistan innan du försöker igen.'
        : 'Servern bekräftade inte kontot. Kontrollera personallistan innan du försöker igen.' });
    }
    const id = result.data.user.id;
    const [staff, employee] = await Promise.all([
      db.from('admin_users').select('id,email,role').eq('id', id).maybeSingle(),
      db.from('employees').select('id,email,name,role,is_active').eq('id', id).maybeSingle(),
    ]);
    if (staff.error || employee.error || staff.data?.id !== id || staff.data.email !== email || staff.data.role !== role ||
        employee.data?.id !== id || employee.data.email !== email || employee.data.name !== name ||
        employee.data.role !== role || employee.data.is_active !== true) {
      return response(502, { error: 'Kontots roll kunde inte bekräftas. Kontrollera personallistan innan du försöker igen.' });
    }
    return response(200, {
      success: true, user: { id, email, name, phone, role }, invited,
      provider_accepted: invited,
    });
  } catch {
    // Never log an event body or Authorization header (temporary passwords and
    // session tokens must not be written to logs).
    return response(502, { error: 'Kontot kunde inte bekräftas. Kontrollera personallistan innan du försöker igen.' });
  }
};
