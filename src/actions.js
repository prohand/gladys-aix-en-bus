// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (manifest
// `actions` field), registered by src/app.js with `gladys.onAction(key, ...)`.
// The resolved message (multi-language object) is shown under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { formatGtfsDate } from './gtfs/time.js';
import { message } from './i18n.js';

const logger = createLogger({ name: 'actions' });

// How many stops the search lists (the message stays short).
const MAX_SEARCH_RESULTS = 8;

/**
 * Check the publisher for a new timetable now, then apply it (devices,
 * widget). Shared by the manifest action, the scene action and the widget
 * button. Never announces the new timetable as a scene event: it runs as the
 * result of an action, and a scene bound to that event could loop.
 */
export async function refreshTimetableNow(ctx) {
  const { changed } = await ctx.source.refresh();
  await ctx.applyTimetable({ changed, announce: false });
  return { changed, timetable: ctx.source.timetable };
}

function linesServed(timetable, station) {
  const names = [...new Set(timetable.linesAt(station.id).map((line) => line.lineName))];
  return names.sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
}

export const ACTIONS = {
  // "Search a stop": the exact names to type in the `stops` field, with the
  // lines departing from each.
  async search_stops(ctx, fields) {
    const timetable = ctx.source.timetable;
    if (!timetable) return message('timetable_missing');
    const query = String(fields.query ?? '').trim();
    logger.info(`Action search_stops <- "${query}"`);
    const stations = timetable.findStations(query);
    if (stations.length === 0) return message('stops_none', { query });
    const shown = stations
      .slice(0, MAX_SEARCH_RESULTS)
      .map((station) => `${station.name} (${linesServed(timetable, station).join(', ')})`);
    if (stations.length > MAX_SEARCH_RESULTS) {
      shown.push(`… +${stations.length - MAX_SEARCH_RESULTS}`);
    }
    return message('stops_found', { stops: shown.join(' ; ') });
  },

  // "Refresh the timetable": download the publisher's file now.
  async refresh_timetable(ctx) {
    logger.info('Action refresh_timetable');
    const { changed, timetable } = await refreshTimetableNow(ctx);
    return message(changed ? 'timetable_new' : 'timetable_current', {
      version: timetable.feed.version || '?',
      until: formatGtfsDate(timetable.feed.endDate) || '?',
    });
  },
};
