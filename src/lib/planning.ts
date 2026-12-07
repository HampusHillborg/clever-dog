type CageAssignments = { id: string; dogs?: string[] };

const parseDate = (date: string) => new Date(date + 'T12:00:00Z');

export function shiftPlanningDate(date: string, days: number) {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function planningWeekDates(date: string) {
  const offset = (parseDate(date).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => shiftPlanningDate(date, i - offset));
}

export function planningWeekNumber(date: string) {
  const thursday = parseDate(planningWeekDates(date)[3]);
  const start = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - start) / 604_800_000) + 1;
}

export function formatPlanningDate(date: string, options?: Intl.DateTimeFormatOptions) {
  return parseDate(date).toLocaleDateString('sv-SE', { ...options, timeZone: 'UTC' });
}

export function assignPlanningDog<T extends CageAssignments>(cages: T[], targetId: string, dogId: string): T[] {
  if (!cages.some(cage => cage.id === targetId)) return cages;
  return cages.map(cage => {
    const dogs = (cage.dogs ?? []).filter(id => id !== dogId);
    if (cage.id === targetId) dogs.push(dogId);
    return { ...cage, dogs };
  });
}

export function copyPlanningAssignments<T extends CageAssignments>(cages: T[], excludedDogIds: ReadonlySet<string>): T[] {
  return cages.map(cage => ({
    ...cage,
    dogs: (cage.dogs ?? []).filter(id => !excludedDogIds.has(id)),
  }));
}
