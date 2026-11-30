// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // Stops to follow, comma separated: names as written at the stop, stop
  // codes or GTFS stop ids.
  stops: 'Rotonde',
  // Lines to keep, comma separated; empty = every line of the stops.
  lines: '',
  // A `departure_soon` scene event fires when a bus is this many minutes away.
  alert_minutes: 5,
  // A `last_departure_soon` scene event fires this many minutes before the
  // last bus of the day.
  last_departure_alert_minutes: 30,
  // Seconds between two computations of the next departures. Gladys polls at
  // most once a minute: slower intervals are applied by skipping polls (see
  // createPoller in src/devices/index.js).
  poll_frequency: 60,
};

// Split a comma (or semicolon) separated field into its trimmed entries.
export function splitList(value) {
  return String(value ?? '')
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  if (value === null || value === '' || !Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG, ...raw };
  return {
    ...config,
    stops: String(config.stops ?? ''),
    lines: String(config.lines ?? ''),
    // Force the types: config may arrive as strings from a form.
    alert_minutes: boundedNumber(raw.alert_minutes, DEFAULT_CONFIG.alert_minutes, 1, 60),
    last_departure_alert_minutes: boundedNumber(
      raw.last_departure_alert_minutes,
      DEFAULT_CONFIG.last_departure_alert_minutes,
      1,
      180,
    ),
    poll_frequency: boundedNumber(raw.poll_frequency, DEFAULT_CONFIG.poll_frequency, 60, 600),
  };
}
