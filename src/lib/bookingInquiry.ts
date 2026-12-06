const services = ['daycare', 'partTime', 'singleDay', 'boarding', 'socialWalk', 'question'];
const datedServices = ['daycare', 'partTime', 'singleDay', 'boarding'];

const isDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === value;
};

export function getInquiryDates(service: string, startDate: string, endDate: string):
  | { ok: true; startDate: string; endDate: string }
  | { ok: false; error: 'service' | 'startDate' | 'endDate' | 'dateOrder' } {
  if (!services.includes(service)) return { ok: false, error: 'service' };
  if (!datedServices.includes(service)) return { ok: true, startDate: '', endDate: '' };
  if (!isDate(startDate)) return { ok: false, error: 'startDate' };
  if (service !== 'boarding') return { ok: true, startDate, endDate: '' };
  if (!isDate(endDate)) return { ok: false, error: 'endDate' };
  if (endDate < startDate) return { ok: false, error: 'dateOrder' };
  return { ok: true, startDate, endDate };
}

type Submission = {
  save: () => Promise<unknown>;
  emailStaff: () => Promise<unknown>;
  emailReceipt: () => Promise<unknown>;
  notify?: () => Promise<unknown>;
};

const attempt = (fn: () => Promise<unknown>) => Promise.resolve().then(fn);

/** An inquiry is received when either staff delivery channel confirms acceptance. */
export async function submitInquiry({ save, emailStaff, emailReceipt, notify }: Submission) {
  const [database, staffMail] = await Promise.allSettled([attempt(save), attempt(emailStaff)]);
  if (database.status === 'rejected' && staffMail.status === 'rejected') {
    throw new Error('Neither intake channel accepted the inquiry');
  }
  if (database.status === 'rejected') console.warn('Inquiry accepted by mail; database save failed');
  if (staffMail.status === 'rejected') console.warn('Inquiry accepted by database; staff email failed');

  // Receipt and the calendar intake notice are secondary; failing either
  // must not tell customers to resend an already-received inquiry.
  for (const [label, send] of [['receipt', emailReceipt], ['calendar notice', notify]] as const) {
    if (send) void attempt(send).catch(() => console.warn(`Inquiry ${label} failed`));
  }
}
