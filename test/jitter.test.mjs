// Jitter: a real stick's 16-bit axes wobble on their own. Only real moves count; slow drift still counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hotas, createMockHotas, isSignificant, bandOf, smoothToward, createCalibration } from '../src/index.js';

// a small repeatable random number generator, so the noise is the same every run
function noise(seed = 1) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

async function stick(opts) {
  const bus = createMockHotas({ throttle: false, throttleSettings: false });
  const hotas = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0, stick: opts });
  const p = await hotas.connect();
  return { bus, p, m: bus.stick };
}

test('band: 1% of the range by default', () => {
  assert.equal(bandOf({ min: 0, max: 65535 }), 655.35);
  assert.equal(bandOf({ min: 0, max: 4095 }), 40.95);
  assert.equal(bandOf({ min: 0, max: 255 }, 1), 2.55);
  assert.equal(isSignificant(null, 5, { min: 0, max: 255 }), true);
  assert.equal(isSignificant(32768, 32798, { min: 0, max: 65535 }), false);
  assert.equal(isSignificant(32768, 33500, { min: 0, max: 65535 }), true);
  assert.equal(isSignificant(10, 11, { min: 0, max: 255 }, 0), true, 'percent 0 = every change counts');
});

test('a jittering 16-bit stream (±30 counts around center): every report decoded, no axis events after the first', async () => {
  const { p, m } = await stick();
  const rnd = noise(7);
  const axisEvents = [], buttonEvents = [];
  p.addEventListener('axis', (e) => axisEvents.push(e.detail));
  p.addEventListener('button', (e) => buttonEvents.push(e.detail));
  for (let i = 0; i < 500; i++) m.set({ X: 32768 + Math.round((rnd() * 2 - 1) * 30), Y: 32768 + Math.round((rnd() * 2 - 1) * 30), Rz: 2048 + Math.round((rnd() * 2 - 1) * 3) });
  assert.ok(p.stats.changed > 400, `reports decoded: ${p.stats.changed}`);
  // the first report counts every axis once (nothing counted before); after that, jitter is silent
  const after = axisEvents.slice(5);
  assert.deepEqual(after, [], `jitter made ${after.length} axis events`);
  assert.equal(p.state.named.roll, 0, 'inside the default dead zone');
  assert.ok(p.stats.significant <= 1, `significant reports: ${p.stats.significant}`);
  // buttons and hats always count, even inside the noise
  m.press(2); m.hat('up'); m.release(2);
  assert.deepEqual(buttonEvents.map((b) => [b.number, b.pressed]), [[2, true], [2, false]]);
  assert.equal(p.state.hat, 'up');
});

test('a slow drift (+40 counts a report, with noise) still registers once it adds up to the band', async () => {
  const { p, m } = await stick();
  const rnd = noise(3);
  const xs = [];
  p.addEventListener('axis', (e) => { if (e.detail.axis === 'X') xs.push(e.detail.raw); });
  m.set({ X: 32768 });
  xs.length = 0;
  for (let i = 1; i <= 200; i++) m.set({ X: 32768 + i * 40 + Math.round((rnd() * 2 - 1) * 30) });
  // 200 * 40 = 8000 counts of drift = about 12 bands of 655
  assert.ok(xs.length >= 10 && xs.length <= 13, `drift events: ${xs.length}`);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 655, 'each event is at least one band from the last');
  assert.ok(p.state.named.roll > 0.2, `roll followed the drift: ${p.state.named.roll}`);
});

test('the threshold is adjustable (significantPercent)', async () => {
  const { p, m } = await stick({ significantPercent: 0 });
  let n = 0;
  p.addEventListener('axis', () => n++);
  m.set({ X: 32768 }); n = 0;
  m.set({ X: 32770 }); m.set({ X: 32771 });
  assert.equal(n, 2, 'percent 0: every change is an event');
  p.significantPercent = 5;
  m.set({ X: 32771 + 3000 });
  assert.equal(n, 2, '3000 counts < 5% of 65535');
  m.set({ X: 32771 + 3400 });
  assert.equal(n, 3);
});

test('smoothing: X, Y and twist settle over about 0.05 s; tick() advances it with no reports', async () => {
  const { p, m } = await stick();
  assert.deepEqual(p.smoothing, { X: 0.05, Y: 0.05, Rz: 0.05 });
  m.set({ X: 32768 });
  p.tick(0);
  m.set({ X: 65535 });
  const early = p.tick(16).roll;
  assert.ok(early > 0.2 && early < 0.4, `after 16 ms: ${early}`);
  for (let t = 32; t <= 1000; t += 16) p.tick(t);
  assert.equal(p.smooth.roll, 1);
  assert.equal(p.state.named.roll, 1, 'state itself is never smoothed');
  assert.equal(smoothToward(0, 1, 0.1, 0), 1, 'tau 0 = no smoothing');
});

test('calibration tolerates jitter while holding, and the idle hint ignores it', () => {
  const rnd = noise(11);
  const cal = createCalibration();
  const at = (x, y = 32768) => ({ X: x + Math.round((rnd() * 2 - 1) * 30), Y: y + Math.round((rnd() * 2 - 1) * 30), Rz: 2048 + Math.round((rnd() * 2 - 1) * 3), Rx: 128, Ry: 127 });
  let t = 0, s;
  for (; t <= 700; t += 16) s = cal.update(at(32768), t);
  assert.equal(s.step, 'left', 'center held through the noise');
  // nobody touches it: jitter for 11 s must still show the hint
  for (; t <= 12000; t += 16) s = cal.update(at(32768), t);
  assert.match(s.hint, /Nothing has moved for 10 seconds/);
  // a real move clears it, and the jittery hold at the stop is accepted
  for (let k = 0; k < 40; k++, t += 16) s = cal.update(at(80), t);
  assert.equal(s.step, 'right');
  assert.equal(s.hint, '');
});
