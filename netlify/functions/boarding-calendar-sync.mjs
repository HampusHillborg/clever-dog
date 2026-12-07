import { createSign } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { CALENDAR_ID, MAX_LINKS, acceptableFutureStay, googleDates, shiftDay, stockholmToday, syncPair } from './_shared/boarding-sync.mjs';

export const config = { schedule: '*/15 * * * *' };
const timeout = () => AbortSignal.timeout(4500);
const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');

function googleBinding() {
  const calendar = process.env.CLEVERDOG_SYNC_CALENDAR_ID;
  if (!calendar || !CALENDAR_ID.test(calendar)) throw new Error('Invalid calendar configuration');
  const creds = JSON.parse(process.env.CLEVERDOG_SYNC_GOOGLE_ACCOUNT_JSON || '{}');
  if (creds.type !== 'service_account' || !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(creds.client_email || '') ||
      typeof creds.private_key !== 'string') throw new Error('Missing calendar credential');
  return { calendar, creds };
}
async function googleClient(binding, write) {
  const tokenUrl = 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now()/1000);
  const assertion = b64({ alg:'RS256', typ:'JWT' }) + '.' + b64({
    iss:binding.creds.client_email,
    scope:'https://www.googleapis.com/auth/calendar.events' + (write ? '' : '.readonly'),
    aud:tokenUrl, iat:now, exp:now+600,
  });
  const signed = createSign('RSA-SHA256').update(assertion).sign(binding.creds.private_key,'base64url');
  const tokenRes = await fetch(tokenUrl,{
    method:'POST', signal:timeout(), redirect:'error',
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+signed})
  });
  if (!tokenRes.ok) throw new Error('Calendar authorization failed');
  const {access_token:token} = await tokenRes.json();
  if (!token || typeof token !== 'string') throw new Error('Missing calendar authorization');
  const eventsPath = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(binding.calendar) + '/events';
  const fields = 'id,etag,summary,status,transparency,eventType,recurringEventId,recurrence,attendees,attendeesOmitted,organizer(self),start,end';
  const endpoint = eventsPath + '/';
  return {
    async listCandidateEvents(today) {
      const url = new URL(eventsPath);
      url.search = new URLSearchParams({
        timeMin:today+'T00:00:00+00:00',timeMax:shiftDay(today,90)+'T00:00:00+00:00',
        maxResults:'150',singleEvents:'true',showDeleted:'false',fields:'nextPageToken,items('+fields+')'
      }).toString();
      const r=await fetch(url,{headers:{Authorization:'Bearer '+token},signal:timeout(),redirect:'error'});
      if(!r.ok) throw new Error('Calendar candidates failed');
      const data=await r.json();
      if(data.nextPageToken || !Array.isArray(data.items)) throw new Error('Calendar candidate limit reached');
      return data.items;
    },
    async getEvent(id) {
      const url = new URL(endpoint + encodeURIComponent(id));
      url.searchParams.set('fields',fields);
      const r = await fetch(url,{headers:{Authorization:'Bearer '+token},signal:timeout(),redirect:'error'});
      if (r.status===404 || r.status===410) return null;
      if (!r.ok) throw new Error('Calendar read failed');
      return r.json();
    },
    async updateEvent(id,next,etag) {
      if (!write) throw new Error('Writes disabled');
      const r = await fetch(endpoint+encodeURIComponent(id)+'?sendUpdates=none',{
        method:'PATCH',signal:timeout(),redirect:'error',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','If-Match':etag},
        body:JSON.stringify({start:{date:next.start},end:{date:shiftDay(next.checkout,1)}})
      });
      if ([404,410,412].includes(r.status)) return false;
      if (!r.ok) throw new Error('Calendar write failed');
      const saved = await r.json();
      return saved.id === id && saved.start?.date === next.start && saved.end?.date === shiftDay(next.checkout,1);
    }
  };
}
export default async function(_req, context) {
  const mode = process.env.CLEVERDOG_SYNC_MODE;
  if (!['preview','write'].includes(mode)) return;
  if (context?.deploy?.published !== true || context.deploy.context !== 'production') return;
  const apply = mode==='write';
  try {
    const binding = googleBinding();
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) throw new Error('Database configuration missing');
    const db = createClient(supabaseUrl,serviceKey,{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{fetch:(input,options) => fetch(input,{...options,signal:options?.signal ? AbortSignal.any([options.signal,timeout()]) : timeout(),redirect:'error'})}
    });
    const owner=process.env.CLEVERDOG_SYNC_ADMIN_OWNER_ID;
    if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner||'')) throw new Error('Owner not confirmed');
    const table='external_boarding_sync_stays';
    const today=stockholmToday();
    const g=await googleClient(binding,apply);
    const candidateEvents=await g.listCandidateEvents(today);
    const currentPast=await db.from(table).select('google_event_id').eq('calendar_id',binding.calendar);
    if(currentPast.error || !currentPast.data) throw new Error('Cannot read existing links');
    const linkedIds=new Set(currentPast.data.map(r=>r.google_event_id));
    const candidates=candidateEvents.flatMap(e=>{
      if(!/^[a-z0-9_-]{8,1024}$/i.test(e.id||'') || linkedIds.has(e.id)) return [];
      const d=googleDates(e,e.id);
      if(!acceptableFutureStay(d,today)) return [];
      const label=e.summary.replace(/^bokat hundpensionat[\s:–—-]*/i,'').trim().slice(0,160);
      if(!label) return [];
      return [{
        owner_user_id:owner,calendar_id:binding.calendar,google_event_id:e.id,label,
        start_date:d.start,end_date:d.checkout,last_start_date:d.start,last_checkout_date:d.checkout,enabled:true,sync_status:'synced'
      }];
    });
    let {data:links,error}=await db.from(table).select('id,calendar_id,google_event_id,start_date,end_date,last_start_date,last_checkout_date,enabled,sync_status')
      .eq('calendar_id',binding.calendar).eq('owner_user_id',owner).eq('enabled',true)
      .gte('last_start_date',today).order('id').limit(MAX_LINKS+1);
    if(error || !links || links.length>MAX_LINKS) throw new Error('Unable to load reviewed booking pairs or pilot limit exceeded');
    const importEnabled=apply && process.env.CLEVERDOG_SYNC_IMPORT_GOOGLE==='yes';
    if(importEnabled && candidates.length) {
      if(links.length+candidates.length>MAX_LINKS) throw new Error('Pilot limit exceeded');
      const result=await db.from(table).upsert(candidates,{onConflict:'calendar_id,google_event_id',ignoreDuplicates:true})
        .select('id,calendar_id,google_event_id,start_date,end_date,last_start_date,last_checkout_date,enabled,sync_status');
      if(result.error) throw new Error('Could not register Google-linked stays');
      links=[...links,...(result.data??[])];
    }
    const getRecord=async id=>{
      const {data,error}=await db.from(table).select('id,start_date,end_date,enabled').eq('id',id).eq('owner_user_id',owner).maybeSingle();
      if(error) throw new Error('Boarding read failed');
      return data ? {...data,is_archived:!data.enabled} : null;
    };
    const ports={
      ...g, getRecord,
      async adminStillMatches(link,record){
        const {data,error}=await db.from(table).select('id').eq('id',record.id).eq('owner_user_id',owner).eq('enabled',true)
          .eq('calendar_id',binding.calendar).eq('google_event_id',link.google_event_id)
          .eq('start_date',record.start_date).eq('end_date',record.end_date)
          .eq('last_start_date',link.last_start_date).eq('last_checkout_date',link.last_checkout_date).maybeSingle();
        if(error) throw new Error('Booking changed or could not be verified');
        return !!data;
      },
      async ack(link,record,next,changeRecord) {
        const {data,error}=await db.rpc('ack_external_boarding_dates',{
          p_id:record.id,p_calendar:link.calendar_id,p_event:link.google_event_id,
          p_prior_start:link.last_start_date,p_prior_checkout:link.last_checkout_date,p_seen_start:record.start_date,p_seen_checkout:record.end_date,
          p_next_start:next.start,p_next_checkout:next.checkout,p_change_admin:changeRecord
        });
        if(error) throw new Error('Could not commit snapshot');
        return data===true;
      }
    };
    const outcomes={};
    // A hard cap prevents a burst of writes and keeps the pilot within function limits.
    const settled=await Promise.allSettled(links.map(async row=>{
      const link={...row,boarding_record_id:row.id};
      const outcome=await syncPair(link,ports,apply,today);
      if(apply && (outcome==='review'||outcome==='retry'||outcome==='none')) {
        const status=outcome==='none' ? 'synced' : outcome;
        if(status!==row.sync_status) {
          const {error}=await db.from(table).update({sync_status:status,updated_at:new Date().toISOString()})
            .eq('id',row.id).eq('start_date',row.start_date).eq('end_date',row.end_date)
            .eq('last_start_date',row.last_start_date).eq('last_checkout_date',row.last_checkout_date);
          if(error) throw new Error('Could not record sync result');
        }
      }
      return outcome;
    }));
    for (const outcome of settled) {
      const key=outcome.status==='fulfilled' ? outcome.value : 'retry';
      outcomes[key]=(outcomes[key]||0)+1;
    }
    console.log('[boarding-calendar-sync]',JSON.stringify({ mode, newCandidates:candidates.length, outcomes }));
  } catch {
    // Do not log request errors or event/credential data.
    console.error('[boarding-calendar-sync] Run stopped; verify configuration and provider health.');
  }
}
