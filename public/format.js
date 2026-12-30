const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const calendarDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

export const CONTRACT_SIZE = 100;
export const UNAVAILABLE = 'Unavailable';
const MINUS = '\u2212';
const known = Number.isFinite;

export const escapeHtml = (value) => String(value ?? '')
  .replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' })[char]);

/** A tiny positive price is not the same as zero, so it is not rounded down to $0.00. */
export function money(value) {
  if (!known(value)) return UNAVAILABLE;
  if (value > 0 && value < 0.005) return 'under $0.01';
  return usd.format(Math.abs(value) < 0.005 ? 0 : value).replace('-', MINUS);
}
export function signedMoney(value) {
  if (!known(value)) return UNAVAILABLE;
  if (Math.abs(value) < 0.005) return '$0.00';
  return `${value > 0 ? '+' : MINUS}${usd.format(Math.abs(value))}`;
}
/** The dollar amount for one contract of 100 shares. */
export function perContract(value) {
  if (!known(value)) return UNAVAILABLE;
  const total = Math.abs(value) * CONTRACT_SIZE;
  return total < 1 ? 'under $1' : wholeUsd.format(total);
}
export const percent = (value, digits = 1) => known(value) ? `${(value * 100).toFixed(digits)}%`.replace('-', MINUS) : UNAVAILABLE;
export const signedPercent = (value, digits = 0) => `${value > 0 ? '+' : ''}${percent(value, digits)}`;
export const signedPoints = (value) => `${value > 0 ? '+' : ''}${(value * 100).toFixed(0)}`.replace('-', MINUS);
export const decimal = (value, digits = 2) => known(value) ? value.toFixed(digits).replace(/^-(?=0\.?0*$)/, '').replace('-', MINUS) : UNAVAILABLE;
export const quantity = (value) => known(value) ? compact.format(value) : UNAVAILABLE;
/** Table cells use a dash for missing values so columns stay scannable. */
export const cell = (value, format) => known(value) ? format(value) : '<span class="missing" title="Unavailable">–</span>';

export function longDate(isoDate) {
  const at = Date.parse(`${isoDate}T00:00:00Z`);
  return known(at) ? calendarDate.format(at) : String(isoDate ?? UNAVAILABLE);
}

const DAY_MS = 86_400_000;
const newYorkDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' });
function newYorkDayNumber(instant) {
  const part = Object.fromEntries(newYorkDate.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(part.year, part.month - 1, part.day) / DAY_MS;
}
/** Fractional days, for calculations. */
export function remainingDays({ expiresAt }) {
  const at = Date.parse(expiresAt);
  return known(at) ? Math.max(0, (at - Date.now()) / DAY_MS) : null;
}
/** Whole New York calendar days, for display only. */
export function daysLabel({ expiresAt }) {
  const at = Date.parse(expiresAt);
  if (!known(at)) return 'days left unavailable';
  if (at <= Date.now()) return 'expired';
  const days = newYorkDayNumber(at) - newYorkDayNumber(Date.now());
  return days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}
export function duration(days) {
  if (!known(days)) return UNAVAILABLE;
  if (days <= 0) return 'at expiry';
  const minutes = Math.round(days * 1440);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (days < 2) return `${(days * 24).toFixed(1)} hours`;
  return `${Number(days.toFixed(1))} days`;
}

/** Timestamps without a stated zone are shown exactly as supplied, because converting them would mean guessing the zone. */
export const hasZone = (timestamp) => /\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp);
export function sourceTime(timestamp) {
  if (!timestamp) return 'time not supplied';
  const text = String(timestamp).trim();
  if (!hasZone(text) || !known(Date.parse(text))) return text;
  return new Date(text).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
}
export function sourceDate(timestamp) {
  if (!timestamp) return 'Not supplied';
  const text = String(timestamp).trim();
  if (hasZone(text) && known(Date.parse(text))) return new Date(text).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  return longDate(text.split(/[T ]/)[0]);
}
