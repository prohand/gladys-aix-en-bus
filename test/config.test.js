import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, splitList, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values over the defaults', () => {
  const config = normalizeConfig({ stops: 'Gare Routière', lines: '4, 5', alert_minutes: 8 });
  assert.equal(config.stops, 'Gare Routière');
  assert.equal(config.lines, '4, 5');
  assert.equal(config.alert_minutes, 8);
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ alert_minutes: '3', poll_frequency: '120' });
  assert.equal(config.alert_minutes, 3);
  assert.equal(config.poll_frequency, 120);
});

test('normalizeConfig falls back to the default for a missing or invalid number', () => {
  const config = normalizeConfig({ alert_minutes: '', last_departure_alert_minutes: 'abc' });
  assert.equal(config.alert_minutes, DEFAULT_CONFIG.alert_minutes);
  assert.equal(config.last_departure_alert_minutes, DEFAULT_CONFIG.last_departure_alert_minutes);
  assert.equal(
    normalizeConfig({ alert_minutes: null }).alert_minutes,
    DEFAULT_CONFIG.alert_minutes,
  );
});

test('normalizeConfig keeps the numbers within the manifest bounds', () => {
  const config = normalizeConfig({ poll_frequency: 5, alert_minutes: 500 });
  assert.equal(config.poll_frequency, 60, 'Gladys polls once a minute at most');
  assert.equal(config.alert_minutes, 60);
});

test('normalizeConfig turns a missing text into an empty one', () => {
  assert.equal(normalizeConfig({ lines: null }).lines, '');
});

test('splitList splits on commas, semicolons and new lines', () => {
  assert.deepEqual(splitList(' Rotonde, Gare Routière ;Zola\n\n,'), [
    'Rotonde',
    'Gare Routière',
    'Zola',
  ]);
  assert.deepEqual(splitList(undefined), []);
});
