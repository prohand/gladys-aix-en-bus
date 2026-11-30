import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices, createPoller } from '../src/devices/index.js';
import {
  FEATURE,
  MAX_DEVICES,
  NO_DEPARTURE_MINUTES,
  NO_DEPARTURE_TEXT,
  configuredLines,
  lineFromExternalId,
  lineIds,
  lineStatus,
  publishLineStatus,
} from '../src/devices/lineStop.js';
import { normalizeConfig } from '../src/config.js';
import { buildTimetable } from '../src/source.js';
import { FIXTURE_FILES, TUESDAY, fixtureArchive, paris } from './helpers/gtfs.js';

const gladys = createFakeGladys();
const timetable = buildTimetable(fixtureArchive());
const config = normalizeConfig({ stops: 'Rotonde, Gare Routière' });

test('every line departing from the configured stops becomes a device', () => {
  const devices = buildDiscoveredDevices(gladys, timetable, config);
  assert.deepEqual(
    devices.map((device) => device.name),
    [
      "Rotonde · Bus 4 → Pôle d'Activités",
      'Rotonde · Bus 08SP → Margueride',
      "Gare Routière · Bus 4 → Pôle d'Activités",
      'Gare Routière · Bus 4 → Val Saint André',
    ],
  );
});

test('the line filter and the unknown stops are applied', () => {
  const { lines, unknownStops } = configuredLines(
    timetable,
    normalizeConfig({ stops: 'rotonde; Nowhere', lines: '8SP' }),
  );
  assert.deepEqual(
    lines.map((line) => line.routeId),
    ['R08SP'],
  );
  assert.deepEqual(unknownStops, ['Nowhere']);
  assert.deepEqual(configuredLines(null, config), {
    lines: [],
    unknownStops: [],
    truncated: false,
  });
});

test('the same line is published once when two names point to the same stop', () => {
  const { lines } = configuredLines(timetable, normalizeConfig({ stops: 'Rotonde, roto, S-roto' }));
  assert.equal(lines.length, 2);
});

test('the number of devices is capped', () => {
  // A network of 60 stops served by line 4, all matching "Stop".
  const stops = ['stop_id,stop_name,location_type'];
  const times = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence'];
  for (let i = 0; i < 60; i += 1) {
    stops.push(`P${i},Stop ${i},0`);
    times.push(
      `T1,08:${String(i).padStart(2, '0')}:00,08:${String(i).padStart(2, '0')}:00,P${i},${i}`,
    );
  }
  times.push('T1,09:30:00,09:30:00,P0,99');
  const big = buildTimetable(
    fixtureArchive({
      'stops.txt': stops,
      'stop_times.txt': times,
      'trips.txt': FIXTURE_FILES['trips.txt'],
    }),
  );
  const { lines, truncated } = configuredLines(big, normalizeConfig({ stops: 'stop' }));
  assert.equal(lines.length, MAX_DEVICES);
  assert.equal(truncated, true);
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks the payload like the host API does: external_id
  // prefix, known category/type/unit, poll_frequency, and the feature columns.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, timetable, config));
  assert.equal(fresh.fake.discoveredDevices.length, 4);
});

