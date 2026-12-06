const serviceLabels: ReadonlyMap<string, string> = new Map([
  ['daycare', 'Hunddagis'],
  ['partTime', 'Hunddagis (deltid)'],
  ['singleDay', 'Hunddagis (enstaka dag)'],
  ['boarding', 'Hundpensionat'],
]);

type NoticeFields = {
  inquiryType: string;
  dogName: string;
  startDate: string;
  endDate: string;
};

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value ? '' : value;
}

export function buildBookingIntakeNotice(input: NoticeFields): URLSearchParams | null {
  const service = serviceLabels.get(input.inquiryType);
  if (!service) return null;
  const body = new URLSearchParams({
    'form-name': 'clever-dog-bokningsnotis',
    'bot-field': '',
    tjanst: service,
    status: 'Förfrågan, inte bekräftad',
  });
  const dogName = input.dogName.trim().replace(/\s+/gu, ' ');
  if (/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{0,59}$/u.test(dogName)) body.set('hund', dogName);
  const start = validDate(input.startDate);
  const end = input.inquiryType === 'boarding' ? validDate(input.endDate) : '';
  if (start) body.set('startdatum', start);
  if (end && (!start || end >= start)) body.set('slutdatum', end);
  return body;
}

export async function sendBookingIntakeNotice(
  input: NoticeFields,
  request: typeof fetch = fetch,
): Promise<void> {
  const body = buildBookingIntakeNotice(input);
  if (!body) return;
  const response = await request('/booking-intake-notice.html', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    keepalive: true,
  });
  if (!response.ok) throw new Error('Booking intake notice was not accepted');
}
