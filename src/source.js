// -----------------------------------------------------------------------------
// The timetable source: download, cache and reload of the network's GTFS.
//
// The Métropole Aix-Marseille-Provence publishes the Aix en bus timetable as
// open data (GTFS "AIXENBUS", Licence Ouverte v2.0) on transport.data.gouv.fr.
// The stable data.gouv.fr link below redirects to the publisher's current
// file, so a change of host or key on their side needs no new release.
//
// The archive (~2 MB) is kept under /data, the only writable volume, with an
// ETag: it is downloaded again only when the publisher changed it, checked
// once a day. When the network is down, the cached copy keeps working.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';
import { readZip } from './gtfs/zip.js';
import { GTFS_FILES, Timetable } from './gtfs/timetable.js';

const logger = createLogger({ name: 'timetable' });

export const GTFS_URL =
  'https://www.data.gouv.fr/api/1/datasets/r/9b44cd04-63b5-46e7-a1f8-d5c1c9151d5a';
export const DATASET_URL =
  'https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone';

const ARCHIVE_FILE = 'aixenbus-gtfs.zip';
const META_FILE = 'aixenbus-gtfs.json';
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
// A GTFS of a whole region is far smaller: refuse anything bigger.
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;

export function buildTimetable(archive) {
  return new Timetable(readZip(archive, (name) => GTFS_FILES.includes(name)));
}

export class TimetableSource {
  /**
   * @param {object} [options]
   * @param {string} [options.dataDir] writable directory (the /data volume)
   * @param {string} [options.url] GTFS archive URL
   * @param {typeof fetch} [options.fetch] injected in the tests
   * @param {() => number} [options.now] injected in the tests
   */
  constructor({
    dataDir = process.env.DATA_DIR || '/data',
    url = GTFS_URL,
    fetch = globalThis.fetch,
    now = Date.now,
  } = {}) {
    this.dataDir = dataDir;
    this.url = url;
    this.fetch = fetch;
    this.now = now;
    /** @type {Timetable | null} */
    this.timetable = null;
    this.meta = {};
    this.lastError = null;
    this.pending = null;
  }

  get archivePath() {
    return join(this.dataDir, ARCHIVE_FILE);
  }

  get metaPath() {
    return join(this.dataDir, META_FILE);
  }

  /**
   * Load the cached timetable, if any. Resolves true when one was loaded.
   */
  async loadCache() {
    try {
      const archive = await readFile(this.archivePath);
      this.meta = JSON.parse(await readFile(this.metaPath, 'utf8'));
      this.timetable = buildTimetable(archive);
      logger.info(`Cached timetable loaded (version ${this.timetable.feed.version || '?'})`);
      return true;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        logger.warn('The cached timetable cannot be read, it will be downloaded again', err);
      }
      this.meta = {};
      return false;
    }
  }

  /**
   * Is the cached copy older than a day (or missing)?
   */
  isStale() {
    return (
      !this.timetable || !this.meta.checkedAt || this.now() - this.meta.checkedAt >= MAX_AGE_MS
    );
  }

  /**
   * Check the publisher for a new timetable and load it.
   * Resolves `{ changed }`: true when a new timetable replaced a previous one.
   * Concurrent calls share the same download.
   */
  refresh() {
    if (!this.pending) {
      this.pending = this.#refresh().finally(() => {
        this.pending = null;
      });
    }
    return this.pending;
  }

  /**
   * Refresh only when the cached copy is stale. Never throws while a cached
   * copy is usable: a network failure then keeps the old timetable.
   */
  async ensureFresh() {
    if (!this.timetable) {
      await this.loadCache();
    }
    if (!this.isStale()) {
      return { changed: false };
    }
    try {
      return await this.refresh();
    } catch (err) {
      if (!this.timetable) throw err;
      logger.warn('Timetable check failed, the cached copy stays in use', err);
      return { changed: false };
    }
  }

  async #refresh() {
    const headers = {};
    if (this.timetable && this.meta.etag) {
      headers['If-None-Match'] = this.meta.etag;
    }
    let response;
    try {
      response = await this.fetch(this.url, {
        headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
    } catch (err) {
      this.lastError = err;
      throw new Error(`Timetable download failed: ${err.message}`, { cause: err });
    }

    if (response.status === 304 && this.timetable) {
      this.meta = { ...this.meta, checkedAt: this.now() };
      await this.#saveMeta();
      this.lastError = null;
      logger.info('Timetable unchanged since the last download');
      return { changed: false };
    }
    if (!response.ok) {
      this.lastError = new Error(`HTTP ${response.status}`);
      throw new Error(`Timetable download failed: HTTP ${response.status}`);
    }

    const archive = Buffer.from(await response.arrayBuffer());
    if (archive.length > MAX_ARCHIVE_BYTES) {
      throw new Error(`Timetable download refused: ${archive.length} bytes`);
    }
    // Parse before saving: a broken file never replaces a working cache.
    const timetable = buildTimetable(archive);
    const hash = createHash('sha256').update(archive).digest('hex');
    const changed = Boolean(this.timetable) && hash !== this.meta.hash;

    await mkdir(this.dataDir, { recursive: true });
    const temporary = `${this.archivePath}.tmp`;
    await writeFile(temporary, archive);
    await rename(temporary, this.archivePath);
    this.meta = {
      etag: response.headers.get('etag') ?? null,
      hash,
      version: timetable.feed.version,
      downloadedAt: this.now(),
      checkedAt: this.now(),
    };
    await this.#saveMeta();

    this.timetable = timetable;
    this.lastError = null;
    logger.info(
      `Timetable downloaded: version ${timetable.feed.version || '?'}, ` +
        `${timetable.stations.size} stops, valid until ${timetable.feed.endDate || '?'}`,
    );
    return { changed };
  }

  async #saveMeta() {
    await mkdir(this.dataDir, { recursive: true });
    await writeFile(this.metaPath, JSON.stringify(this.meta));
  }
}
