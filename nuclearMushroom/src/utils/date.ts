/**
 * "August 25", or "August 25, 2026" with `withYear`, from an ISO date
 * (`2026-08-25`) or date-time. Read as a local date, so it never shifts a day
 * across time zones.
 */
export const formatDate = (iso: string, { withYear = false } = {}) => {
  return parseIsoDate(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    ...(withYear && { year: 'numeric' }),
  });
};

/** "Dec 4, 7:08 PM" from an ISO date-time, in local time. */
export const formatShortDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Midnight of the same local day. */
export const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Midnight of the day `days` later (or earlier, if negative). */
export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** True if both dates fall on the same local day. */
export const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** "Tue" from a date. */
export const formatWeekday = (date: Date) =>
  date.toLocaleDateString('en-US', { weekday: 'short' });

/** The 1st of the date's month, at midnight. */
export const startOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1);

/** How many days the date's month has (28–31). */
export const daysInMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

/** True if both dates fall in the same month of the same year. */
export const isSameMonth = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

/** "August 2026" from a date. */
export const formatMonthYear = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

/** "Aug" from a date. */
export const formatMonthShort = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'short' });

/** "2026-08-25" from a date, in local time (not UTC like `toISOString`). */
export const toIsoDate = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

/** A local date from an ISO date (`2026-08-25`) or date-time; never shifts a day across time zones. */
export const parseIsoDate = (iso: string) => {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
};

/** "Aug 25 – Aug 28" for a span of days, or "Aug 25" when it's one day. */
export const formatDateRange = (startIso: string, endIso: string) => {
  const short = (iso: string) =>
    parseIsoDate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return startIso.slice(0, 10) === endIso.slice(0, 10)
    ? short(startIso)
    : `${short(startIso)} – ${short(endIso)}`;
};

/** How many days a span covers, both ends included: 1 for a one-day task. */
export const countDays = (startIso: string, endIso: string) =>
  Math.round((parseIsoDate(endIso).getTime() - parseIsoDate(startIso).getTime()) / 86_400_000) + 1;
