// -----------------------------------------------------------------------------
// Dashboard widgets (SDK v0.14+, Gladys 5.1+).
//
// `next_departures`: the board of a bus stop, on the Gladys dashboard. One
// row per followed line, soonest first: line and destination, stop and the
// next times, and a badge with the minutes left. Below, the validity of the
// timetable and a button to refresh it.
//
// Each entry of WIDGETS is keyed by the widget `key` and exposes:
//   - get(ctx, { settings, language, units }): the content, registered by
//     src/app.js with `gladys.onWidgetGet(key, ...)`;
//   - action(ctx, { actionKey, params, settings }): a tapped `button`,
//     registered with `gladys.onWidgetAction`.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { refreshTimetableNow } from './actions.js';
import {
  DEVICE_TYPE,
  NO_DEPARTURE_TEXT,
  configuredLines,
  lineFromExternalId,
  lineStatus,
} from './devices/lineStop.js';
import { formatGtfsDate } from './gtfs/time.js';
import { LANGUAGES, message } from './i18n.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const NEXT_DEPARTURES_WIDGET = 'next_departures';

// Keys of the `button` actions the content declares.
const ACTIONS = { REFRESH: 'refresh' };

// A list card shows at most 8 rows.
const MAX_ROWS = 8;

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * The lines the widget shows: the devices the user created, or, before any
 * is created, the lines of the configuration.
 */
export function widgetLines(ctx) {
  const timetable = ctx.source.timetable;
  if (!timetable) return [];
  const prefix = ctx.gladys.externalIds(DEVICE_TYPE, '').device;
  const created = (ctx.gladys.devices ?? [])
    .filter((device) => device.external_id?.startsWith(prefix))
    .map((device) => lineFromExternalId(ctx.gladys, timetable, device.external_id))
    .filter(Boolean);
  return created.length > 0 ? created : configuredLines(timetable, ctx.config).lines;
}

function badge(status, config) {
  const [next] = status.departures;
  if (!next) return { text: NO_DEPARTURE_TEXT, color: WIDGET_COLORS.NEUTRAL };
  if (next.minutes === 0) return { text: message('widget_now'), color: WIDGET_COLORS.DANGER };
  const text = next.minutes < 60 ? `${next.minutes} min` : next.time;
  const color = next.minutes <= config.alert_minutes ? WIDGET_COLORS.WARNING : WIDGET_COLORS.INFO;
  return { text, color };
}

function subtitle(status) {
  const { line, departures } = status;
  const last = message('widget_last');
  const noDeparture = message('widget_no_departure');
  const result = {};
  for (const language of LANGUAGES) {
    const times =
      departures.length > 0
        ? departures.map((d) => d.time).join(' · ') +
          (departures[0].isLast ? ` (${last[language]})` : '')
        : noDeparture[language];
    result[language] = `${line.stationName} · ${times}`;
  }
  return result;
}

function timetableStatus(timetable, now) {
  const until = formatGtfsDate(timetable.feed.endDate) || '?';
  const valid = timetable.isValidOn(now);
  return {
    label: message('widget_timetable'),
    icon: 'calendar',
    value: message(valid ? 'widget_valid_until' : 'widget_expired', { until }),
    color: valid ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
  };
}

export const WIDGETS = {
  [NEXT_DEPARTURES_WIDGET]: {
    async get(ctx) {
      logger.debug(`onWidgetGet <- ${NEXT_DEPARTURES_WIDGET}`);
      const timetable = ctx.source.timetable;
      const refresh = {
        type: 'button',
        label: message('widget_refresh'),
        icon: 'refresh-cw',
        style: 'secondary',
        action: { key: ACTIONS.REFRESH },
      };
      if (!timetable) {
        return {
          ttl_seconds: 60,
          components: [{ type: 'text', text: message('timetable_missing') }, refresh],
        };
      }
      const now = ctx.now();
      const statuses = widgetLines(ctx)
        .map((line) => lineStatus(timetable, line, now))
        .sort((a, b) => a.next - b.next)
        .slice(0, MAX_ROWS);
      const components = [];
      if (statuses.length === 0) {
        components.push({ type: 'text', text: message('widget_no_line') });
      } else {
        components.push({
          type: 'card-list',
          display: 'list',
          items: statuses.map((status) => ({
            title: truncate(`Bus ${status.line.lineName} → ${status.line.destination}`, 60),
            subtitle: subtitle(status),
            badge: badge(status, ctx.config),
          })),
        });
      }
      components.push({ type: 'status', items: [timetableStatus(timetable, now)] }, refresh);
      return {
        // The countdowns move every minute.
        ttl_seconds: 60,
        components,
      };
    },

    async action(ctx, { actionKey }) {
      logger.info(`onWidgetAction <- ${NEXT_DEPARTURES_WIDGET}.${actionKey}`);
      if (actionKey === ACTIONS.REFRESH) {
        const { changed, timetable } = await refreshTimetableNow(ctx);
        return message(changed ? 'timetable_new' : 'timetable_current', {
          version: timetable.feed.version || '?',
          until: formatGtfsDate(timetable.feed.endDate) || '?',
        });
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now (a new timetable,
 * a new configuration). Rate-limited core-side, dropped while disconnected.
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
