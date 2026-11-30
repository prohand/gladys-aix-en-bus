// End to end: the integration wired on the SDK's fake Gladys, as Gladys
// drives it (connection, discovery, polls, actions, widget, configuration).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { FRESHNESS_CHECK_MS, createApp } from '../src/app.js';
import { TimetableSource } from '../src/source.js';
import { FIXTURE_FILES, TUESDAY, fakeFetch, fixtureArchive, paris } from './helpers/gtfs.js';
import { setup } from './helpers/app.js';

const ROTONDE_4 = 'ext:test-integration:line-stop:S-roto_R4_0';

test('on connection, the configured lines are published and the status is green', async () => {
  const { gladys } = setup({ config: { stops: 'Rotonde' }, at: paris(TUESDAY, '07:50:00') });
  await gladys.connect();
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.external_id),
    [ROTONDE_4, 'ext:test-integration:line-stop:S-roto_R08SP_0'],
  );
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.ok(gladys.fake.widgetRefreshes.includes('next_departures'));
  await gladys.disconnect();
});

test('a poll publishes the countdowns and fires the departure trigger', async () => {
  const { gladys, clock } = setup({ config: { stops: 'Rotonde' }, at: paris(TUESDAY, '07:56:00') });
  await gladys.connect();
  const device = gladys.fake.discoveredDevices[0];
  assert.deepEqual(await gladys.fake.poll(device), { success: true });
  assert.equal(gladys.fake.lastState(`${ROTONDE_4}:next`), 4);
  assert.equal(gladys.fake.lastState(`${ROTONDE_4}:times`), '08:00 · 23:50 · 08:00');
  assert.deepEqual(
    gladys.fake.sceneEvents.map((event) => event.key),
    ['departure_soon'],
  );

  // A poll that is not due (refresh interval) publishes nothing.
  clock.at += 20_000;
  const before = gladys.fake.states.length;
  assert.deepEqual(await gladys.fake.poll(device), { success: true });
  assert.equal(gladys.fake.states.length, before);
  await gladys.disconnect();
});

test('a poll fails while the timetable is missing, and the status says why', async () => {
  const { gladys, source } = setup({ config: { stops: 'Rotonde' } });
  source.timetable = null;
  await gladys.connect();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /téléchargement des horaires/);
  const ack = await gladys.fake.poll({ external_id: ROTONDE_4 });
  assert.equal(ack.success, false);
  await gladys.disconnect();
});

test('a device whose line is gone from the timetable is skipped quietly', async () => {
  const { gladys } = setup();
  await gladys.connect();
  const ack = await gladys.fake.poll({ external_id: 'ext:test-integration:line-stop:S-roto_R9_0' });
  assert.deepEqual(ack, { success: true });
  await gladys.disconnect();
});

test('unknown stops and an expired timetable are reported in the status', async () => {
  const { gladys, clock } = setup({
    config: { stops: 'Rotonde, Nowhere' },
    at: paris(TUESDAY, '08:00:00'),
  });
  await gladys.connect();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.match(gladys.fake.connectionStatus.message.en, /Unknown stops: Nowhere/);

  clock.at = paris('2027-07-01', '08:00:00');
  await gladys.fake.configUpdated({ stops: 'Rotonde' });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.de, /30\/06\/2027/);
  await gladys.disconnect();
});

test('a new configuration re-publishes the devices', async () => {
  const { gladys } = setup({ config: { stops: 'Rotonde' } });
  await gladys.connect();
  await gladys.fake.configUpdated({ stops: 'Gare Routière', lines: '4' });
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => device.name),
    ["Gare Routière · Bus 4 → Pôle d'Activités", 'Gare Routière · Bus 4 → Val Saint André'],
  );
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  await gladys.disconnect();
});

test('the "Search a stop" action lists the matching stops and their lines', async () => {
  const { gladys, source } = setup();
  await gladys.connect();
  const found = await gladys.fake.action('search_stops', { query: 'rot' });
  assert.equal(found.data.message.fr, 'Arrêts trouvés : Rotonde (4, 08SP).');
  const none = await gladys.fake.action('search_stops', { query: 'xyz' });
  assert.equal(none.data.message.es, 'Ninguna parada coincide con «xyz».');
  source.timetable = null;
  const missing = await gladys.fake.action('search_stops', { query: 'rot' });
  assert.match(missing.data.message.en, /not downloaded yet/);
  await gladys.disconnect();
});

test('the "Refresh the timetable" action reports the version and validity', async () => {
  const { gladys, source } = setup();
  await gladys.connect();
  const ack = await gladys.fake.action('refresh_timetable', {});
  assert.equal(ack.data.message.fr, 'Horaires à jour : version T1, valables jusqu’au 30/06/2027.');
  source.nextChange = true;
  const changed = await gladys.fake.action('refresh_timetable', {});
  assert.match(changed.data.message.en, /^New timetable downloaded/);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires timetable_updated');
  await gladys.disconnect();
});

test('scene actions and the widget are reachable through Gladys', async () => {
  const { gladys } = setup({ config: { stops: 'Rotonde' }, at: paris(TUESDAY, '07:50:00') });
  await gladys.connect();
  const scene = await gladys.fake.sceneAction('get_next_departures', { device: ROTONDE_4 });
  assert.equal(scene.data.outputs.minutes, 10);
  const widget = await gladys.fake.widgetGet('next_departures', { language: 'fr' });
  assert.equal(widget.success, true);
  assert.equal(widget.data.content.components[0].type, 'card-list');
  const tap = await gladys.fake.widgetAction('next_departures', 'refresh', {});
  assert.equal(tap.success, true);
  await gladys.disconnect();
});

test('the daily check downloads a new timetable and announces it', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const dataDir = await mkdtemp(join(tmpdir(), 'aixenbus-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  let now = paris(TUESDAY, '08:00:00');
  const source = new TimetableSource({ dataDir, fetch: fakeFetch(), now: () => now });
  const gladys = createFakeGladys({ config: { stops: 'Rotonde' } });
  const app = createApp(gladys, { source, now: () => now });

  await gladys.connect();
  assert.equal(source.timetable.feed.version, 'T1', 'downloaded on the first connection');
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a first timetable is not news');

  const feedInfo = FIXTURE_FILES['feed_info.txt'].map((line) => line.replace(',T1', ',T2'));
  source.fetch = fakeFetch(fixtureArchive({ 'feed_info.txt': feedInfo }), { etag: '"v2"' });
  now += 25 * 60 * 60 * 1000;
  t.mock.timers.tick(FRESHNESS_CHECK_MS);
  await app.checkFreshness(); // the same check the timer ran, awaited here

  assert.equal(source.timetable.feed.version, 'T2');
  const events = gladys.fake.sceneEvents.filter((event) => event.key === 'timetable_updated');
  assert.ok(events.length >= 1);
  assert.equal(events[0].data.version, 'T2');
  await gladys.disconnect();
});

test('a failed first download leaves a red status, not a crash', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'aixenbus-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const source = new TimetableSource({
    dataDir,
    fetch: async () => {
      throw new Error('offline');
    },
  });
  const gladys = createFakeGladys({ config: {} });
  createApp(gladys, { source });
  await gladys.connect();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.discoveredDevices, []);
  await gladys.disconnect();
});
