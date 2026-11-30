// -----------------------------------------------------------------------------
// Scene triggers (SDK v0.14+, Gladys 5.1+), declared in the manifest
// `scene_triggers` field and fired with `gladys.publishSceneEvent`.
//
//   - departure_soon      : the next bus of a followed line is N minutes away
//                           (N = `alert_minutes` in the configuration);
//   - last_departure_soon : the LAST bus of the day of a followed line is N
//                           minutes away (N = `last_departure_alert_minutes`);
//   - timetable_updated   : the publisher released a new timetable.
//
// One event per departure, never one per poll: a departure already announced
// is remembered (by trip and service day) until it has left.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { lineIds } from './devices/lineStop.js';
import { formatGtfsDate } from './gtfs/time.js';

const logger = createLogger({ name: 'triggers' });

// Trigger keys, as declared in the manifest. Keys are forever: scenes store them.
export const TRIGGERS = {
  DEPARTURE_SOON: 'departure_soon',
  LAST_DEPARTURE_SOON: 'last_departure_soon',
  TIMETABLE_UPDATED: 'timetable_updated',
};

export const SCENE_TRIGGER_KEYS = Object.values(TRIGGERS);

function eventData(gladys, status, departure) {
  const { line } = status;
  return {
    device: lineIds(gladys, line).device,
    stop: line.stationName,
    line: line.lineName,
    destination: departure.headsign || line.destination,
    minutes: departure.minutes,
    time: departure.time,
  };
}

export class DepartureAlerts {
  constructor() {
    // `${trigger}|${device}|${trip}|${service day}` → departure instant.
    this.announced = new Map();
  }

  /**
   * Fire the departure triggers due for a line status (see lineStatus).
   * Resolves the number of events fired.
   */
  async evaluate(gladys, status, config, now) {
    this.#forgetDeparted(now);
    const [next] = status.departures;
    if (!next) return 0;
    const device = lineIds(gladys, status.line).device;
    let fired = 0;

    const due = [[TRIGGERS.DEPARTURE_SOON, config.alert_minutes]];
    if (next.isLast) {
      due.push([TRIGGERS.LAST_DEPARTURE_SOON, config.last_departure_alert_minutes]);
    }
    for (const [trigger, threshold] of due) {
      if (next.minutes > threshold) continue;
      const key = `${trigger}|${device}|${next.tripId}|${next.serviceDate}`;
      if (this.announced.has(key)) continue;
      // Remembered before the call: a failed publication is not retried every
      // minute until the bus leaves (the core admits 300 events a minute).
      this.announced.set(key, next.at);
      try {
        await gladys.publishSceneEvent(trigger, eventData(gladys, status, next));
        fired += 1;
      } catch (err) {
        logger.error(`Scene event ${trigger} failed`, err);
      }
    }
    return fired;
  }

  #forgetDeparted(now) {
    for (const [key, at] of this.announced) {
      if (at < now) this.announced.delete(key);
    }
  }
}

/**
 * Announce a new timetable. Never called as the result of a scene action:
 * a scene bound to this event that refreshes the timetable would loop.
 */
export async function announceTimetable(gladys, timetable) {
  try {
    await gladys.publishSceneEvent(TRIGGERS.TIMETABLE_UPDATED, {
      version: timetable.feed.version,
      valid_from: formatGtfsDate(timetable.feed.startDate),
      valid_until: formatGtfsDate(timetable.feed.endDate),
    });
  } catch (err) {
    logger.error(`Scene event ${TRIGGERS.TIMETABLE_UPDATED} failed`, err);
  }
}
