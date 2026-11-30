// -----------------------------------------------------------------------------
// Time helpers for GTFS schedules, without any date library.
//
// A GTFS time ("25:10:00") counts from "noon minus 12 h" of the service day,
// in the agency time zone: it can go past 24:00 for a trip that started the
// day before. The local midnight of a service day is computed through the
// time zone offset at its noon, which is what the GTFS reference prescribes
// (and stays right on the daylight saving days).
// -----------------------------------------------------------------------------

export const DEFAULT_TIME_ZONE = 'Europe/Paris';

const DAY_MS = 24 * 60 * 60 * 1000;
const formatters = new Map();

function formatter(timeZone, options) {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.DateTimeFormat('en-GB', { timeZone, ...options }));
  }
  return formatters.get(key);
}

function parts(date, timeZone, options) {
  const result = {};
  for (const { type, value } of formatter(timeZone, options).formatToParts(date)) {
    result[type] = value;
  }
  return result;
}

/**
 * Parse a GTFS time "HH:MM:SS" (hours may exceed 23) into seconds.
 * @returns {number | null}
 */
export function parseGtfsTime(value) {
  const match = /^(\d{1,3}):(\d{2})(?::(\d{2}))?$/.exec(value ?? '');
  if (!match) {
    return null;
  }
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

/**
 * Local calendar date of an instant, as a GTFS date "YYYYMMDD".
 */
export function localDate(instant, timeZone = DEFAULT_TIME_ZONE) {
  const p = parts(new Date(instant), timeZone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return `${p.year}${p.month}${p.day}`;
}

/**
 * Shift a GTFS date by a number of days.
 */
export function addDays(gtfsDate, days) {
  const date = new Date(
    Date.UTC(
      Number(gtfsDate.slice(0, 4)),
      Number(gtfsDate.slice(4, 6)) - 1,
      Number(gtfsDate.slice(6, 8)) + days,
    ),
  );
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

/**
 * Day of the week of a GTFS date, 0 = Monday … 6 = Sunday.
 */
export function weekday(gtfsDate) {
  const day = new Date(
    Date.UTC(
      Number(gtfsDate.slice(0, 4)),
      Number(gtfsDate.slice(4, 6)) - 1,
      Number(gtfsDate.slice(6, 8)),
    ),
  ).getUTCDay();
  return (day + 6) % 7;
}

// Offset of the time zone at an instant, in milliseconds (UTC+1 → 3600000).
function offsetAt(instant, timeZone) {
  const p = parts(new Date(instant), timeZone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * Instant (ms) of "noon minus 12 h" of a service day: GTFS times count from it.
 */
export function serviceDayStart(gtfsDate, timeZone = DEFAULT_TIME_ZONE) {
  const noonUtc = Date.UTC(
    Number(gtfsDate.slice(0, 4)),
    Number(gtfsDate.slice(4, 6)) - 1,
    Number(gtfsDate.slice(6, 8)),
    12,
  );
  const localNoon = noonUtc - offsetAt(noonUtc, timeZone);
  return localNoon - DAY_MS / 2;
}

/**
 * Local "HH:MM" of an instant.
 */
export function formatClock(instant, timeZone = DEFAULT_TIME_ZONE) {
  const p = parts(new Date(instant), timeZone, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `${p.hour}:${p.minute}`;
}

/**
 * "YYYYMMDD" → "DD/MM/YYYY", the way the dates read in France.
 */
export function formatGtfsDate(gtfsDate) {
  if (!/^\d{8}$/.test(gtfsDate ?? '')) {
    return '';
  }
  return `${gtfsDate.slice(6, 8)}/${gtfsDate.slice(4, 6)}/${gtfsDate.slice(0, 4)}`;
}
