// -----------------------------------------------------------------------------
// Device type: LINE AT A STOP
//
// One Gladys device per bus line, direction and stop the user follows: "Bus 4
// → Pôle d'Activités at Rotonde". It is what a passenger waits for, and what
// a scene needs ("when the 4 to Pôle d'Activités is 5 minutes away…").
//
// Its three read-only features are recomputed locally from the timetable at
// every poll:
//   - next      : minutes before the next departure;
//   - following : minutes before the one after;
//   - times     : the next departure times, "17:55 · 18:09 · 18:22".
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { formatClock } from '../gtfs/time.js';
import { splitList } from '../config.js';

export const DEVICE_TYPE = 'line-stop';

export const FEATURE = {
  NEXT: 'next',
  FOLLOWING: 'following',
  TIMES: 'times',
};

// The minute features count up to a day: "1440" reads "no departure within
// 24 hours" (a line that does not run tonight or on Sundays).
export const NO_DEPARTURE_MINUTES = 1440;
export const NO_DEPARTURE_TEXT = '–';

// How many departure times the `times` feature lists.
const TIMES_COUNT = 3;

// The rate limit of Gladys is 300 states a minute: 50 lines × 3 features
// stays well under it, and nobody follows 50 lines from home.
export const MAX_DEVICES = 50;

/**
 * Stable platform id of a line at a stop: GTFS stop (station) id, GTFS route
 * id and direction. These are the publisher's identifiers, never labels: a
 * renamed stop or line keeps its device, its history and its scenes.
 */
export function platformId({ stationId, routeId, directionId }) {
  return `${stationId}_${routeId}_${directionId}`;
}

export function lineIds(gladys, line) {
  return gladys.externalIds(DEVICE_TYPE, platformId(line));
}

/**
 * Find the line behind a device external_id (onPoll, scene actions,
 * widgets). Resolves null for a device that is not a line of this
 * integration, or whose stop is gone from the timetable.
 */
export function lineFromExternalId(gladys, timetable, externalId) {
  if (!timetable || typeof externalId !== 'string') return null;
  const prefix = gladys.externalIds(DEVICE_TYPE, '').device;
  if (!externalId.startsWith(prefix)) return null;
  const id = externalId.slice(prefix.length);
  const match = /^(.+)_([01])$/.exec(id);
  if (!match) return null;
  const [, rest, direction] = match;
  // Stop and route ids may both hold an underscore: try the known routes.
  for (const routeId of timetable.routes.keys()) {
    const suffix = `_${routeId}`;
    if (!rest.endsWith(suffix)) continue;
    const stationId = rest.slice(0, -suffix.length);
    if (!timetable.stations.has(stationId)) continue;
    const line = timetable.line({ stationId, routeId, directionId: Number(direction) });
    if (line) return line;
  }
  return null;
}

/**
 * The lines the configuration asks for: every line of the chosen stops,
 * restricted to the chosen line names when some are given.
 * @returns {{ lines: object[], unknownStops: string[], truncated: boolean }}
 */
export function configuredLines(timetable, config) {
  if (!timetable) return { lines: [], unknownStops: [], truncated: false };
  const lineFilter = splitList(config.lines);
  const unknownStops = [];
  const lines = [];
  const seen = new Set();
  for (const query of splitList(config.stops)) {
    const stations = timetable.findStations(query);
    if (stations.length === 0) {
      unknownStops.push(query);
      continue;
    }
    for (const station of stations) {
      for (const line of timetable.linesAt(station.id, lineFilter)) {
        const key = platformId(line);
        if (!seen.has(key)) {
          seen.add(key);
          lines.push(line);
        }
      }
    }
  }
  return {
    lines: lines.slice(0, MAX_DEVICES),
    unknownStops,
    truncated: lines.length > MAX_DEVICES,
  };
}

export function deviceName(line) {
  return `${line.stationName} · Bus ${line.lineName} → ${line.destination}`;
}

/**
 * The discovery payload of one line at a stop.
 */
export function buildDevice(gladys, line) {
  const ids = lineIds(gladys, line);
  const minutes = (name, key) => ({
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.DURATION,
    type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    unit: DEVICE_FEATURE_UNITS.MINUTES,
    min: 0,
    max: NO_DEPARTURE_MINUTES,
    read_only: true,
    has_feedback: false,
    // A countdown has no history worth keeping.
    keep_history: false,
  });
  return {
    name: deviceName(line),
    external_id: ids.device,
    // Polled every minute (the countdown moves every minute); the user's
    // refresh interval is applied by the poll dispatcher (createPoller).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: [
      minutes('Next departure', FEATURE.NEXT),
      minutes('Following departure', FEATURE.FOLLOWING),
      {
        name: 'Next times',
        external_id: ids.feature(FEATURE.TIMES),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
    ],
  };
}

export function minutesUntil(at, now) {
  return Math.max(0, Math.floor((at - now) / 60_000));
}

/**
 * What a line at a stop looks like right now.
 */
export function lineStatus(timetable, line, now) {
  const departures = timetable ? timetable.nextDepartures(line, now, TIMES_COUNT) : [];
  const zone = timetable?.timeZone;
  const [next, following] = departures;
  return {
    line,
    departures: departures.map((departure) => ({
      ...departure,
      minutes: minutesUntil(departure.at, now),
      time: formatClock(departure.at, zone),
    })),
    next: next ? Math.min(minutesUntil(next.at, now), NO_DEPARTURE_MINUTES) : NO_DEPARTURE_MINUTES,
    following: following
      ? Math.min(minutesUntil(following.at, now), NO_DEPARTURE_MINUTES)
      : NO_DEPARTURE_MINUTES,
    times:
      departures.length > 0
        ? departures.map((departure) => formatClock(departure.at, zone)).join(' · ')
        : NO_DEPARTURE_TEXT,
  };
}

/**
 * Publish the states of one line at a stop (only the changed ones).
 */
export async function publishLineStatus(gladys, status) {
  const ids = lineIds(gladys, status.line);
  await gladys.publishChangedStates(
    [
      { device_feature_external_id: ids.feature(FEATURE.NEXT), state: status.next },
      { device_feature_external_id: ids.feature(FEATURE.FOLLOWING), state: status.following },
      { device_feature_external_id: ids.feature(FEATURE.TIMES), text: status.times },
    ],
    // Re-send an unchanged value now and then, so it stays recently dated.
    { heartbeat: 30 * 60 * 1000 },
  );
}
