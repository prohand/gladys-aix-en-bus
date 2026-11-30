// -----------------------------------------------------------------------------
// Timetable of the network, built from the GTFS files, queried locally.
//
// Everything here is pure computation: once the GTFS is downloaded, the next
// departures of a stop are computed on the Gladys machine, every minute,
// without any network call.
//
// Vocabulary:
//   - a STATION groups the boarding points of one stop (the GTFS parent
//     station; a boarding point without parent is its own station). It is what
//     a passenger calls "the Rotonde stop";
//   - a LINE is a GTFS route ("3", "08SP"), run in two DIRECTIONS (0 and 1);
//   - a SERVICE DAY is the date a trip belongs to: a 25:10 departure runs at
//     01:10 the next morning.
// -----------------------------------------------------------------------------

import { parseCsv } from './csv.js';
import {
  DEFAULT_TIME_ZONE,
  addDays,
  localDate,
  parseGtfsTime,
  serviceDayStart,
  weekday,
} from './time.js';

// The GTFS files the timetable needs (the others, such as shapes.txt, are
// skipped when the archive is read).
export const GTFS_FILES = [
  'agency.txt',
  'feed_info.txt',
  'routes.txt',
  'stops.txt',
  'trips.txt',
  'stop_times.txt',
  'calendar.txt',
  'calendar_dates.txt',
];

const WEEKDAY_COLUMNS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

/**
 * Normalize a label for matching: lower case, no accents, single spaces.
 * "Gare Routière" and "gare routiere" match.
 */
export function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Normalize a line name for matching: "03SP", "3sp" and "3 SP" match, "3"
 * matches line "3" only.
 */
export function normalizeLine(value) {
  return normalizeName(value)
    .replace(/\s+/g, '')
    .replace(/^0+(?=.)/, '');
}

function mostFrequent(values) {
  const counts = new Map();
  let best = null;
  for (const value of values) {
    if (!value) continue;
    const count = (counts.get(value) ?? 0) + 1;
    counts.set(value, count);
    if (best === null || count > counts.get(best)) {
      best = value;
    }
  }
  return best;
}

export class Timetable {
  /**
   * @param {Map<string, Buffer|string>} files GTFS file name → content
   */
  constructor(files) {
    const agency = parseCsv(files.get('agency.txt'))[0] ?? {};
    this.timeZone = agency.agency_timezone || DEFAULT_TIME_ZONE;
    this.agencyName = agency.agency_name || '';

    const feedInfo = parseCsv(files.get('feed_info.txt'))[0] ?? {};
    this.feed = {
      version: feedInfo.feed_version || '',
      startDate: feedInfo.feed_start_date || '',
      endDate: feedInfo.feed_end_date || '',
    };

    this.#readRoutes(parseCsv(files.get('routes.txt')));
    this.#readStops(parseCsv(files.get('stops.txt')));
    this.#readServices(
      parseCsv(files.get('calendar.txt')),
      parseCsv(files.get('calendar_dates.txt')),
    );
    this.#readTrips(parseCsv(files.get('trips.txt')));
    this.#readStopTimes(parseCsv(files.get('stop_times.txt')));

