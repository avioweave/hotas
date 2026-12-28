// Calibration: auto-advancing, direction learned, Back / Skip / Cancel, 10 s hint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCalibration, CAL_STEPS, Hotas, createMockHotas } from '../src/index.js';

const MID = { X: 32768, Y: 32768, Rz: 2048, Rx: 128, Ry: 128 };
function hold(cal, raw, t0, ms = 600) { let s; for (let t = t0; t <= t0 + ms; t += 20) s = cal.update(raw, t); return [s, t0 + ms + 20]; }

test('eleven steps: center, X, Y, twist, thumb stick both ways', () => {
  assert.deepEqual(CAL_STEPS.map((s) => s.id), ['center', 'left', 'right', 'push', 'pull', 'twistLeft', 'twistRight', 'thumbLeft', 'thumbRight', 'thumbUp', 'thumbDown']);
});

test('a full run moves on by itself and learns ranges and directions', () => {
  const cal = createCalibration();
  let t = 0, s;
  [s, t] = hold(cal, { ...MID, X: 32800 }, t);
  assert.equal(s.step, 'left');
  // half a second is needed: 300 ms is not enough
  [s, t] = hold(cal, { ...MID, X: 400 }, t, 300);
  assert.equal(s.step, 'left'); assert.ok(s.holding > 0.5 && s.holding < 1);
  [s, t] = hold(cal, { ...MID, X: 400 }, t);
  assert.equal(s.step, 'right');
  [s, t] = hold(cal, { ...MID, X: 65100 }, t);
  // push turned out to be the HIGH end on this pretend stick: the result says invert
  [s, t] = hold(cal, { ...MID, Y: 65000 }, t);
  assert.equal(s.step, 'pull');
  [s, t] = hold(cal, { ...MID, Y: 65000 }, t);
  assert.equal(s.step, 'pull', 'pull waits for the OTHER end');
  [s, t] = hold(cal, { ...MID, Y: 300 }, t);
  [s, t] = hold(cal, { ...MID, Rz: 10 }, t);
  [s, t] = hold(cal, { ...MID, Rz: 4090 }, t);
  [s, t] = hold(cal, { ...MID, Rx: 2 }, t);
  [s, t] = hold(cal, { ...MID, Rx: 252 }, t);
  [s, t] = hold(cal, { ...MID, Ry: 1 }, t);
  [s, t] = hold(cal, { ...MID, Ry: 254 }, t);
  assert.equal(s.done, true);
  assert.deepEqual(s.result.X, { min: 400, max: 65100, center: 32800, invert: false });
  assert.deepEqual(s.result.Y, { max: 65000, min: 300, center: 32768, invert: true });
  assert.deepEqual(s.result.Rz, { min: 10, max: 4090, center: 2048, invert: false });
  assert.equal(s.result.Rx.max, 252);
  assert.equal(s.result.Ry.min, 1);
});

test('Back, Skip, Cancel', () => {
  const cal = createCalibration();
  let t = 0, s;
  [s, t] = hold(cal, MID, t);
  s = cal.skip(); assert.equal(s.step, 'right');
  [s, t] = hold(cal, { ...MID, X: 65000 }, t);
  assert.equal(s.step, 'push', 'with left skipped, right accepts either end');
  s = cal.back(); assert.equal(s.step, 'right');
  assert.equal(s.recorded.right, undefined);
  s = cal.cancel(); assert.equal(s.cancelled, true);
  [s] = hold(cal, { ...MID, X: 65000 }, t);
  assert.equal(s.step, 'right', 'nothing happens after cancel');
});

test('ten seconds with no movement shows a hint', () => {
  const cal = createCalibration();
  // X half way to the right: neither the middle nor an end, so the first step never completes
  let s = cal.update({ ...MID, X: 50000 }, 0);
  s = cal.update({ ...MID, X: 50000 }, 9000); assert.equal(s.hint, '');
  s = cal.update({ ...MID, X: 50000 }, 10001); assert.match(s.hint, /Nothing has moved for 10 seconds\. Let go of the stick/);
});

test('the result applies to a stick', async () => {
  const bus = createMockHotas({ throttle: false, throttleSettings: false });
  const p = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  p.setCalibration('Y', { min: 300, center: 32768, max: 65000, invert: true });
  bus.stick.set({ Y: 300 });
  assert.equal(p.state.named.pitch, 1, 'pushing to raw 300 on an inverted axis reads +1');
  assert.throws(() => p.setCalibration('Q', {}), /has no axis Q/);
});
