import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { lineIds } from '../src/devices/lineStop.js';
import { NEXT_DEPARTURES_WIDGET, WIDGETS, refreshWidgets, widgetLines } from '../src/widgets.js';
import { TUESDAY, paris } from './helpers/gtfs.js';
import { setup } from './helpers/app.js';

const widget = WIDGETS[NEXT_DEPARTURES_WIDGET];
const request = { settings: {}, language: 'fr', units: 'metric' };
const config = { stops: 'Rotonde, Gare Routière' };

const focal = (content) => content.components.find((c) => c.type === 'card-list');

test('the content is rendered exactly as sent', async () => {
  const { ctx } = setup({ config, at: paris(TUESDAY, '07:57:00') });
  // [] = nothing the core would drop, truncate or trim to the content budget.
  assert.deepEqual(validateWidgetContent(await widget.get(ctx, request)), []);
});

test('the rows show the lines soonest first, with the minutes left', async () => {
  const { ctx } = setup({ config, at: paris(TUESDAY, '07:57:00') });
  const { items } = focal(await widget.get(ctx, request));
  assert.equal(items[0].title, "Bus 4 → Pôle d'Activités");
  assert.equal(items[0].subtitle.fr, 'Rotonde · 08:00 · 23:50 · 08:00');
  assert.deepEqual(items[0].badge, { text: '3 min', color: 'warning' });
  assert.equal(items.at(-1).badge.text, '–', 'a line without departure comes last');
  assert.equal(items.at(-1).subtitle.en, 'Rotonde · No departure within 24 h');
});

test('the last bus and the imminent departures are flagged', async () => {
  const { ctx } = setup({
    config: { stops: 'Rotonde', lines: '4' },
    at: paris(TUESDAY, '23:49:30'),
  });
  const [row] = focal(await widget.get(ctx, request)).items;
  assert.equal(row.subtitle.fr, 'Rotonde · 23:50 · 08:00 · 23:50 (dernier bus)');
  assert.equal(row.badge.color, 'danger');
  assert.equal(row.badge.text.fr, 'Imminent');
});

test('the widget shows the created devices once there are some', async () => {
  const { gladys, ctx } = setup({ config, at: paris(TUESDAY, '07:57:00') });
  const line = ctx.source.timetable.line({ stationId: 'S-gare', routeId: 'R4', directionId: 1 });
  gladys.devices.push({ external_id: lineIds(gladys, line).device, features: [] });
  gladys.devices.push({ external_id: 'ext:test-integration:something-else', features: [] });
  assert.deepEqual(widgetLines(ctx), [line]);
});

test('without a timetable or a line, the widget explains what to do', async () => {
  const { ctx } = setup({ config: { stops: 'Nowhere' } });
  const empty = await widget.get(ctx, request);
  assert.deepEqual(validateWidgetContent(empty), []);
  assert.match(empty.components[0].text.en, /No line followed yet/);

  ctx.source.timetable = null;
  const missing = await widget.get(ctx, request);
  assert.deepEqual(validateWidgetContent(missing), []);
  assert.match(missing.components[0].text.fr, /pas encore téléchargés/);
});

test('an expired timetable shows in the status row', async () => {
  const { ctx } = setup({ config, at: paris('2027-07-02', '08:00:00') });
  const status = (await widget.get(ctx, request)).components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'danger');
  assert.equal(status.items[0].value.fr, 'Expirés le 30/06/2027');
});

test('every button action of the content is handled and answers a short toast', async () => {
  const { ctx, source } = setup({ config, at: paris(TUESDAY, '07:57:00') });
  const buttons = (await widget.get(ctx, request)).components.filter((c) => c.type === 'button');
  assert.ok(buttons.length > 0);
  for (const { action } of buttons) {
    const toast = await widget.action(ctx, { actionKey: action.key, params: action.params ?? {} });
    for (const text of Object.values(toast)) {
      assert.ok(text.length <= 200, `toast too long: ${text}`);
    }
  }
  assert.equal(source.refreshes, buttons.length);
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { ctx } = setup();
  await assert.rejects(
    widget.action(ctx, { actionKey: 'nope', params: {} }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const { gladys } = setup();
  refreshWidgets(gladys);
  assert.deepEqual(
    gladys.fake.widgetRefreshes.map((r) => r.key ?? r),
    Object.keys(WIDGETS),
  );
});
