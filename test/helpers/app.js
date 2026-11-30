// The integration wired on the SDK's fake Gladys, with the fixture timetable
// already loaded: no network, no disk.

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../../src/app.js';
import { normalizeConfig } from '../../src/config.js';
import { buildTimetable } from '../../src/source.js';
import { fixtureArchive } from './gtfs.js';

export function fakeSource(timetable = buildTimetable(fixtureArchive())) {
  const source = {
    timetable,
    refreshes: 0,
    nextChange: false,
    async loadCache() {
      return Boolean(this.timetable);
    },
    async ensureFresh() {
      return { changed: false };
    },
    async refresh() {
      this.refreshes += 1;
      const changed = this.nextChange;
      this.nextChange = false;
      return { changed };
    },
  };
  return source;
}

/**
 * @param {object} [options]
 * @param {Record<string, unknown>} [options.config] the user configuration
 * @param {object[]} [options.devices] the devices the user created
 * @param {number} [options.at] the current instant
 */
export function setup({ config = {}, devices = [], at = Date.now(), source = fakeSource() } = {}) {
  const gladys = createFakeGladys({ config, devices });
  const clock = { at };
  const ctx = createApp(gladys, { source, now: () => clock.at });
  ctx.config = normalizeConfig(config);
  return { gladys, ctx, clock, source };
}
