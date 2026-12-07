import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { createActivationClient, supabase } from '../lib/supabase';
import { parseActivationLink, type ActivationDestination, type ActivationKind, type ActivationLink } from '../lib/accountActivation';
import dogLogo from '../assets/images/logos/Logo.png';

type VerifiedActivation = {
  client: NonNullable<ReturnType<typeof createActivationClient>>;
  userId: string;
  maskedEmail: string;
  kind: ActivationKind;
  destination: ActivationDestination;
};

async function verifyActivation(link: ActivationLink): Promise<VerifiedActivation> {
  const client = createActivationClient();
  if (!client) throw new Error('Unavailable');
  const before = 'accessToken' in link ? await client.auth.getUser(link.accessToken) : null;
  if (before && (before.error || !before.data.user?.id)) throw new Error('Expired link');
  const sessionResult = 'tokenHash' in link
    ? await client.auth.verifyOtp({ type: link.kind, token_hash: link.tokenHash })
    : await client.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken });
  const session = sessionResult.data.session;
  if (sessionResult.error || !session) throw new Error('Unconfirmed session');
  const verified = await client.auth.getUser(session.access_token);
  const user = verified.data.user;
  if (verified.error || !user?.id || !user.email || (before && before.data.user?.id !== user.id)) {
    throw new Error('Identity did not match');
  }
  const route = await client.rpc('cleverdog_activation_account');
  const destination = route.data;
  if (route.error || (destination !== 'staff' && destination !== 'customer')) throw new Error('Account not available');
  const domain = user.email.split('@')[1] ?? '';
  return { client, userId: user.id, kind: link.kind, destination,
    maskedEmail: `${user.email[0]}•••@${domain}` };
}

export default function AcceptInvitePage() {
  const location = useLocation();
  const prepared = useRef<{ key: string; promise: Promise<VerifiedActivation> } | null>(null);
  const submission = useRef(false);
  const [verified, setVerified] = useState<VerifiedActivation | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let current = true;
    setChecking(true);
    setVerified(null);
    setError('');
    setInfo('');
    setPassword('');
    setConfirm('');
    if (prepared.current?.key !== location.key) {
      const link = parseActivationLink(location.search, location.hash);
      if (location.search || location.hash) {
        window.history.replaceState(window.history.state, '', location.pathname);
      }
      prepared.current = { key: location.key, promise: link
        ? verifyActivation(link) : Promise.reject(new Error('Missing link context')) };
    }
    void prepared.current.promise.then(value => {
      if (current) { setVerified(value); setChecking(false); }
    }).catch(() => {
      if (current) {
        setError('Länken kunde inte verifieras för ett Clever Dog-konto. Be om en ny inbjudan eller återställningslänk.');
        setChecking(false);
      }
    });
    return () => { current = false; };
  }, [location.key, location.pathname, location.search, location.hash]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!verified || !supabase || submission.current) return;
    setError('');
    if (password.length < 8) { setError('Använd minst 8 tecken.'); return; }
    if (password !== confirm) { setError('Lösenorden matchar inte.'); return; }
    const { client, userId, destination } = verified;
    submission.current = true;
    setLoading(true);
    try {
      const check = await client.auth.getUser();
      const route = await client.rpc('cleverdog_activation_account');
      if (check.error || check.data.user?.id !== userId || route.error || route.data !== destination) {
        setVerified(null);
        setError('Kontot kunde inte verifieras igen. Inget lösenord ändrades. Be om en ny länk.');
        return;
      }
      const result = await client.auth.updateUser({ password });
      if (result.error || result.data.user?.id !== userId) {
        setError('Lösenordet kunde inte bekräftas. Försök igen eller be om en ny länk.');
        return;
      }
      if (destination === 'customer') {
        const claim = await client.rpc('claim_customer_invite');
        if (claim.error) {
          setVerified(null);
          setInfo('Lösenordet sparades, men kundkopplingen kunde inte slutföras. Logga in med det nya lösenordet eller kontakta Clever Dog.');
          return;
        }
      }
      const current = await supabase.auth.getSession();
      if (current.error || (current.data.session && current.data.session.user.id !== userId)) {
        setVerified(null);
        setInfo('Lösenordet är sparat. Det andra kontot är fortfarande inloggat. Logga ut där och logga in med kontot från länken.');
        return;
      }
      const fresh = await client.auth.getSession();
      const session = fresh.data.session;
      if (session?.user.id === userId) {
        const linked = await supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
        if (!linked.error && linked.data.user?.id === userId) {
          window.location.assign(destination === 'staff' ? '/admin' : '/kund');
          return;
        }
      }
      setVerified(null);
      setInfo('Lösenordet är sparat. Gå till inloggningen för att fortsätta.');
    } catch {
      setError('Kontot kunde inte sparas. Kontrollera anslutningen och försök igen.');
    } finally {
      submission.current = false;
      setLoading(false);
    }
  };

  return <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 via-amber-50 to-white px-4 py-12">
    <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-100 p-8 sm:p-10">
      <img src={dogLogo} alt="Clever Dog" className="h-16 mx-auto mb-6" />
      <h1 className="text-2xl font-bold text-center text-gray-900 mb-4">
        {verified?.kind === 'recovery' ? 'Välj ett nytt lösenord' : 'Aktivera ditt Clever Dog-konto'}
      </h1>
      {checking && <p role="status">Kontrollerar länken…</p>}
      {error && <p role="alert" className="mb-3 text-red-800 bg-red-50 p-3 rounded-lg">{error}</p>}
      {info && <p role="status" className="mb-3 text-blue-800 bg-blue-50 p-3 rounded-lg">{info}</p>}
      {verified && <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-slate-700">Länken gäller <strong>{verified.maskedEmail}</strong>.</p>
        <label className="block text-sm font-semibold">Nytt lösenord
          <input type="password" autoComplete="new-password" value={password}
            onChange={e => setPassword(e.target.value)} required minLength={8} disabled={loading}
            className="mt-1 block w-full rounded-lg border px-3 py-2" />
        </label>
        <label className="block text-sm font-semibold">Bekräfta nytt lösenord
          <input type="password" autoComplete="new-password" value={confirm}
            onChange={e => setConfirm(e.target.value)} required minLength={8} disabled={loading}
            className="mt-1 block w-full rounded-lg border px-3 py-2" />
        </label>
        <button type="submit" disabled={loading} className="w-full rounded-lg bg-primary text-white py-3 font-semibold disabled:opacity-50">
          {loading ? 'Sparar…' : 'Spara lösenord'}
        </button>
      </form>}
      <p className="text-center text-sm mt-4"><a className="underline" href="/login">Till inloggningen</a></p>
    </div>
  </div>;
}
