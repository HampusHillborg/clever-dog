import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { countByWeekday, importWeekRows, normalizeDays, PLAN_LABELS, rowStatus, weekOverviewText, WEEKDAYS, type DaycarePlan, type DaycareWeekRow } from '../../lib/daycareWeek';

type RegisteredDog = { id: string; name: string; plan: DaycarePlan };
type Props = { storageScope: string; registeredDogs: RegisteredDog[] };

export default function DaycareWeekTab({ storageScope, registeredDogs }: Props) {
  const storageKey = `cleverdog.daycareWeek.v1.${storageScope}`;
  const [unreadable, setUnreadable] = useState(false);
  const [rows, setRows] = useState<DaycareWeekRow[]>([]);
  const latestRows = useRef<DaycareWeekRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [persistError, setPersistError] = useState(false);
  const [paste, setPaste] = useState('');
  const [filter, setFilter] = useState<'all' | 'unplanned'>('all');
  const [registeredId, setRegisteredId] = useState('');
  const [loadingRegistered, setLoadingRegistered] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      const data: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(data) || data.some(r => !r || typeof r.id !== 'string' || typeof r.name !== 'string' ||
          !Object.prototype.hasOwnProperty.call(PLAN_LABELS, r.plan) || !Array.isArray(r.days))) throw new Error('Invalid stored plan');
      latestRows.current = data.map(r => ({ ...r, days: normalizeDays(r.days) }));
      setRows(latestRows.current);
    } catch { setUnreadable(true); }
    finally { setLoaded(true); }
  }, [storageKey]);

  const change = (next: DaycareWeekRow[]) => {
    if (unreadable) return;
    latestRows.current = next;
    setRows(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setPersistError(false); }
    catch { setPersistError(true); }
  };

  const update = (id: string, patch: Partial<DaycareWeekRow>) =>
    change(rows.map(row => row.id === id ? { ...row, ...patch } : row));

  const importNames = (text: string) => {
    if (text.length > 20000) { setNotice('Listan är för lång. Dela upp den i mindre listor.'); return; }
    const current = latestRows.current;
    const result = importWeekRows(text, current, () => crypto.randomUUID());
    if (result.problems.length) {
      setNotice(`Inget importerades. Rätta rad ${result.problems.join(', ')}. Skriv Hund;Heltid, Hund;Deltid, Hund;2 eller Hund;3.`);
      return;
    }
    if (result.rows.length) change([...current, ...result.rows]);
    setPaste('');
    setNotice(`${result.rows.length} hundar lades till${result.duplicates ? `; ${result.duplicates} namn fanns redan och lämnades oförändrade` : ''}.`);
  };

  const addRegistered = async () => {
    const dog = registeredDogs.find(d => d.id === registeredId);
    if (!dog || loadingRegistered || rows.some(r => r.dogId === dog.id)) return;
    if (rows.some(r => r.name.toLocaleLowerCase('sv-SE') === dog.name.toLocaleLowerCase('sv-SE'))) {
      setNotice('Namnet finns redan i utkastet. Befintliga rader skrevs inte över.');
      return;
    }
    setLoadingRegistered(true);
    try {
      let days: number[] = [];
      if (supabase) {
        const { data, error } = await supabase.from('recurring_schedule').select('weekday').eq('dog_id', dog.id).eq('active', true);
        if (error) throw error;
        days = normalizeDays((data ?? []).map(r => r.weekday));
      }
      const current = latestRows.current;
      if (current.some(r => r.dogId === dog.id || r.name.toLocaleLowerCase('sv-SE') === dog.name.toLocaleLowerCase('sv-SE'))) {
        setNotice('Hunden finns redan i utkastet.');
        return;
      }
      change([...current, { id: crypto.randomUUID(), dogId: dog.id, name: dog.name, plan: dog.plan, days }]);
      setRegisteredId('');
      setNotice(days.length ? 'Hunden lades till med registrerade vardagar.' : 'Hunden lades till utan fasta dagar.');
    } catch { setNotice('Kunde inte läsa hundens schema. Ingen rad lades till.'); }
    finally { setLoadingRegistered(false); }
  };

  const visible = filter === 'all' ? rows : rows.filter(row => rowStatus(row) !== 'Planerad');
  const counts = countByWeekday(rows);
  const needingDays = rows.filter(row => rowStatus(row) !== 'Planerad').length;
  if (!loaded) return <p role="status">Läser veckoutkastet…</p>;
  if (unreadable) return <p role="alert">Det sparade utkastet gick inte att läsa. Inget har skrivits över.</p>;

  return (
    <section className="space-y-4 rounded-xl bg-white p-3 shadow sm:p-5" aria-labelledby="daycare-week-title">
      <div>
        <h2 id="daycare-week-title" className="text-xl font-bold">Veckoschema för hunddagis</h2>
        <p className="mt-1 text-sm text-gray-700">Planera en vanlig vecka. Utkastet sparas i den här webbläsaren för ditt konto och ändrar inga kundscheman. Ledighet och stängda dagar ingår inte.</p>
      </div>
      {(notice || persistError) && <p role="status" className="rounded bg-blue-50 p-2 text-sm text-blue-900">{persistError ? 'Utkastet sparades inte i webbläsaren. Åtgärda lagringen innan du stänger sidan. ' : ''}{notice}</p>}
      <fieldset disabled={loadingRegistered} className="space-y-3">
        <legend className="sr-only">Redigera veckoutkast</legend>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-semibold">Hämta registrerad hund
            <select value={registeredId} onChange={e => setRegisteredId(e.target.value)} className="mt-1 block max-w-full rounded border p-2">
              <option value="">Välj aktiv dagishund</option>
              {registeredDogs.filter(d => !rows.some(r => r.dogId === d.id)).map(d => <option key={d.id} value={d.id}>{d.name} · {PLAN_LABELS[d.plan]}</option>)}
            </select>
          </label>
          <button type="button" disabled={!registeredId} onClick={() => void addRegistered()} className="rounded bg-blue-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Lägg till från registret</button>
        </div>
        <details className="rounded border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Lägg till en hund eller importera en lista</summary>
          <p className="my-2 text-sm text-gray-700">En rad per hund: <code>Hundens namn;Deltid</code>. Använd Heltid, Deltid, 2 eller 3. Heltid läggs mån–fre som förslag, deltid lämnas tomt.</p>
          <textarea aria-label="Hundlista" rows={3} value={paste} onChange={e => setPaste(e.target.value)} className="w-full rounded border p-2 text-sm" placeholder={'Hundens namn;Deltid\nHundens namn;Heltid'} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={!paste.trim()} onClick={() => importNames(paste)} className="rounded bg-blue-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Lägg till från text</button>
            <label className="text-sm">Importera lista (.csv eller .txt)
              <input type="file" accept=".csv,.txt,text/csv,text/plain" className="block max-w-full text-xs" onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                if (f.size > 20000) { setNotice('Listan är för lång. Dela upp den i mindre listor.'); return; }
                try { importNames(await f.text()); } catch { setNotice('Filen gick inte att läsa.'); }
              }} />
            </label>
          </div>
        </details>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm"><strong>{rows.length} hundar</strong> · {needingDays} att planera klart</p>
          <button type="button" disabled={!rows.length} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50" onClick={async () => {
            try { await navigator.clipboard.writeText(weekOverviewText(rows)); setNotice('Veckoöversikten är kopierad.'); }
            catch { setNotice('Kopieringen misslyckades.'); }
          }}>Kopiera veckoöversikt</button>
          <label className="text-sm">Visa <select value={filter} onChange={e => setFilter(e.target.value === 'all' ? 'all' : 'unplanned')} className="rounded border p-1.5">
            <option value="all">Alla hundar</option><option value="unplanned">Behöver planeras</option>
          </select></label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[610px] text-left text-sm">
            <thead className="bg-gray-50"><tr>
              <th scope="col" className="px-2 py-2">Hund</th><th scope="col" className="px-2">Plats</th>
              {WEEKDAYS.map((day, i) => <th scope="col" aria-label={`${day}, ${counts[i]} planerade`} key={day} className="px-1 text-center">{day}<span className="block text-blue-800">{counts[i]}</span></th>)}
              <th scope="col" className="px-2">Status</th><th scope="col"><span className="sr-only">Ta bort rad</span></th>
            </tr></thead>
            <tbody>{visible.map(row => <tr key={row.id} className="border-t">
              <th scope="row" className="max-w-40 break-words px-2 py-2">{row.name}</th>
              <td className="px-2"><select aria-label={`Plats för ${row.name}`} value={row.plan} onChange={e => update(row.id, { plan: e.target.value as DaycarePlan })} className="max-w-44 rounded border p-1.5 text-xs">
                {Object.entries(PLAN_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select></td>
              {WEEKDAYS.map((day, i) => <td key={day} className="text-center">
                <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center">
                  <input aria-label={`${row.name}, ${day}`} type="checkbox" className="h-5 w-5 accent-blue-700" checked={row.days.includes(i)} onChange={e => update(row.id, { days: normalizeDays(e.target.checked ? [...row.days, i] : row.days.filter(d => d !== i)) })} />
                </label>
              </td>)}
              <td className="px-2 text-xs">{rowStatus(row)}</td>
              <td className="px-1"><button type="button" aria-label={`Ta bort ${row.name} ur utkastet`} onClick={() => { if (window.confirm(`Ta bort ${row.name} ur utkastet?`)) change(rows.filter(r => r.id !== row.id)); }} className="p-2 text-red-700">×</button></td>
            </tr>)}</tbody>
          </table>
          {!visible.length && <p className="py-4 text-sm text-gray-600">{rows.length ? 'Inga hundar behöver planeras i det här filtret.' : 'Utkastet är tomt. Lägg till hundar ovan.'}</p>}
        </div>
      </fieldset>
    </section>
  );
}
