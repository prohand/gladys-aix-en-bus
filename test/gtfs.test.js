import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvRows } from '../src/gtfs/csv.js';
import { readZip } from '../src/gtfs/zip.js';
import {
  addDays,
  formatClock,
  formatGtfsDate,
  localDate,
  parseGtfsTime,
  serviceDayStart,
  weekday,
} from '../src/gtfs/time.js';
import { normalizeLine, normalizeName } from '../src/gtfs/timetable.js';
import { buildTimetable } from '../src/source.js';
import { CHRISTMAS, SUNDAY, TUESDAY, fixtureArchive, paris, zip } from './helpers/gtfs.js';

const timetable = buildTimetable(fixtureArchive());
const LINE_4 = { stationId: 'S-roto', routeId: 'R4', directionId: 0 };
const clocks = (departures) => departures.map((d) => formatClock(d.at));

test('readZip extracts the wanted entries only', () => {
  const archive = zip({ 'a.txt': 'alpha', 'folder/b.txt': 'bravo', 'c.txt': 'charlie' });
  const files = readZip(archive, (name) => name !== 'c.txt');
  assert.deepEqual([...files.keys()], ['a.txt', 'b.txt']);
  assert.equal(files.get('b.txt').toString(), 'bravo');
});

test('readZip refuses something that is not a ZIP', () => {
  assert.throws(() => readZip(Buffer.from('<html>Not found</html>')), /Not a ZIP/);
  assert.throws(() => readZip(Buffer.alloc(30)), /Not a ZIP/);
});

test('parseCsv handles quotes, doubled quotes, CRLF and a BOM', () => {
  const rows = parseCsv('﻿id,name\r\n1,"Zola, centre"\r\n2,"Le ""Cours"""\r\n\r\n');
  assert.deepEqual(rows, [
    { id: '1', name: 'Zola, centre' },
    { id: '2', name: 'Le "Cours"' },
  ]);
  assert.deepEqual(parseCsvRows('a,b\nc,d'), [
    ['a', 'b'],
    ['c', 'd'],
  ]);
  assert.deepEqual(parseCsv(undefined), []);
});

test('GTFS times may run past midnight', () => {
  assert.equal(parseGtfsTime('08:10:00'), 8 * 3600 + 600);
  assert.equal(parseGtfsTime('24:05:00'), 24 * 3600 + 300);
  assert.equal(parseGtfsTime('7:05'), 7 * 3600 + 300);
  assert.equal(parseGtfsTime(''), null);
});

test('date helpers follow the Paris calendar', () => {
  // 23:30 UTC on 30 November is already 1 December in Paris.
  assert.equal(localDate(Date.UTC(2026, 10, 30, 23, 30)), '20261201');
  assert.equal(addDays('20261231', 1), '20270101');
  assert.equal(addDays('20270301', -1), '20270228');
  assert.equal(weekday('20261201'), 1, 'Tuesday');
  assert.equal(weekday('20261206'), 6, 'Sunday');
  assert.equal(formatGtfsDate('20270630'), '30/06/2027');
  assert.equal(formatGtfsDate(''), '');
});

test('a service day starts at noon minus 12 hours, daylight saving days included', () => {
  assert.equal(serviceDayStart('20261201'), Date.UTC(2026, 10, 30, 23));
  // 28 March 2027: clocks go forward. Noon is 10:00 UTC, so the day "starts"
  // at 22:00 UTC the day before, an hour before the local midnight.
  assert.equal(serviceDayStart('20270328'), Date.UTC(2027, 2, 27, 22));
  assert.equal(formatClock(Date.UTC(2026, 11, 1, 7, 5)), '08:05');
});

test('names and line numbers match loosely', () => {
  assert.equal(normalizeName('Gare  Routière'), 'gare routiere');
  assert.equal(normalizeLine('08SP'), '8sp');
  assert.equal(normalizeLine('8 sp'), '8sp');
  assert.equal(normalizeLine('0'), '0');
});

