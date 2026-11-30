// -----------------------------------------------------------------------------
// Scene actions (SDK v0.14+, Gladys 5.1+).
//
// Each action declared in the manifest `scene_actions` field is handled here,
// keyed by that same `key`; src/app.js registers every entry with
// `gladys.onSceneAction(key, ...)`.
//
//   - get_next_departures : the next departures of a followed line, as
//     outputs the following actions of the scene read ("the 4 leaves in
//     {{minutes}} minutes" in a message, a condition on the minutes…);
//   - refresh_timetable   : download the publisher's timetable now.
//
// The rules that matter:
//   - `fields` arrive RESOLVED; a `"source": "devices"` field is the chosen
//     device external_id;
//   - resolve an object of the declared `outputs` (scalars only);
//   - throwing fails THIS action only: the scene logs it and continues;
//   - never fire a scene event as a consequence of a received action (see
//     refreshTimetableNow).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { refreshTimetableNow } from './actions.js';
import { lineFromExternalId, lineStatus } from './devices/lineStop.js';
import { formatGtfsDate } from './gtfs/time.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  async get_next_departures(ctx, fields) {
    logger.info(`Scene action get_next_departures <- ${fields.device}`);
    const timetable = ctx.source.timetable;
    if (!timetable) {
      throw new Error('The timetable is not downloaded yet');
    }
    const line = lineFromExternalId(ctx.gladys, timetable, fields.device);
    if (!line) {
      throw new Error(`Not a bus line of this integration: ${fields.device}`);
    }
    const status = lineStatus(timetable, line, ctx.now());
    const [next, following] = status.departures;
    return {
      found: Boolean(next),
      minutes: status.next,
      time: next?.time ?? '',
      following_minutes: status.following,
      following_time: following?.time ?? '',
      is_last: next?.isLast ?? false,
      line: line.lineName,
      stop: line.stationName,
      destination: next?.headsign || line.destination,
    };
  },

  async refresh_timetable(ctx) {
    logger.info('Scene action refresh_timetable');
    const { changed, timetable } = await refreshTimetableNow(ctx);
    return {
      changed,
      version: timetable.feed.version,
      valid_until: formatGtfsDate(timetable.feed.endDate),
    };
  },
};
