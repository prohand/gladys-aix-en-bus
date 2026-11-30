// -----------------------------------------------------------------------------
// SDK wiring: every handler of the integration, registered on a Gladys
// client BEFORE connect(). index.js passes the real client; the tests pass
// the SDK's fake Gladys (createFakeGladys) and a timetable source that never
// touches the network.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './actions.js';
import { normalizeConfig } from './config.js';
import { buildDiscoveredDevices, createPoller } from './devices/index.js';
import {
  configuredLines,
  lineFromExternalId,
  lineStatus,
  publishLineStatus,
} from './devices/lineStop.js';
import { formatGtfsDate } from './gtfs/time.js';
import { message } from './i18n.js';
import { SCENE_ACTIONS } from './scenes.js';
import { TimetableSource } from './source.js';
import { DepartureAlerts, announceTimetable } from './triggers.js';
import { WIDGETS, refreshWidgets } from './widgets.js';

const logger = createLogger({ name: 'app' });

// How often the cached timetable age is checked; it is downloaded again
// when older than a day (see TimetableSource.isStale).
export const FRESHNESS_CHECK_MS = 60 * 60 * 1000;

/**
 * Register the handlers of the integration on a Gladys client.
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {{ source?: TimetableSource, now?: () => number }} [options]
 * @returns the shared context, for the tests
 */
export function createApp(gladys, { source = new TimetableSource(), now = Date.now } = {}) {
  let freshnessTimer = null;

  const ctx = {
    gladys,
    source,
    now,
    config: normalizeConfig(),
    alerts: new DepartureAlerts(),

    /**
     * Apply the current timetable: devices, connection status, widget.
     * `announce` fires the timetable_updated scene event for a new
     * timetable (never for one fetched by an action, see actions.js).
     */
    async applyTimetable({ changed = false, announce = true } = {}) {
      await publishDevices();
      await reportStatus();
      refreshWidgets(gladys);
      if (changed && announce && source.timetable) {
        await announceTimetable(gladys, source.timetable);
      }
    },
  };

  async function publishDevices() {
    const { truncated } = configuredLines(source.timetable, ctx.config);
    if (truncated) {
      logger.warn('Too many lines for the chosen stops: only the first 50 are published');
    }
    // publishDiscoveredDevices replaces the list: an upsert by external_id.
    await gladys.publishDiscoveredDevices(
      buildDiscoveredDevices(gladys, source.timetable, ctx.config),
    );
  }

  // The application-level status, shown in the Configuration screen.
  async function reportStatus() {
    const timetable = source.timetable;
    if (!timetable) {
      await gladys.setConnectionStatus(false, message('download_failed'));
      return;
    }
    if (!timetable.isValidOn(now())) {
      await gladys.setConnectionStatus(
        false,
        message('timetable_expired', { until: formatGtfsDate(timetable.feed.endDate) }),
      );
      return;
    }
    const { unknownStops } = configuredLines(timetable, ctx.config);
    if (unknownStops.length > 0) {
      await gladys.setConnectionStatus(
        true,
        message('unknown_stops', { stops: unknownStops.join(', ') }),
      );
      return;
    }
    await gladys.setConnectionStatus(true);
  }

  // Download the timetable when the cached copy is a day old.
  async function checkFreshness() {
    try {
      const { changed } = await source.ensureFresh();
      if (changed) {
        await ctx.applyTimetable({ changed, announce: true });
      }
    } catch (err) {
      logger.error('Timetable check failed', err);
      await reportStatus().catch(() => {});
    }
  }

  function stopFreshnessTimer() {
    if (freshnessTimer) {
      clearInterval(freshnessTimer);
      freshnessTimer = null;
    }
  }

  // --- Discovery: Gladys asks for the list of devices ------------------------
  gladys.onScanRequest(async () => {
    logger.info('onScanRequest -> publishing the lines of the configured stops');
    await publishDevices();
  });

  // --- Polling: recompute the next departures of a line, locally -------------
  const pollDevice = createPoller(async (device) => {
    const line = lineFromExternalId(gladys, source.timetable, device.external_id);
    if (!source.timetable) {
      throw new Error('The timetable is not downloaded yet');
    }
    if (!line) {
      logger.debug(`onPoll: ${device.external_id} is not served anymore`);
      return;
    }
    const at = now();
    const status = lineStatus(source.timetable, line, at);
    await publishLineStatus(gladys, status);
    await ctx.alerts.evaluate(gladys, status, ctx.config, at);
  });
  gladys.onPoll(async (device) => {
    if (!(await pollDevice(device, ctx.config))) {
      logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
    }
  });

  // --- Manifest actions: buttons of the Configuration screen ----------------
  for (const [key, handler] of Object.entries(ACTIONS)) {
    gladys.onAction(key, (fields) => handler(ctx, fields));
  }

  // --- Scene actions ---------------------------------------------------------
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(ctx, fields));
  }

  // --- Dashboard widgets -----------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) => widget.get(ctx, request));
    gladys.onWidgetAction(key, (actionKey, params, { settings } = {}) =>
      widget.action(ctx, { actionKey, params, settings }),
    );
  }

  // --- Configuration updated by the user -------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('onConfigUpdated -> new configuration received');
    ctx.config = normalizeConfig(newConfig);
    await ctx.applyTimetable({ announce: false });
  });

  // --- Connection lifecycle --------------------------------------------------
  gladys.on('connected', async () => {
    try {
      ctx.config = normalizeConfig(await gladys.getConfig());
      // The cached copy (loaded by ensureFresh) keeps the devices working
      // offline; the timetable is downloaded when missing or a day old.
      let changed = false;
      try {
        ({ changed } = await source.ensureFresh());
      } catch (err) {
        logger.error('Timetable download failed', err);
      }
      await ctx.applyTimetable({ changed, announce: true });
      stopFreshnessTimer();
      freshnessTimer = setInterval(checkFreshness, FRESHNESS_CHECK_MS);
      // The WebSocket keeps the process alive, never this timer.
      freshnessTimer.unref?.();
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
      await gladys.setConnectionStatus(false, message('init_failed')).catch(() => {});
    }
  });

  gladys.on('disconnected', () => {
    stopFreshnessTimer();
  });

  ctx.stop = stopFreshnessTimer;
  ctx.checkFreshness = checkFreshness;
  return ctx;
}