test('the timetable groups boarding points under their station', () => {
  assert.equal(timetable.timeZone, 'Europe/Paris');
  assert.deepEqual(timetable.feed, { version: 'T1', startDate: '20261101', endDate: '20270630' });
  assert.equal(timetable.stopToStation.get('101'), 'S-roto');
  assert.equal(timetable.stopToStation.get('300'), '300', 'a stop without parent is a station');
});

test('findStations matches a name, a stop code, a stop id or part of a name', () => {
  const ids = (query) => timetable.findStations(query).map((station) => station.id);
  assert.deepEqual(ids('rotonde'), ['S-roto']);
  assert.deepEqual(ids('GARE ROUTIERE'), ['S-gare']);
  assert.deepEqual(ids('roto'), ['S-roto'], 'stop code');
  assert.deepEqual(ids('S-gare'), ['S-gare'], 'stop id');
  assert.deepEqual(ids('zola'), ['300'], 'part of a name');
  assert.deepEqual(ids('nowhere'), []);
  assert.deepEqual(ids('  '), []);
});

test('linesAt lists the departing lines, never a terminus', () => {
  const lines = timetable.linesAt('S-roto');
  assert.deepEqual(
    lines.map((line) => `${line.lineName}/${line.directionId} → ${line.destination}`),
    ["4/0 → Pôle d'Activités", '08SP/0 → Margueride'],
  );
  assert.deepEqual(
    timetable.linesAt('S-roto', ['8sp']).map((line) => line.routeId),
    ['R08SP'],
    'filtered by line name',
  );
  assert.deepEqual(timetable.linesAt('unknown'), []);
});

test('nextDepartures skips the trips without boarding and runs past midnight', () => {
  const departures = timetable.nextDepartures(LINE_4, paris(TUESDAY, '07:30:00'), 3);
  assert.deepEqual(clocks(departures), ['08:00', '23:50', '08:00']);
  assert.equal(departures[0].isLast, false);
  assert.equal(departures[1].isLast, true, 'the 23:50 is the last bus of the day');
  assert.equal(departures[2].serviceDate, '20261202');

  const gare = timetable.nextDepartures(
    { stationId: 'S-gare', routeId: 'R4', directionId: 0 },
    paris('2026-12-02', '00:01:00'),
    1,
  );
  assert.equal(gare[0].serviceDate, '20261201', 'the 24:05 belongs to the day before');
  assert.equal(formatClock(gare[0].at), '00:05');
});

test('nextDepartures follows the calendar and its exceptions', () => {
  const sundayLine = { stationId: 'S-roto', routeId: 'R08SP', directionId: 0 };
  assert.deepEqual(clocks(timetable.nextDepartures(sundayLine, paris(SUNDAY, '09:00:00'), 1)), [
    '10:00',
  ]);
  // Christmas: the Sunday service runs, the weekday one does not.
  assert.deepEqual(clocks(timetable.nextDepartures(sundayLine, paris(CHRISTMAS, '09:00:00'), 1)), [
    '10:00',
  ]);
  // No weekday service on Christmas day nor on the Saturday after: nothing
  // within the horizon (yesterday, today, tomorrow).
  assert.deepEqual(timetable.nextDepartures(LINE_4, paris(CHRISTMAS, '06:00:00'), 1), []);
  assert.deepEqual(timetable.nextDepartures({ ...LINE_4, routeId: 'nope' }, Date.now()), []);
});

test('isValidOn tells whether the feed covers a day', () => {
  assert.equal(timetable.isValidOn(paris(TUESDAY, '12:00:00')), true);
  assert.equal(timetable.isValidOn(paris('2027-07-01', '12:00:00')), false);
});

test('a GTFS without stop or trip is refused', () => {
  assert.throws(
    () => buildTimetable(fixtureArchive({ 'stops.txt': ['stop_id,stop_name'] })),
    /no stop/,
  );
});
