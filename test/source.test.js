import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GTFS_URL, MAX_AGE_MS, TimetableSource } from '../src/source.js';
import { FIXTURE_FILES, fakeFetch, fixtureArchive } from './helpers/gtfs.js';

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'aixenbus-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('the first refresh downloads, parses and caches the timetable under the data dir', async (t) => {
  const dataDir = await tempDir(t);
  const fetch = fakeFetch();
  const source = new TimetableSource({ dataDir, fetch });

  assert.deepEqual(await source.refresh(), { changed: false }, 'a first timetable is no change');
  assert.equal(fetch.calls[0].url, GTFS_URL);
  assert.equal(source.timetable.feed.version, 'T1');
  assert.deepEqual(await readFile(source.archivePath), fixtureArchive());
  const meta = JSON.parse(await readFile(source.metaPath, 'utf8'));
  assert.equal(meta.etag, '"v1"');
  assert.equal(meta.version, 'T1');
});

test('a restart loads the cached copy without any download', async (t) => {
  const dataDir = await tempDir(t);
  await new TimetableSource({ dataDir, fetch: fakeFetch() }).refresh();

  const fetch = fakeFetch();
  const restarted = new TimetableSource({ dataDir, fetch });
  assert.deepEqual(await restarted.ensureFresh(), { changed: false });
  assert.equal(restarted.timetable.feed.version, 'T1');
  assert.equal(fetch.calls.length, 0, 'the cache is less than a day old');
});

test('a day later, the ETag avoids downloading an unchanged timetable', async (t) => {
  const dataDir = await tempDir(t);
  let now = Date.UTC(2026, 11, 1);
  const fetch = fakeFetch();
  const source = new TimetableSource({ dataDir, fetch, now: () => now });
  await source.refresh();

  now += MAX_AGE_MS;
  assert.equal(source.isStale(), true);
  assert.deepEqual(await source.ensureFresh(), { changed: false });
  assert.equal(fetch.calls[1].options.headers['If-None-Match'], '"v1"');
  assert.equal(source.isStale(), false, 'checked again: fresh for another day');
});

test('a new timetable from the publisher is reported as a change', async (t) => {
  const dataDir = await tempDir(t);
  const source = new TimetableSource({ dataDir, fetch: fakeFetch() });
  await source.refresh();

  const feedInfo = FIXTURE_FILES['feed_info.txt'].map((line) => line.replace(',T1', ',T2'));
  source.fetch = fakeFetch(fixtureArchive({ 'feed_info.txt': feedInfo }), { etag: '"v2"' });
  assert.deepEqual(await source.refresh(), { changed: true });
  assert.equal(source.timetable.feed.version, 'T2');
});

test('offline, the cached copy stays in use', async (t) => {
  const dataDir = await tempDir(t);
  let now = Date.UTC(2026, 11, 1);
  const source = new TimetableSource({ dataDir, fetch: fakeFetch(), now: () => now });
  await source.refresh();

  now += 2 * MAX_AGE_MS;
  source.fetch = async () => {
    throw new Error('getaddrinfo ENOTFOUND');
  };
  assert.deepEqual(await source.ensureFresh(), { changed: false });
  assert.equal(source.timetable.feed.version, 'T1');
  await assert.rejects(source.refresh(), /download failed: getaddrinfo ENOTFOUND/);
});

test('without a cached copy, a failed download is an error', async (t) => {
  const dataDir = await tempDir(t);
  const source = new TimetableSource({
    dataDir,
    fetch: async () => new Response('Service Unavailable', { status: 503 }),
  });
  await assert.rejects(source.ensureFresh(), /HTTP 503/);
  assert.equal(source.timetable, null);
});

test('a broken download never replaces a working cache', async (t) => {
  const dataDir = await tempDir(t);
  const source = new TimetableSource({ dataDir, fetch: fakeFetch() });
  await source.refresh();

  source.fetch = async () => new Response('<html>maintenance</html>', { status: 200 });
  await assert.rejects(source.refresh(), /Not a ZIP/);
  assert.equal(source.timetable.feed.version, 'T1');
  assert.deepEqual(await readFile(source.archivePath), fixtureArchive());
});

test('a corrupted cache is downloaded again', async (t) => {
  const dataDir = await tempDir(t);
  const source = new TimetableSource({ dataDir, fetch: fakeFetch() });
  await source.refresh();
  await writeFile(source.archivePath, 'garbage');

  const fetch = fakeFetch();
  const restarted = new TimetableSource({ dataDir, fetch });
  assert.equal(await restarted.loadCache(), false);
  await restarted.ensureFresh();
  assert.equal(fetch.calls.length, 1);
  assert.equal(fetch.calls[0].options.headers['If-None-Match'], undefined);
  assert.equal(restarted.timetable.feed.version, 'T1');
});

test('concurrent refreshes share one download', async (t) => {
  const dataDir = await tempDir(t);
  const fetch = fakeFetch();
  const source = new TimetableSource({ dataDir, fetch });
  await Promise.all([source.refresh(), source.refresh(), source.refresh()]);
  assert.equal(fetch.calls.length, 1);
});
