// The finder: only our two devices, only their controls interface; shared-origin rules; events; Gamepad fallback;
// read-only; Copy report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Hotas, createMockHotas, FILTERS, isHotasDevice, wrongDeviceMessage, buildReportText, VERSION } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 5));
const YOKE = { productName: 'Pretend yoke', vendorId: 0x294b, productId: 0x1900 };

test('the chooser lists only the stick and throttle, only their Joystick collection', async () => {
  assert.deepEqual(FILTERS, [
    { vendorId: 0x0738, productId: 0x2221, usagePage: 1, usage: 4 },
    { vendorId: 0x0738, productId: 0xa221, usagePage: 1, usage: 4 },
  ]);
  const bus = createMockHotas({ others: [YOKE] });
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  const a = await hotas.connect(), b = await hotas.connect();
  assert.deepEqual([a.part, b.part], ['stick', 'throttle']);
  await assert.rejects(hotas.connect(), /Nothing was picked/, 'the settings interface and the yoke never match the filters');
  assert.equal(bus.throttleSettings.counts.open, 0);
  assert.equal(bus.others[0].counts.open, 0);
  assert.equal(hotas.stick, a); assert.equal(hotas.throttle, b);
});

test('a wrong device handed over is refused with a plain message, never opened or forgotten', async () => {
  const bus = createMockHotas({ others: [YOKE] });
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  bus.pickOnly = bus.others[0];
  await assert.rejects(hotas.connect(), (e) => e.name === 'WrongDeviceError' && e.message === 'This is Pretend yoke (294B:1900), not the stick or throttle. Pick the stick or throttle.');
  bus.pickOnly = bus.throttleSettings;
  await assert.rejects(hotas.connect(), /settings interface, which has no controls\), not the stick or throttle\. Pick the stick or throttle\./);
  assert.equal(bus.others[0].counts.open + bus.throttleSettings.counts.open, 0);
  assert.equal(bus.others[0].counts.forget + bus.throttleSettings.counts.forget, 0);
});

test('shared origin: remembered devices of other pages are skipped on reconnect and plug-in, and never forgotten', async () => {
  const bus = createMockHotas({ others: [YOKE] });
  for (const m of bus.devices) bus.grant(m);           // allowed on this site before (here or on other AvioWeave pages)
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  const wrong = [];
  hotas.addEventListener('wrongdevice', (e) => wrong.push(e.detail));
  const opened = await hotas.reconnect();
  assert.deepEqual(opened.map((p) => p.part), ['stick', 'throttle']);
  assert.equal(wrong.length, 2);
  assert.ok(wrong.every((w) => w.remembered));
  assert.equal(bus.throttleSettings.counts.open + bus.others[0].counts.open, 0);
  // plug-in events: the yoke is ignored, the stick comes back by itself
  bus.others[0].unplug(); bus.others[0].plugIn();
  bus.stick.unplug(); await tick();
  assert.equal(hotas.stick, null);
  bus.stick.plugIn(); await tick();
  assert.ok(hotas.stick && !hotas.stick.closed);
  assert.equal(bus.others[0].counts.open, 0);
  await hotas.forgetAll();
  assert.deepEqual((await bus.hid.getDevices()).map((d) => d.productName).sort(), ['Pretend throttle (settings interface)', 'Pretend yoke']);
  assert.equal(bus.throttleSettings.counts.forget + bus.others[0].counts.forget, 0);
});

test('isHotasDevice needs the right ids AND a Joystick collection', () => {
  const bus = createMockHotas({ others: [YOKE] });
  assert.equal(isHotasDevice(bus.stick.hidDevice), true);
  assert.equal(isHotasDevice(bus.throttle.hidDevice), true);
  assert.equal(isHotasDevice(bus.throttleSettings.hidDevice), false);
  assert.equal(isHotasDevice(bus.others[0].hidDevice), false);
  assert.equal(isHotasDevice({ vendorId: 0x0738, productId: 0x2221, collections: [] }), false, 'no description: not opened');
  assert.match(wrongDeviceMessage(undefined), /^This is another device/);
});

test('stick events: axes by name, buttons by number with their bits, hat', async () => {
  const bus = createMockHotas();
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  const p = await hotas.connect();
  const got = [];
  for (const t of ['axis', 'button', 'hat']) p.addEventListener(t, (e) => got.push([t, { ...e.detail, part: undefined }]));
  bus.stick.set({ X: 0 });
  bus.stick.set({ Rz: 4095 });
  bus.stick.press(17);
  bus.stick.hat('down-left');
  assert.deepEqual(got.find((g) => g[0] === 'axis' && g[1].axis === 'X')[1], { axis: 'X', name: 'roll', value: -1, raw: 0, part: undefined });
  assert.equal(p.state.named.twist, 1);
  assert.deepEqual(got.find((g) => g[0] === 'button')[1], { number: 17, pressed: true, label: '', bits: 'byte 8 bit 0', part: undefined });
  assert.equal(got.at(-1)[1].direction, 'down-left');
  assert.equal(p.buttonName(17), 'button 17', 'not placed yet: no guessed name');
  assert.equal(p.hint(17), 'not confirmed');
  p.setLabel(17, 'my mode');
  assert.equal(p.buttonName(17), 'button 17 (my mode)', 'your label wins');
  assert.equal(p.buttonName(1), 'button 1 (trigger (index finger))');
  assert.equal(p.hint(1), '', 'the trigger is confirmed');
  assert.equal(p.hint(8), 'direction order not confirmed yet');
  assert.ok(p.state.lastChanges.length > 0 && p.state.lastChanges.every((c) => c.field === 'Hat'), 'the last change names the hat');
});

