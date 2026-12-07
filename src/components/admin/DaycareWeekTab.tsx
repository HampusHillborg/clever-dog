import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { addMissingLocalRows, countByWeekday, importWeekRows, normalizeDays, PLAN_LABELS, rowStatus, weekOverviewText, WEEKDAYS, type DaycarePlan, type DaycareWeekRow } from '../../lib/daycareWeek';

type RegisteredDog = { id: string; name: string; plan: DaycarePlan };
type Props = { storageScope: string; registeredDogs: RegisteredDog[]; canEdit?: boolean };
const MAX_ROWS = 300;

export default function DaycareWeekTab({ storageScope, registeredDogs, canEdit = true }: Props) {
  const storageKey = `cleverdog.daycareWeek.v1.${storageScope}`;
  const [unreadable, setUnreadable] = useState(false);
  const [legacyRows, setLegacyRows] = useState<DaycareWeekRow[]>([]);
  const [draftStorageError, setDraftStorageError] = useState(false);
  const [hasPendingDraft, setHasPendingDraft] = useState(false);
  const [revision, setRevision] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadCounter, reload] = useState(0);
  const pendingKey = `${storageKey}.sharedPending`;
  const previousDraft = useRef<DaycareWeekRow[]>([]);
  const [rows, setRows] = useState<DaycareWeekRow[]>([]);
  const latestRows = useRef<DaycareWeekRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [paste, setPaste] = useState('');
  const [filter, setFilter] = useState<'all' | 'unplanned'>('all');
  const [registeredId, setRegisteredId] = useState('');
  const [loadingRegistered, setLoadingRegistered] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setLoadError(false);
    const parseRows = (raw: string | null): DaycareWeekRow[] => {
      const data: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(data) || data.some(r => !r || typeof r.id !== 'string' || typeof r.name !== 'string' ||
          !Object.prototype.hasOwnProperty.call(PLAN_LABELS, r.plan) || !Array.isArray(r.days))) throw new Error('Invalid stored plan');
      return data.map(r => ({ id: r.id, name: r.name, plan: r.plan, days: normalizeDays(r.days), ...(typeof r.dogId === 'string' ? { dogId: r.dogId } : {}) }));
    };
    void (async () => {
      if (canEdit) {
        try {
          const oldRows = parseRows(localStorage.getItem(storageKey));
          setLegacyRows(oldRows);
        } catch { setUnreadable(true); }
      }
      if (!supabase) {
        if (canEdit) {
          try {
            latestRows.current = parseRows(localStorage.getItem(storageKey));
            setRows(latestRows.current);
          } catch { /* Leave unreadable drafts untouched. */ }
        }
        setLoaded(true);
        return;
      }
      try {
        const { data, error } = await supabase.from('daycare_week_plan').select('entries,revision').eq('id', 1).single();
        if (cancelled) return;
        if (error || !data || !Number.isSafeInteger(data.revision)) { setLoadError(true); return; }
        const shared = parseRows(JSON.stringify(data.entries));
        setRevision(data.revision);
        setConflict(false);
        setDirty(false);
        latestRows.current = shared;
        setRows(shared);
        if (canEdit) {
          try {
            const raw = localStorage.getItem(pendingKey);
            const pending = raw ? JSON.parse(raw) : null;
            previousDraft.current = pending ? parseRows(JSON.stringify(pending.entries)) : [];
            setHasPendingDraft(!!pending);
            if (pending && pending.revision === data.revision) {
              latestRows.current = previousDraft.current;
              setRows(latestRows.current);
              setDirty(true);
              setNotice('Dina osparade ändringar har lästs tillbaka från den här webbläsaren.');
            } else if (pending) {
              setNotice('Ett äldre osparat utkast finns kvar. Nu visas teamets senaste schema.');
            }
          } catch { setDraftStorageError(true); }
        }
      } catch { if (!cancelled) setLoadError(true); }
      finally { if (!cancelled) setLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, [storageKey, pendingKey, canEdit, reloadCounter]);

  const change = (next: DaycareWeekRow[]) => {
    if (!canEdit || saving || (unreadable && !supabase) || (supabase && revision === null)) return;
    if (next.length > MAX_ROWS) { setNotice(`Veckoschemat kan innehålla högst ${MAX_ROWS} rader.`); return; }
    latestRows.current = next;
    setRows(next);
    if (supabase) {
      setDirty(true);
      previousDraft.current = next;
      try {
        localStorage.setItem(pendingKey, JSON.stringify({ revision, entries: next }));
        setHasPendingDraft(true);
        setDraftStorageError(false);
      } catch { setDraftStorageError(true); }
    } else {
      try { localStorage.setItem(storageKey, JSON.stringify(next)); setDraftStorageError(false); }
      catch { setDraftStorageError(true); }
    }
  };

  const save = async () => {
    if (!supabase || revision === null || !canEdit || !dirty || saving || conflict) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('save_daycare_week_plan', {
        p_expected_revision: revision, p_entries: latestRows.current,
      }).maybeSingle();
      if (error) throw error;
      if (!data) {
        setConflict(true);
        setNotice('Någon annan har redan sparat. Inget skrevs över. Ladda senaste versionen och lägg in dina ändringar där.');
        return;
      }
      setRevision(data.revision);
      setDirty(false);
      previousDraft.current = [];
      setHasPendingDraft(false);
      setNotice('Veckoschemat är sparat och synligt för teamet.');
      try { localStorage.removeItem(pendingKey); setDraftStorageError(false); }
      catch { setDraftStorageError(true); }
    } catch { setNotice('Kunde inte spara det gemensamma schemat. Dina ändringar är inte publicerade.'); }
    finally { setSaving(false); }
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
  if (loadError) return <section className="space-y-2 rounded-xl bg-white p-3 shadow sm:p-5" aria-labelledby="daycare-week-title">
    <h2 id="daycare-week-title" className="text-xl font-bold">Veckoschema för hunddagis</h2>
    <p role="alert">Det gemensamma veckoschemat kunde inte läsas. Inget har skrivits över.</p>
    <button type="button" className="rounded border px-3 py-1.5" onClick={() => reload(value => value + 1)}>Försök igen</button>
    {canEdit && legacyRows.length > 0 && <button type="button" className="rounded border px-3 py-1.5" onClick={async () => {
      try { await navigator.clipboard.writeText(weekOverviewText(legacyRows)); setNotice('Det lokala utkastet är kopierat.'); }
      catch { setNotice('Kopieringen misslyckades.'); }
    }}>Kopiera det gamla lokala utkastet</button>}
    {notice && <p role="status">{notice}</p>}
  </section>;
  if (unreadable && !supabase) return <p role="alert">Det sparade utkastet gick inte att läsa. Inget har skrivits över.</p>;

  return (
    <section className="space-y-4 rounded-xl bg-white p-3 shadow sm:p-5" aria-labelledby="daycare-week-title">
      <div>
        <h2 id="daycare-week-title" className="text-xl font-bold">Veckoschema för hunddagis</h2>
        <p className="mt-1 text-sm text-gray-700">{supabase ? 'Teamets plan för en vanlig vecka. Dagstotalerna visar bara inplanerade hundar, inte lediga platser. Ledighet och stängda dagar ingår inte.' : 'Lokalt utkast i den här webbläsaren. Ändringar delas inte med teamet.'}</p>
      </div>
      {supabase && <div className="flex flex-wrap items-center gap-2">
        {canEdit && <button type="button" disabled={!dirty || saving || conflict} onClick={() => void save()} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Sparar…' : 'Spara gemensamt schema'}</button>}
        <button type="button" disabled={saving} onClick={() => reload(value => value + 1)} className="rounded border px-3 py-1.5 text-sm">Hämta senaste</button>
        <span className="text-sm">{canEdit ? dirty ? 'Osparade ändringar' : 'Inga osparade ändringar' : 'Läsvy · chef kan redigera'}</span>
      </div>}
      {canEdit && supabase && addMissingLocalRows(rows, legacyRows).length > rows.length && <div className="rounded bg-slate-50 p-2 text-sm">
        <p>Det finns hundar i ditt gamla lokala utkast som saknas här. Befintliga rader skrivs inte över.</p>
        <button type="button" disabled={saving || conflict} onClick={() => change(addMissingLocalRows(latestRows.current, legacyRows))} className="mt-1 rounded border px-2 py-1 disabled:opacity-50">Lägg till från gamla utkastet</button>
      </div>}
      {canEdit && hasPendingDraft && <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(weekOverviewText(previousDraft.current)); setNotice('Dina osparade ändringar kopierades.'); }
        catch { setNotice('Kopieringen misslyckades.'); }
      }} className="rounded border px-3 py-1.5 text-sm">Kopiera mitt osparade utkast</button>}
      {(notice || draftStorageError || unreadable) && <p role="status" className="rounded bg-blue-50 p-2 text-sm text-blue-900">{draftStorageError ? 'En lokal kopia kunde inte hanteras. Stäng inte vyn med osparade ändringar. ' : ''}{unreadable ? 'Det gamla lokala utkastet gick inte att läsa. ' : ''}{notice}</p>}
      <fieldset disabled={loadingRegistered || saving || conflict} className="space-y-3">
        <legend className="sr-only">Veckoplanering</legend>
        {canEdit && <>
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
        </>}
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
              <th scope="col" className="px-2">Status</th>{canEdit && <th scope="col"><span className="sr-only">Ta bort rad</span></th>}
            </tr></thead>
            <tbody>{visible.map(row => <tr key={row.id} className="border-t">
              <th scope="row" className="max-w-40 break-words px-2 py-2">{row.name}</th>
              <td className="px-2">{canEdit ? <select aria-label={`Plats för ${row.name}`} value={row.plan} onChange={e => update(row.id, { plan: e.target.value as DaycarePlan })} className="max-w-44 rounded border p-1.5 text-xs">
                {Object.entries(PLAN_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select> : PLAN_LABELS[row.plan]}</td>
              {WEEKDAYS.map((day, i) => <td key={day} className="text-center">
                <label className="inline-flex h-9 w-9 cursor-pointer items-center justify-center">
                  {canEdit ? <input aria-label={`${row.name}, ${day}`} type="checkbox" className="h-5 w-5 accent-blue-700" checked={row.days.includes(i)} onChange={e => update(row.id, { days: normalizeDays(e.target.checked ? [...row.days, i] : row.days.filter(d => d !== i)) })} /> : <span aria-label={row.days.includes(i) ? `${day}: planerad` : `${day}: inte planerad`}>{row.days.includes(i) ? "✓" : "·"}</span>}
                </label>
              </td>)}
              <td className="px-2 text-xs">{rowStatus(row)}</td>
              {canEdit && <td className="px-1"><button type="button" aria-label={`Ta bort ${row.name} ur utkastet`} onClick={() => { if (window.confirm(`Ta bort ${row.name} ur utkastet?`)) change(rows.filter(r => r.id !== row.id)); }} className="p-2 text-red-700">×</button></td>}
            </tr>)}</tbody>
          </table>
          {!visible.length && <p className="py-4 text-sm text-gray-600">{rows.length ? 'Inga hundar behöver planeras i det här filtret.' : canEdit ? 'Schemat är tomt. Lägg till hundar ovan.' : 'Inga hundar har lagts till i schemat än.'}</p>}
        </div>
      </fieldset>
    </section>
  );
}
