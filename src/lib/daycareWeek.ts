export const WEEKDAYS = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre'] as const;
export type DaycarePlan = 'fulltime' | 'parttime-2' | 'parttime-3' | 'parttime';
export type DaycareWeekRow = { id: string; name: string; plan: DaycarePlan; days: number[]; dogId?: string };

export const PLAN_LABELS: Record<DaycarePlan, string> = {
  fulltime: 'Heltid', 'parttime-2': 'Deltid 2 dagar', 'parttime-3': 'Deltid 3 dagar', parttime: 'Deltid · antal ej bestämt',
};

export const dayTarget = (plan: DaycarePlan) =>
  plan === 'fulltime' ? 5 : plan === 'parttime-3' ? 3 : plan === 'parttime-2' ? 2 : null;

export const normalizeDays = (days: number[]) =>
  [...new Set(days.filter(d => Number.isInteger(d) && d >= 0 && d < WEEKDAYS.length))].sort((a,b) => a-b);

export function rowStatus(row: DaycareWeekRow) {
  const count = normalizeDays(row.days).length;
  const target = dayTarget(row.plan);
  if (!count) return 'Saknar dagar';
  if (target === null) return 'Antal dagar ej bestämt';
  const difference = Math.abs(count - target);
  const days = difference === 1 ? '1 dag' : `${difference} dagar`;
  if (count < target) return `${days} kvar`;
  if (count > target) return `${days} för många`;
  return 'Planerad';
}

/** Recover only local rows not already linked or named in the shared draft. */
export function addMissingLocalRows(shared: DaycareWeekRow[], local: DaycareWeekRow[]) {
  const cleanName = (name: string) => name.trim().toLocaleLowerCase('sv-SE');
  const ids = new Set(shared.map(row => row.id));
  const names = new Set(shared.map(row => cleanName(row.name)));
  const dogIds = new Set(shared.flatMap(row => row.dogId ? [row.dogId] : []));
  return [...shared, ...local.filter(row => {
    const name = cleanName(row.name);
    if (ids.has(row.id) || names.has(name) || (row.dogId && dogIds.has(row.dogId))) return false;
    ids.add(row.id);
    names.add(name);
    if (row.dogId) dogIds.add(row.dogId);
    return true;
  })];
}

export function countByWeekday(rows: DaycareWeekRow[]) {
  return WEEKDAYS.map((_, day) => rows.filter(row => row.days.includes(day)).length);
}

export function importWeekRows(text: string, existing: DaycareWeekRow[], makeId: () => string) {
  const rows: DaycareWeekRow[] = [];
  const problems: number[] = [];
  const known = new Set(existing.map(row => row.name.trim().toLocaleLowerCase('sv-SE')));
  let duplicates = 0;
  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const cols = line.split(/[;\t]/).map(s => s.trim());
    const [name, rawPlan] = cols;
    if (i === 0 && name.toLocaleLowerCase('sv-SE') === 'hund' && rawPlan?.toLocaleLowerCase('sv-SE') === 'plats') return;
    const kind = rawPlan?.toLocaleLowerCase('sv-SE');
    const plan = kind === 'heltid' ? 'fulltime' : kind === 'deltid' ? 'parttime'
      : /^(deltid\s*)?2(\s*dagar)?$/.test(kind ?? '') ? 'parttime-2'
      : /^(deltid\s*)?3(\s*dagar)?$/.test(kind ?? '') ? 'parttime-3' : null;
    if (!name || name.length > 80 || !plan || cols.length !== 2) { problems.push(i+1); return; }
    const key = name.toLocaleLowerCase('sv-SE');
    if (known.has(key)) { duplicates++; return; }
    known.add(key);
    rows.push({ id: makeId(), name, plan, days: plan === 'fulltime' ? [0,1,2,3,4] : [] });
  });
  return { rows, problems, duplicates };
}

export function weekOverviewText(rows: DaycareWeekRow[]) {
  const clean = (text: string) => {
    const field = text.replace(/[\t\r\n]/g, ' ');
    return /^\s*[=+@-]/.test(field) ? "'" + field : field;
  };
  return [
    ['Hund', 'Plats', ...WEEKDAYS, 'Status'],
    ...rows.map(row => [clean(row.name), PLAN_LABELS[row.plan], ...WEEKDAYS.map((_, day) => row.days.includes(day) ? 'Ja' : ''), rowStatus(row)]),
    ['Planerade hundar per dag', '', ...countByWeekday(rows), ''],
  ].map(fields => fields.join('\t')).join('\n');
}
