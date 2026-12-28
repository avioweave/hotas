// The demo's pretend airplane and the pictures' hit testing (pure parts of the demo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAirplane, fromHotas, step, sceneState, partItems, IDLE_RPM, FULL_RPM } from '../demo/airplane.js';
import { hitStick, gripPoint, GRIP_SPOTS, BASE_SPOTS } from '../demo/stick-picture.js';
import { hitThrottle, throttleSpots, leverFromDrag } from '../demo/throttle-picture.js';

test('stick X = ailerons, Y = elevator, twist = rudder, throttle = engine', () => {
  const a = createAirplane();
  fromHotas(a, { roll: -1, pitch: 0.5, twist: 0.25 }, { power: 1 });
  for (let i = 0; i < 100; i++) step(a, 0.05);
  const s = sceneState(a);
  assert.deepEqual(s.controls, { aileron: -1, elevator: 0.5, rudder: 0.25 });
  assert.equal(s.rpm, FULL_RPM);
  fromHotas(a, null, null);
  for (let i = 0; i < 100; i++) step(a, 0.05);
  assert.deepEqual(sceneState(a).controls, { aileron: 0, elevator: 0, rudder: 0 });
  assert.equal(a.rpm, IDLE_RPM);
  assert.deepEqual(partItems(a).map((p) => p[0]), ['Ailerons', 'Elevator', 'Rudder', 'Engine']);
});

test('the engine speeds up smoothly, not in one jump', () => {
  const a = createAirplane();
  fromHotas(a, {}, { power: 1 });
  step(a, 0.05);
  assert.ok(a.rpm > IDLE_RPM && a.rpm < FULL_RPM);
});

test('stick picture: every spot is hit where it is drawn, also when the grip leans', () => {
  for (const v of [{ roll: 0, pitch: 0 }, { roll: 1, pitch: -1 }, { roll: -0.6, pitch: 0.7 }]) {
    for (const s of [...GRIP_SPOTS, ...BASE_SPOTS]) {
      const p = BASE_SPOTS.includes(s) ? s : gripPoint(v, s.x, s.y);
      const hit = hitStick(p.x, p.y, v);
      if (s.kind === 'button') assert.deepEqual(hit, { kind: 'button', n: s.n }, `button ${s.n}`);
      if (s.kind === 'thumb') assert.equal(hit.kind, 'thumb');
      if (s.kind === 'hat') assert.deepEqual(hit, { kind: 'hat', direction: 'center' });
    }
    const hat = GRIP_SPOTS.find((s) => s.kind === 'hat'), up = gripPoint(v, hat.x, hat.y + 12);
    if (v.roll === 0) assert.deepEqual(hitStick(up.x, up.y, v), { kind: 'hat', direction: 'up' });
    const h4 = GRIP_SPOTS.find((s) => s.kind === 'hat4' && s.first === 7), right = gripPoint(v, h4.x + 14, h4.y);
    if (v.roll === 0) assert.deepEqual(hitStick(right.x, right.y, v), { kind: 'button', n: 8 });
  }
});

test('throttle picture: every control is hit where it is drawn, on both lever positions', () => {
  for (const v of [{ left: 0, right: 0 }, { left: 1, right: 0.4 }]) {
    for (const sp of throttleSpots(v)) {
      const cx = sp.w ? sp.x + sp.w / 2 : sp.x, cy = sp.h ? sp.y + sp.h * 0.25 : sp.y;
      const hit = hitThrottle(cx, cy, v);
      if (sp.kind === 'button') assert.deepEqual(hit, { kind: 'button', n: sp.n }, sp.label);
      if (sp.kind === 'pair') assert.equal(hit.n, sp.up, sp.label);
      if (sp.kind === 'slide') assert.deepEqual(hit, { kind: 'slide' });
      if (sp.kind === 'dial') assert.equal(hit.axis, sp.axis);
      if (sp.kind === 'thumb') assert.deepEqual(hit, { kind: 'thumb', n: 32 }, 'thumb stick press = button 32');
    }
  }
  const h3 = throttleSpots({}).find((x) => x.hat === 'H3');
  assert.deepEqual(hitThrottle(h3.x, h3.y - 13, {}), { kind: 'button', n: 20 });
  assert.deepEqual(hitThrottle(h3.x + 13, h3.y, {}), { kind: 'button', n: 21 });
  const mode = throttleSpots({}).find((x) => x.kind === 'mode');
  assert.deepEqual(hitThrottle(mode.x, mode.y - mode.r - 14, {}), { kind: 'mode', position: 'M2' });
  assert.equal(leverFromDrag(0, 200, 100), 1);
  assert.equal(leverFromDrag(1, 100, 300), 0);
});
