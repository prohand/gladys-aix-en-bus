import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { lineIds, lineStatus } from '../src/devices/lineStop.js';
import { normalizeConfig } from '../src/config.js';
import { buildTimetable } from '../src/source.js';
import { DepartureAlerts, TRIGGERS, announceTimetable } from '../src/triggers.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { TUESDAY, fixtureArchive, paris } from './helpers/gtfs.js';
import { setup } from './helpers/app.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const timetable = buildTimetable(fixtureArchive());
const config = normalizeConfig({ alert_minutes: 5, last_departure_alert_minutes: 30 });
const LINE_4 = timetable.line({ stationId: 'S-roto', routeId: 'R4', directionId: 0 });

const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

// Run the alerts minute after minute, like the polls do.
async function runMinutes(gladys, alerts, from, minutes) {
  for (let minute = 0; minute < minutes; minute += 1) {
    const at = from + minute * 60_000;
    await alerts.evaluate(gladys, lineStatus(timetable, LINE_4, at), config, at);
  }
}

function assertDeclaredData(key, data) {
  // The core keeps the `fields` keys (filters) and the `variables` keys
  // (exposed to the scene): any other key would be silently dropped.
  const trigger = declarationOf('scene_triggers', key);
  const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
  for (const [name, value] of Object.entries(data)) {
    assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
    assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} is a primitive`);
  }
}

test('departure_soon fires once per departure, when the bus is close enough', async () => {
  const gladys = createFakeGladys();
  const alerts = new DepartureAlerts();
  await runMinutes(gladys, alerts, paris(TUESDAY, '07:40:00'), 20);
  const events = gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.DEPARTURE_SOON);
  assert.equal(events.length, 1, 'one event, not one per minute');
  assert.deepEqual(events[0].data, {
    device: lineIds(gladys, LINE_4).device,
    stop: 'Rotonde',
    line: '4',
    destination: "Pôle d'Activités",
    minutes: 5,
    time: '08:00',
  });
  assertDeclaredData(TRIGGERS.DEPARTURE_SOON, events[0].data);
});

test('last_departure_soon fires before the last bus of the day only', async () => {
  const gladys = createFakeGladys();
  const alerts = new DepartureAlerts();
  // The 08:00 is not the last bus: nothing.
  await runMinutes(gladys, alerts, paris(TUESDAY, '07:20:00'), 40);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.LAST_DEPARTURE_SOON).length,
    0,
  );
  // The 23:50 is: 30 minutes before, then the usual 5-minute alert.
  await runMinutes(gladys, alerts, paris(TUESDAY, '23:00:00'), 50);
  const last = gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.LAST_DEPARTURE_SOON);
  assert.equal(last.length, 1);
  assert.equal(last[0].data.minutes, 30);
  assert.equal(last[0].data.time, '23:50');
  assertDeclaredData(TRIGGERS.LAST_DEPARTURE_SOON, last[0].data);
});

test('an alert starting inside the window fires at once, and is not repeated', async () => {
  const gladys = createFakeGladys();
  const alerts = new DepartureAlerts();
  const at = paris(TUESDAY, '07:58:00');
  const status = lineStatus(timetable, LINE_4, at);
  assert.equal(await alerts.evaluate(gladys, status, config, at), 1);
  assert.equal(await alerts.evaluate(gladys, status, config, at), 0);
  assert.equal(gladys.fake.sceneEvents[0].data.minutes, 2);
});

test('a failed publication is logged, not retried every minute', async (t) => {
  const gladys = createFakeGladys();
  const alerts = new DepartureAlerts();
  t.mock.method(gladys, 'publishSceneEvent', async () => {
    throw new Error('429');
  });
  const at = paris(TUESDAY, '07:58:00');
  assert.equal(await alerts.evaluate(gladys, lineStatus(timetable, LINE_4, at), config, at), 0);
  assert.equal(await alerts.evaluate(gladys, lineStatus(timetable, LINE_4, at), config, at), 0);
  assert.equal(gladys.publishSceneEvent.mock.callCount(), 1);
});

test('timetable_updated carries the version and the validity', async () => {
  const gladys = createFakeGladys();
  await announceTimetable(gladys, timetable);
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, TRIGGERS.TIMETABLE_UPDATED);
  assert.deepEqual(event.data, {
    version: 'T1',
    valid_from: '01/11/2026',
    valid_until: '30/06/2027',
  });
  assertDeclaredData(TRIGGERS.TIMETABLE_UPDATED, event.data);
});

test('get_next_departures returns the declared outputs', async () => {
  const { gladys, ctx } = setup({ at: paris(TUESDAY, '07:52:10') });
  const outputs = await SCENE_ACTIONS.get_next_departures(ctx, {
    device: lineIds(gladys, LINE_4).device,
  });
  assert.deepEqual(outputs, {
    found: true,
    minutes: 7,
    time: '08:00',
    following_minutes: 957,
    following_time: '23:50',
    is_last: false,
    line: '4',
    stop: 'Rotonde',
    destination: "Pôle d'Activités",
  });
  const declared = keysOf(declarationOf('scene_actions', 'get_next_departures').outputs);
  assert.deepEqual(Object.keys(outputs).sort(), [...declared].sort());
});

test('get_next_departures says when no bus runs within 24 hours', async () => {
  const { gladys, ctx } = setup({ at: paris(TUESDAY, '12:00:00') });
  const line = timetable.line({ stationId: 'S-roto', routeId: 'R08SP', directionId: 0 });
  const outputs = await SCENE_ACTIONS.get_next_departures(ctx, {
    device: lineIds(gladys, line).device,
  });
  assert.equal(outputs.found, false);
  assert.equal(outputs.minutes, 1440);
  assert.equal(outputs.time, '');
});

test('get_next_departures fails for a device that is not a line', async () => {
  const { ctx } = setup();
  await assert.rejects(
    SCENE_ACTIONS.get_next_departures(ctx, { device: 'ext:other:thing' }),
    /Not a bus line/,
  );
  ctx.source.timetable = null;
  await assert.rejects(
    SCENE_ACTIONS.get_next_departures(ctx, { device: 'ext:other:thing' }),
    /not downloaded/,
  );
});

test('refresh_timetable returns the declared outputs and fires no scene event', async () => {
  // A scene bound to timetable_updated that refreshes the timetable would
  // loop: a refresh asked by an action never announces the new timetable.
  const { gladys, ctx, source } = setup({ at: paris(TUESDAY, '12:00:00') });
  source.nextChange = true;
  const outputs = await SCENE_ACTIONS.refresh_timetable(ctx, {});
  assert.deepEqual(outputs, { changed: true, version: 'T1', valid_until: '30/06/2027' });
  const declared = keysOf(declarationOf('scene_actions', 'refresh_timetable').outputs);
  assert.deepEqual(Object.keys(outputs).sort(), [...declared].sort());
  assert.equal(gladys.fake.sceneEvents.length, 0);
  assert.ok(gladys.fake.widgetRefreshes.length > 0, 'the widget is nudged');
});
