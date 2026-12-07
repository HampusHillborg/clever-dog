const OPAQUE_CALENDAR_ID = /^[a-z0-9._-]{10,128}@group\.calendar\.google\.com$/i;

export function googleBoardingCalendarUrls(rawId: string | undefined) {
  const id = rawId?.trim();
  if (!id || !OPAQUE_CALENDAR_ID.test(id)) return null;
  const embed = new URL('https://calendar.google.com/calendar/embed');
  embed.search = new URLSearchParams({ src: id, ctz: 'Europe/Stockholm', hl: 'sv', mode: 'AGENDA' }).toString();
  return { embed: embed.toString() };
}
