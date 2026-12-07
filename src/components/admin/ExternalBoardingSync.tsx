import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

type Stay = {
  id: string; label: string; start_date: string; end_date: string;
  enabled: boolean; sync_status: 'synced' | 'review' | 'retry';
};
const statusText = {synced:'Samma datum i Google',retry:'Väntar på synk',review:'Behöver granskas'};
const db = supabase as SupabaseClient | null;

export default function ExternalBoardingSync() {
  const [rows, setRows] = useState<Stay[]>([]);
  const [error,setError] = useState(false);
  const [loading,setLoading] = useState(true);
  const [revision,setRevision] = useState(0);
  const [editing,setEditing] = useState<Stay|null>(null);
  const [start,setStart] = useState('');
  const [checkout,setCheckout] = useState('');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

  useEffect(()=>{
    let cancelled=false;
    setLoading(true);
    setError(false);
    if(!db) {setLoading(false);setError(true);return;}
    (async()=>{
      try{
        const {data,error}=await db.from('external_boarding_sync_stays')
          .select('id,label,start_date,end_date,enabled,sync_status')
          .gte('end_date',today).order('start_date').limit(100);
        if(error) throw error;
        if(!cancelled) setRows((data??[]) as Stay[]);
      }catch{if(!cancelled)setError(true);}
      finally{if(!cancelled)setLoading(false);}
    })();
    return ()=>{cancelled=true;};
  },[revision,today]);

  const save = async (e:React.FormEvent) => {
    e.preventDefault();
    if(!editing||busy||!db||!start||!checkout||start<today||checkout<start) return;
    setBusy(true);
    setNotice('');
    try {
      const {data,error}=await db.rpc('request_external_boarding_dates',{
        p_id:editing.id,p_seen_start:editing.start_date,p_seen_checkout:editing.end_date,p_start:start,p_checkout:checkout
      });
      if(error||data!==true) throw new Error('Rejected');
      setEditing(null);
      setNotice('Datumen sparades i admin. De har inte bekräftats i Google än.');
      setRevision(r=>r+1);
    } catch {setNotice('Kunde inte spara. Uppdatera listan och kontrollera att bokningen inte har ändrats under tiden.');}
    finally{setBusy(false);}
  };
  return <section aria-labelledby="external-board-title" className="space-y-3 rounded-xl bg-white p-3 shadow sm:p-5">
    <h2 id="external-board-title" className="text-xl font-bold">Synkade pensionatsvistelser</h2>
    <p className="text-sm text-gray-700">Här ändrar du datum för kopplade vistelser. Den här listan räknas inte in automatiskt i beläggningen, så att samma bokning inte räknas två gånger.</p>
    <button type="button" onClick={()=>setRevision(r=>r+1)} disabled={loading||busy} className="rounded border px-3 py-2 text-sm">Uppdatera status</button>
    {notice&&<p role="status" className="text-sm">{notice}</p>}
    {error?<p role="alert" className="text-sm">Synklistan gick inte att läsa. Google-kalendern går fortfarande att öppna.</p>
      :loading?<p role="status">Läser synkade vistelser…</p>
        :!rows.length?<p className="text-sm">Inga kopplade vistelser visas för ditt konto än.</p>
          :<div className="overflow-x-auto"><table className="w-full min-w-[510px] text-left text-sm">
            <thead><tr><th scope="col">Hund</th><th scope="col">Lämning</th><th scope="col">Hämtning</th><th scope="col">Synkstatus</th><th scope="col"><span className="sr-only">Ändra</span></th></tr></thead>
            <tbody>{rows.map(row=><tr key={row.id} className="border-t">
              <th scope="row" className="py-2">{row.label}</th><td>{row.start_date}</td><td>{row.end_date}</td>
              <td>{row.enabled?statusText[row.sync_status]:'Avstängd'}</td>
              <td><button type="button" className="rounded border px-2 py-1 disabled:opacity-50" disabled={busy||!row.enabled||row.sync_status==='review'||row.start_date<today} aria-label={`Ändra datum för ${row.label}`} onClick={()=>{setEditing(row);setStart(row.start_date);setCheckout(row.end_date);setNotice('');}}>Ändra datum</button></td>
            </tr>)}</tbody>
          </table></div>}
    {editing&&<form onSubmit={save} className="space-y-2 rounded border p-3">
      <h3 className="font-semibold">{editing.label}</h3>
      <div className="flex flex-wrap gap-3">
        <label className="text-sm">Lämning <input required type="date" disabled={busy} min={today} value={start} onChange={e=>setStart(e.target.value)} className="block rounded border p-2"/></label>
        <label className="text-sm">Hämtning <input required type="date" disabled={busy} min={start||today} value={checkout} onChange={e=>setCheckout(e.target.value)} className="block rounded border p-2"/></label>
      </div>
      <button type="submit" disabled={busy} className="rounded bg-primary px-3 py-2 text-sm font-semibold text-white">Spara datum</button>{' '}
      <button type="button" disabled={busy} onClick={()=>setEditing(null)} className="rounded border px-3 py-2 text-sm">Avbryt</button>
    </form>}
  </section>;
}
