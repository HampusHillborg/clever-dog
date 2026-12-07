import { useState } from 'react';
import { googleBoardingCalendarUrls } from '../../lib/boardingGoogleCalendar';

export default function BoardingGoogleCalendar() {
  const [shown, setShown] = useState(false);
  const boardingId = import.meta.env.VITE_CLEVERDOG_BOARDING_CALENDAR_ID;
  const daycareId = import.meta.env.VITE_CLEVERDOG_DAYCARE_CALENDAR_ID;
  const boarding = googleBoardingCalendarUrls(boardingId);
  const daycare = googleBoardingCalendarUrls(daycareId);
  const options = [
    ...(boarding && daycare ? [{ name: 'Båda', links: googleBoardingCalendarUrls(boardingId, daycareId)! }] : []),
    ...(boarding ? [{ name: 'Pensionat', links: boarding }] : []),
    ...(daycare ? [{ name: 'Hunddagis', links: daycare }] : []),
  ];
  const [selected, setSelected] = useState(options[0]?.name);
  const current = options.find(option => option.name === selected) ?? options[0];
  return (
    <section aria-labelledby="google-boarding-title" className="space-y-3 rounded-xl bg-white p-3 shadow sm:p-5">
      <div>
        <h2 id="google-boarding-title" className="text-xl font-bold">Clever Dog · Google Kalender</h2>
        <p className="mt-1 text-sm text-gray-700">
          Visa pensionat och hunddagis tillsammans eller var för sig. Det här är en visningsvy: inga händelser kopieras till boxplaneringen eller veckoschemat.
        </p>
      </div>
      {current ? <>
        {options.length > 1 && <div role="group" aria-label="Välj kalendrar att visa" className="flex flex-wrap gap-2">
          {options.map(option => <button key={option.name} type="button" aria-pressed={option.name === current.name}
            onClick={() => setSelected(option.name)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${option.name === current.name ? 'border-primary bg-primary text-white' : 'border-gray-300 text-gray-800'}`}>
            {option.name}
          </button>)}
        </div>}
        <div className="flex flex-wrap gap-2">
          {!shown && <button type="button" onClick={() => setShown(true)} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Visa i admin</button>}
          <a href={current.links.embed} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-blue-800">
            Öppna kalendervyn i egen flik
          </a>
        </div>
        <p className="text-sm text-gray-600">Du behöver vara inloggad på ett Google-konto som redan har tillgång. Om vyn är tom eller inloggningen blockeras, öppna kalendern i egen flik.</p>
        {shown && <iframe
          title={`Clever Dog · ${current.name} (Google Kalender)`}
          src={current.links.embed}
          referrerPolicy="no-referrer"
          className="h-[68vh] min-h-[440px] w-full rounded border border-gray-200"
        />}
      </> : <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Google Kalender är inte ansluten här än. Den interna kalendern fungerar som vanligt.</p>}
    </section>
  );
}
