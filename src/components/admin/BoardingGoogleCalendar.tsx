import { useState } from 'react';
import ExternalBoardingSync from './ExternalBoardingSync';
import { googleBoardingCalendarUrls } from '../../lib/boardingGoogleCalendar';

export default function BoardingGoogleCalendar() {
  const [shown, setShown] = useState(false);
  const links = googleBoardingCalendarUrls(import.meta.env.VITE_CLEVERDOG_BOARDING_CALENDAR_ID);
  const syncUi = import.meta.env.VITE_CLEVERDOG_EXTERNAL_SYNC_UI === 'on';
  return (
    <div className="space-y-4">
    {syncUi && <ExternalBoardingSync />}
    <section aria-labelledby="google-boarding-title" className="space-y-3 rounded-xl bg-white p-3 shadow sm:p-5">
      <div>
        <h2 id="google-boarding-title" className="text-xl font-bold">Pensionat · Google Kalender</h2>
        <p className="mt-1 text-sm text-gray-700">
          Visar samma pensionatskalender som ni redan använder. {syncUi ? 'Ändra kopplade datum i listan ovan eller i Google Kalender.' : 'Inga händelser kopieras, och ändringar görs i Google Kalender.'}
          Boxplanering och hunddagisets veckoschema är separata.
        </p>
      </div>
      {links ? <>
        <div className="flex flex-wrap gap-2">
          {!shown && <button type="button" onClick={() => setShown(true)} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Visa i admin</button>}
          <a href={links.embed} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-blue-800">
            Öppna pensionatskalendern i egen flik
          </a>
        </div>
        <p className="text-sm text-gray-600">Du behöver vara inloggad på ett Google-konto som redan har tillgång. Om vyn är tom eller inloggningen blockeras, öppna kalendern i egen flik.</p>
        {shown && <iframe
          title="Clever Dog – Pensionat (Google Kalender)"
          src={links.embed}
          referrerPolicy="no-referrer"
          className="h-[68vh] min-h-[440px] w-full rounded border border-gray-200"
        />}
      </> : <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Google Kalender är inte ansluten här än. Den interna kalendern fungerar som vanligt.</p>}
    </section>
    </div>
  );
}
