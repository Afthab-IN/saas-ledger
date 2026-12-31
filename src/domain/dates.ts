/** The demo runs on a fixed clock so seeded data, screenshots and tests never drift. */
export const DEMO_TODAY = '2026-12-31';

const DAY = 86_400_000;

/** Parse YYYY-MM-DD as a UTC midnight timestamp. */
export function toMs(date: string): number {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) throw new Error(`Bad date: ${date}`);
  return Date.UTC(y, m - 1, d);
}

export function toIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return toIso(toMs(date) + days * DAY);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / DAY);
}

/** Add whole months, clamping to the last day of a shorter month (31 Jan + 1 month = 28 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return toIso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
}

/** YYYY-MM of a date. */
export const monthKey = (date: string) => date.slice(0, 7);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "8 Jan 2027", or "8 Jan" when `short`. */
export function formatDate(date: string, short = false): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return short ? `${d} ${MONTHS[m - 1]}` : `${d} ${MONTHS[m - 1]} ${y}`;
}

export function monthLabel(key: string, withYear = false): string {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return withYear ? `${MONTHS[m - 1]} ${y}` : (MONTHS[m - 1] ?? '');
}
