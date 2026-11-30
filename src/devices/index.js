// -----------------------------------------------------------------------------
// Device registry.
//
// The integration has one device type, the line at a stop (./lineStop.js):
// its devices are not fixed, they follow the stops and lines of the
// configuration and the timetable. This module builds the discovery list and
// dispatches the polls.
// -----------------------------------------------------------------------------

import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import { buildDevice, configuredLines } from './lineStop.js';

/**
 * Build the discovery payload for Gladys: one device per configured line.
 */
export function buildDiscoveredDevices(gladys, timetable, config) {
  return configuredLines(timetable, config).lines.map((line) => buildDevice(gladys, line));
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-minute runs now, so a 120 s interval does not slip to 180 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCIES.EVERY_MINUTES / 2;

/**
 * Create the `onPoll` dispatcher: run `read(device)` at the refresh interval
 * the user chose (`poll_frequency` config, in seconds).
 *
 * Gladys polls a device at a fixed pace, read once when the device is
 * created and at most once a minute (DEVICE_POLL_FREQUENCIES). The devices
 * declare that minute, and the slower interval of the config is applied here
 * by skipping the polls in between: the user can change it at any time,
 * without re-creating the devices.
 *
 * Resolves `true` when the device was read, `false` when the poll was
 * skipped. A read that throws is retried at the next poll.
 */
export function createPoller(read) {
  const lastReads = new Map();
  return async function pollDevice(device, config) {
    const now = Date.now();
    const lastRead = lastReads.get(device.external_id);
    if (
      lastRead !== undefined &&
      now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
    ) {
      return false;
    }
    await read(device);
    lastReads.set(device.external_id, now);
    return true;
  };
}