test('the throttle decodes from its own description; power = forward', async () => {
  const bus = createMockHotas();
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  await hotas.connect();
  const t = await hotas.connect();
  assert.match(t.layoutCheck.message, /matches the known throttle layout/);
  assert.deepEqual(t.axisFields.map((f) => f.name), ['X', 'Y', 'Z', 'Rx', 'Rz', 'Ry', 'Slider', 'Dial']);
  bus.throttle.set({ X: 14, Y: 1023 });
  assert.deepEqual([t.state.named.left, t.state.named.right, t.state.named.power], [1, 0, 0.5]);
  t.linkLevers = true;
  assert.equal(t.state.named.power, 1, 'linked: the left lever drives both (applied at once)');
  bus.throttle.set({ X: 15 });
  assert.equal(t.state.named.power, 1, 'linked: still both from the left lever');
  assert.equal(t.buttonName(6), 'button 6 (SW1)');
  assert.equal(t.buttonName(32), 'button 32 (thumb stick pressed down)');
  const modes = [];
  t.addEventListener('mode', (e) => modes.push(e.detail.position));
  bus.throttle.mode('S1');
  assert.deepEqual(modes, ['S1']);
});

test('Gamepad fallback: the throttle shows 32 buttons at most (SLD and MODE missing)', async () => {
  const bus = createMockHotas({ stick: false });
  const hotas = new Hotas({ hid: null, gamepads: bus.gamepads, settleMs: 0 });
  bus.throttle.set({ X: 14 });
  hotas.useGamepad({ intervalMs: 5 });
  await tick(); await tick();
  const t = hotas.throttle;
  assert.ok(t && t.source === 'gamepad');
  assert.deepEqual(t.missingButtons, [33, 34, 35, 36]);
  assert.ok(t.state.named.left > 0.98);
  hotas.stopGamepad();
});

test('Gamepad fallback: the stick by its ids, axes by usage index', async () => {
  const bus = createMockHotas({ others: [YOKE] });
  const hotas = new Hotas({ hid: null, gamepads: bus.gamepads, settleMs: 0 });
  bus.stick.hidDevice.opened = false;
  bus.stick.set({ X: 65535, Rz: 0 });                     // reveals it to the pretend Gamepad API
  bus.others[0].set({ X: 3 });
  hotas.useGamepad({ intervalMs: 5 });
  await tick(); await tick();
  const p = hotas.stick;
  assert.ok(p && p.source === 'gamepad');
  assert.equal(p.state.named.roll, 1);
  assert.equal(p.state.named.twist, -1);
  bus.stick.press(3); await tick(); await tick();
  assert.ok(p.state.buttons.has(3));
  assert.equal(hotas.parts.length, 1, 'the yoke is not ours');
  hotas.stopGamepad();
});

test('read-only: no code in src/ or demo/ sends anything to a device', () => {
  const root = new URL('..', import.meta.url).pathname;
  for (const dir of ['src', 'demo']) {
    for (const f of readdirSync(join(root, dir)).filter((x) => x.endsWith('.js'))) {
      const text = readFileSync(join(root, dir, f), 'utf8');
      assert.doesNotMatch(text, /\.(sendReport|sendFeatureReport|receiveFeatureReport)\s*\(/, `${dir}/${f}`);
    }
  }
});

test('no write ever reaches a pretend device during normal use', async () => {
  const bus = createMockHotas({ others: [YOKE] });
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  await hotas.connect(); await hotas.connect();
  bus.stick.press(1); bus.throttle.set({ X: 500 });
  await hotas.forgetAll();
  assert.equal(bus.writes(), 0);
});

test('Copy report text', async () => {
  const bus = createMockHotas();
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  const s = await hotas.connect(); const t = await hotas.connect();
  bus.stick.set({ X: 32768 }); bus.stick.press(5); bus.stick.release(5);
  s.setLabel(5, 'pinkie');
  const text = buildReportText({ library: `AvioWeave HOTAS ${VERSION}`, userAgent: 'test', support: { hid: true }, parts: [{ part: s }, { part: t }], log: ['  1.00 s  hello'] });
  for (const want of [`AvioWeave HOTAS ${VERSION} report`, 'Ids: vendor 0738 product 2221', 'matches the known stick layout', 'byte 5 bits 4-7: 1 x 4 bits, Hat switch', 'Your button labels: 5 = pinkie', '[button 5: byte 6 bit 4 -> 1]', 'Levers: left ', 'matches the known throttle layout', 'Movement threshold: 1%', 'hello']) {
    assert.ok(text.includes(want), want);
  }
  assert.doesNotMatch(text, /serial/i);
});

test('open failure gives a plain hint', async () => {
  const bus = createMockHotas({ failOpen: true });
  await assert.rejects(new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect(), /Could not open the stick .*unplug it/);
});
