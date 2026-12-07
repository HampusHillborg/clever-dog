const OPAQUE_CALENDAR_ID = /^[a-z0-9._-]{10,128}@group\.calendar\.google\.com$/i;

export function googleBoardingCalendarUrls(...rawIds: Array<string | undefined>) {
  const ids = [...new Set(rawIds.map(id => id?.trim()).filter((id): id is string => !!id && OPAQUE_CALENDAR_ID.test(id)))];
  if (!ids.length) return null;
  const embed = new URL('https://calendar.google.com/calendar/embed');
  embed.search = new URLSearchParams({ ctz: 'Europe/Stockholm', hl: 'sv', mode: 'AGENDA' }).toString();
  for (const id of ids) embed.searchParams.append('src', id);
  return { embed: embed.toString() };
}