    if (this.stations.size === 0 || this.trips.size === 0) {
      throw new Error('The GTFS holds no stop or no trip');
    }
    // The validity of the feed, when feed_info.txt does not tell it.
    if (!this.feed.startDate || !this.feed.endDate) {
      const dates = [...this.services.values()].flatMap((s) => [s.start, s.end]).filter(Boolean);
      dates.sort();
      this.feed.startDate ||= dates[0] ?? '';
      this.feed.endDate ||= dates.at(-1) ?? '';
    }
    this.activeCache = new Map();
  }

  #readRoutes(rows) {
    this.routes = new Map();
    for (const row of rows) {
      if (!row.route_id) continue;
      this.routes.set(row.route_id, {
        id: row.route_id,
        shortName: row.route_short_name || row.route_long_name || row.route_id,
        longName: row.route_long_name || '',
        color: row.route_color || '',
        // Not standard GTFS, but published by this network (and others built
        // with the same tool): the label of each direction.
        directionNames: [row.direction0_name || '', row.direction1_name || ''],
      });
    }
  }

  #readStops(rows) {
    this.stations = new Map();
    this.stopToStation = new Map();
    // Stations first: the boarding points refer to them.
    for (const row of rows) {
      if (row.location_type === '1') {
        this.stations.set(row.stop_id, this.#newStation(row));
      }
    }
    for (const row of rows) {
      if (row.location_type && row.location_type !== '0') continue;
      let stationId = row.parent_station;
      if (!stationId || !this.stations.has(stationId)) {
        stationId = row.stop_id;
        this.stations.set(stationId, this.#newStation(row));
      }
      const station = this.stations.get(stationId);
      if (row.stop_code) station.codes.add(normalizeName(row.stop_code));
      this.stopToStation.set(row.stop_id, stationId);
    }
  }

  #newStation(row) {
    return {
      id: row.stop_id,
      name: row.stop_name || row.stop_id,
      city: row.city_name || '',
      codes: new Set(row.stop_code ? [normalizeName(row.stop_code)] : []),
      lines: new Map(), // `${routeId}|${directionId}` → departures
    };
  }

  #readServices(calendarRows, exceptionRows) {
    this.services = new Map();
    const serviceOf = (id) => {
      if (!this.services.has(id)) {
        this.services.set(id, {
          days: null,
          start: '',
          end: '',
          added: new Set(),
          removed: new Set(),
        });
      }
      return this.services.get(id);
    };
    for (const row of calendarRows) {
      const service = serviceOf(row.service_id);
      service.days = WEEKDAY_COLUMNS.map((column) => row[column] === '1');
      service.start = row.start_date;
      service.end = row.end_date;
    }
    for (const row of exceptionRows) {
      const service = serviceOf(row.service_id);
      if (row.exception_type === '1') service.added.add(row.date);
      if (row.exception_type === '2') service.removed.add(row.date);
    }
  }

  #readTrips(rows) {
    this.trips = new Map();
    for (const row of rows) {
      if (!this.routes.has(row.route_id)) continue;
      this.trips.set(row.trip_id, {
        id: row.trip_id,
        routeId: row.route_id,
        serviceId: row.service_id,
        headsign: row.trip_headsign || '',
        directionId: row.direction_id === '1' ? 1 : 0,
        lastSequence: -1,
      });
    }
  }

  #readStopTimes(rows) {
    const visits = [];
    for (const row of rows) {
      const trip = this.trips.get(row.trip_id);
      const stationId = this.stopToStation.get(row.stop_id);
      if (!trip || !stationId) continue;
      const sequence = Number(row.stop_sequence);
      if (sequence > trip.lastSequence) trip.lastSequence = sequence;
      // pickup_type 1: nobody can board there, it is not a departure.
      if (row.pickup_type === '1') continue;
      const seconds = parseGtfsTime(row.departure_time || row.arrival_time);
      if (seconds === null) continue;
      visits.push({ trip, stationId, sequence, seconds, headsign: row.stop_headsign });
    }
    for (const { trip, stationId, sequence, seconds, headsign } of visits) {
      // The terminus of a trip is an arrival, not a departure.
      if (sequence === trip.lastSequence) continue;
      const station = this.stations.get(stationId);
      const key = `${trip.routeId}|${trip.directionId}`;
      if (!station.lines.has(key)) station.lines.set(key, []);
      station.lines.get(key).push({
        seconds,
        tripId: trip.id,
        serviceId: trip.serviceId,
        headsign: headsign || trip.headsign,
      });
    }
    for (const station of this.stations.values()) {
      for (const departures of station.lines.values()) {
        departures.sort((a, b) => a.seconds - b.seconds);
      }
    }
  }

  /**
   * Does the service run on this service day?
   */
  isActive(serviceId, gtfsDate) {
    const key = `${serviceId}|${gtfsDate}`;
    if (!this.activeCache.has(key)) {
      const service = this.services.get(serviceId);
      let active = false;
      if (service) {
        if (service.removed.has(gtfsDate)) active = false;
        else if (service.added.has(gtfsDate)) active = true;
        else
          active =
            service.days !== null &&
            gtfsDate >= service.start &&
            gtfsDate <= service.end &&
            service.days[weekday(gtfsDate)];
      }
      this.activeCache.set(key, active);
    }
    return this.activeCache.get(key);
  }

  /**
   * Stations matching what a user typed: a stop id, a stop code, or a name
   * (an exact name first, otherwise every name containing the text).
   */
  findStations(query) {
    const raw = String(query ?? '').trim();
    if (!raw) return [];
    if (this.stations.has(raw)) return [this.stations.get(raw)];
    const wanted = normalizeName(raw);
    if (!wanted) return [];
    const all = [...this.stations.values()].filter((station) => station.lines.size > 0);
    const exact = all.filter(
      (station) => normalizeName(station.name) === wanted || station.codes.has(wanted),
    );
    if (exact.length > 0) return exact;
    return all
      .filter((station) => normalizeName(station.name).includes(wanted))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  /**
   * The lines (route + direction) departing from a station, optionally
   * restricted to some line names.
   * @param {string} stationId
   * @param {string[]} [lineFilter] line names as typed by the user
   */
  linesAt(stationId, lineFilter = []) {
    const station = this.stations.get(stationId);
    if (!station) return [];
    const wanted = new Set(lineFilter.map(normalizeLine).filter(Boolean));
    const lines = [];
    for (const [key, departures] of station.lines) {
      const [routeId, direction] = key.split('|');
      const route = this.routes.get(routeId);
      if (wanted.size > 0 && !wanted.has(normalizeLine(route.shortName))) continue;
      const directionId = Number(direction);
      lines.push({
        stationId,
        stationName: station.name,
        routeId,
        lineName: route.shortName,
        color: route.color,
        directionId,
        destination:
          mostFrequent(departures.map((d) => d.headsign)) ||
          route.directionNames[directionId] ||
          route.longName,
      });
    }
    return lines.sort(
      (a, b) =>
        a.lineName.localeCompare(b.lineName, 'fr', { numeric: true }) ||
        a.directionId - b.directionId,
    );
  }

  /**
   * One line of one station, or null when the timetable does not know it.
   */
  line({ stationId, routeId, directionId }) {
    return (
      this.linesAt(stationId).find(
        (line) => line.routeId === routeId && line.directionId === directionId,
      ) ?? null
    );
  }

  /**
   * The next departures of a line from a station, after `now`.
   * @returns {{ at: number, serviceDate: string, tripId: string, headsign: string, isLast: boolean }[]}
   */
  nextDepartures({ stationId, routeId, directionId }, now, count = 3) {
    const departures = this.stations.get(stationId)?.lines.get(`${routeId}|${directionId}`);
    if (!departures) return [];
    const today = localDate(now, this.timeZone);
    const found = [];
    // Yesterday for the trips past midnight, tomorrow for the late evening.
    for (const serviceDate of [addDays(today, -1), today, addDays(today, 1)]) {
      const start = serviceDayStart(serviceDate, this.timeZone);
      const running = departures.filter((d) => this.isActive(d.serviceId, serviceDate));
      running.forEach((departure, index) => {
        const at = start + departure.seconds * 1000;
        if (at >= now) {
          found.push({
            at,
            serviceDate,
            tripId: departure.tripId,
            headsign: departure.headsign,
            isLast: index === running.length - 1,
          });
        }
      });
    }
    return found.sort((a, b) => a.at - b.at).slice(0, count);
  }

  /**
   * Is the feed valid on the day of `now`?
   */
  isValidOn(now) {
    const today = localDate(now, this.timeZone);
    return (
      (!this.feed.startDate || today >= this.feed.startDate) &&
      (!this.feed.endDate || today <= this.feed.endDate)
    );
  }
}