test('every feature carries the columns Gladys needs to create it', () => {
  // Gladys stores these columns NOT NULL: a missing one fails only when the
  // user clicks "Add" (HTTP 422 "t_device_feature.min cannot be null").
  for (const device of buildDiscoveredDevices(gladys, timetable, config)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('the devices are polled every minute', () => {
  for (const device of buildDiscoveredDevices(gladys, timetable, config)) {
    assert.equal(device.should_poll, true);
    assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
  }
});

test('external ids are built from GTFS ids, unique, and lead back to their line', () => {
  const lines = configuredLines(timetable, config).lines;
  const ids = lines.map((line) => lineIds(gladys, line).device);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'ext:test-integration:line-stop:S-roto_R4_0');
  for (const [index, id] of ids.entries()) {
    assert.deepEqual(lineFromExternalId(gladys, timetable, id), lines[index]);
  }
  assert.equal(lineFromExternalId(gladys, timetable, 'ext:other:line-stop:S-roto_R4_0'), null);
  assert.equal(
    lineFromExternalId(gladys, timetable, 'ext:test-integration:line-stop:S-roto_R4'),
    null,
  );
  assert.equal(
    lineFromExternalId(gladys, timetable, 'ext:test-integration:line-stop:S-x_R4_0'),
    null,
  );
  assert.equal(lineFromExternalId(gladys, null, ids[0]), null);
});

test('stop and route ids holding underscores still lead back to their line', () => {
  const rename = (lines) =>
    lines.map((line) => line.replaceAll('S-roto', 'S_roto').replaceAll('R4,', 'R_4,'));
  const tricky = buildTimetable(
    fixtureArchive({
      'stops.txt': rename(FIXTURE_FILES['stops.txt']),
      'routes.txt': rename(FIXTURE_FILES['routes.txt']),
      'trips.txt': rename(FIXTURE_FILES['trips.txt']),
    }),
  );
  const [line] = tricky.linesAt('S_roto');
  assert.equal(line.routeId, 'R_4');
  assert.deepEqual(lineFromExternalId(gladys, tricky, lineIds(gladys, line).device), line);
});

test('lineStatus counts the minutes and lists the next times', () => {
  const line = timetable.line({ stationId: 'S-roto', routeId: 'R4', directionId: 0 });
  const status = lineStatus(timetable, line, paris(TUESDAY, '07:52:30'));
  assert.equal(status.next, 7, 'whole minutes left');
  assert.equal(status.following, 957);
  assert.equal(status.times, '08:00 · 23:50 · 08:00');
  assert.equal(status.departures[1].isLast, true);
});

test('a line without any departure within the horizon says so', () => {
  const line = timetable.line({ stationId: 'S-roto', routeId: 'R08SP', directionId: 0 });
  const status = lineStatus(timetable, line, paris(TUESDAY, '12:00:00'));
  assert.equal(status.next, NO_DEPARTURE_MINUTES);
  assert.equal(status.following, NO_DEPARTURE_MINUTES);
  assert.equal(status.times, NO_DEPARTURE_TEXT);
});

test('the states are published once, then only when they change', async () => {
  const fresh = createFakeGladys();
  const line = timetable.line({ stationId: 'S-roto', routeId: 'R4', directionId: 0 });
  const ids = lineIds(fresh, line);
  await publishLineStatus(fresh, lineStatus(timetable, line, paris(TUESDAY, '07:52:10')));
  assert.equal(fresh.fake.lastState(ids.feature(FEATURE.NEXT)), 7);
  assert.equal(fresh.fake.states.length, 3);

  await publishLineStatus(fresh, lineStatus(timetable, line, paris(TUESDAY, '07:52:50')));
  assert.equal(fresh.fake.states.length, 3, 'nothing changed within the minute');

  await publishLineStatus(fresh, lineStatus(timetable, line, paris(TUESDAY, '07:53:10')));
  assert.equal(fresh.fake.states.length, 5, 'both countdowns moved, not the times');
  const times = fresh.fake.states.find(
    (s) => s.device_feature_external_id === ids.feature(FEATURE.TIMES),
  );
  assert.equal(times.text, '08:00 · 23:50 · 08:00');
});

test('the poller reads a device at the refresh interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const reads = [];
  const pollDevice = createPoller(async (device) => reads.push(device.external_id));
  const device = { external_id: 'ext:test-integration:line-stop:S-roto_R4_0' };
  const everyThreeMinutes = normalizeConfig({ poll_frequency: 180 });

  assert.equal(await pollDevice(device, everyThreeMinutes), true, 'the first poll reads');
  for (let minute = 1; minute < 3; minute += 1) {
    t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(await pollDevice(device, everyThreeMinutes), false, `skipped at ${minute} min`);
  }
  // Gladys' tick may land a little early: the read is still due.
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50);
  assert.equal(await pollDevice(device, everyThreeMinutes), true, 'read again at 3 min');
  assert.equal(reads.length, 2);
});

test('the poller retries a failed read at the next poll', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  let fail = true;
  const pollDevice = createPoller(async () => {
    if (fail) throw new Error('not yet');
  });
  const device = { external_id: 'x' };
  await assert.rejects(pollDevice(device, config), /not yet/);
  fail = false;
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
  assert.equal(await pollDevice(device, config), true);
});
