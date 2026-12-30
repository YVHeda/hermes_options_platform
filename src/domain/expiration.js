const DAY_MS = 86_400_000;
const EXPIRATION_HOUR = 16;

const newYorkClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** The New York wall-clock reading of an instant, expressed as if it were UTC milliseconds. */
function newYorkWallClock(instant) {
  const parts = Object.fromEntries(newYorkClock.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

function parseDate(dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  const midnight = match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
  if (!match || new Date(midnight).toISOString().slice(0, 10) !== dateString) {
    throw new Error(`Invalid expiration date: ${dateString}`);
  }
  return midnight;
}

/** The New York calendar date (YYYY-MM-DD) of an instant. */
export function newYorkDate(instant) {
  return new Date(newYorkWallClock(Number(instant))).toISOString().slice(0, 10);
}

/** 16:00 America/New_York on the given date, honouring daylight saving time. */
export function expirationInstant(dateString) {
  const wallClock = parseDate(dateString) + EXPIRATION_HOUR * 3_600_000;
  // DST changes happen at 02:00, so the offset at 16:00 UTC is also the offset at 16:00 New York.
  return new Date(wallClock + (wallClock - newYorkWallClock(wallClock)));
}

/** Fractional days until the expiration instant, never negative. */
export function daysToExpiration(dateString, now = Date.now()) {
  return Math.max(0, (expirationInstant(dateString).getTime() - Number(now)) / DAY_MS);
}

/** Whole New York calendar days until expiration, 0 on expiry day, never negative. */
export function calendarDaysToExpiration(dateString, now = Date.now()) {
  return Math.max(0, (parseDate(dateString) - parseDate(newYorkDate(now))) / DAY_MS);
}
