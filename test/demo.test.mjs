// The demo's pretend airplane and the pictures' hit testing (pure parts of the demo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAirplane, fromHotas, step, sceneState, partItems, IDLE_RPM, FULL_RPM } from '../demo/airplane.js';
import { hitStick, gripPoint, spotAt, hitRadius, hat4Lit, povLit, GRIP_SPOTS, BASE_SPOTS } from '../demo/stick-picture.js';
import { STICK_BUTTON_BY_NUMBER, STICK_HATS } from '../src/index.js';
import { hitThrottle, throttleSpots, hitBoxes, leverFromDrag, dialAngle, leverNotchY, scaleY, SCALE_TICKS } from '../demo/throttle-picture.js';
import { leverScale } from '../src/index.js';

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

const STICK_STATES = [{ roll: 0, pitch: 0 }, { roll: 1, pitch: -1 }, { roll: -0.6, pitch: 0.7 }, { roll: -1, pitch: 1 }];

test('stick picture: each named control is hit as its own button, also when the grip leans', () => {
  const want = { trigger: 1, A: 2, B: 3, D: 5, 'pinky trigger': 6 };
  for (const v of STICK_STATES) {
    for (const [id, n] of Object.entries(want)) {
      const s = GRIP_SPOTS.find((x) => x.id === id), p = spotAt(v, s);
      assert.deepEqual(hitStick(p.x, p.y, v), { kind: 'button', n }, `${id} = button ${n}`);
      assert.match(STICK_BUTTON_BY_NUMBER[n].label, new RegExp(id === 'pinky trigger' ? 'pinky trigger' : id === 'trigger' ? '^trigger' : `^${id} `), `${id}'s map name`);
    }
    for (const s of BASE_SPOTS) assert.deepEqual(hitStick(s.x, s.y, v), { kind: 'button', n: s.n });
    const thumb = GRIP_SPOTS.find((x) => x.kind === 'thumb'), tp = spotAt(v, thumb);
    assert.equal(hitStick(tp.x, tp.y, v).kind, 'thumb');
    const pov = GRIP_SPOTS.find((x) => x.id === 'POV'), c = spotAt(v, pov);
    assert.deepEqual(hitStick(c.x, c.y, v), { kind: 'hat', direction: 'center' });
    for (const [hat, dirs] of Object.entries(STICK_HATS)) {
      const s = GRIP_SPOTS.find((x) => x.id === hat);
      for (const [dir, n] of Object.entries(dirs)) {
        const [dx, dy] = { up: [0, 1], right: [1, 0], down: [0, -1], left: [-1, 0] }[dir];
        const p = gripPoint(v, s.x + dx * s.r * 0.62, s.y + dy * s.r * 0.62);
        assert.deepEqual(hitStick(p.x, p.y, v), { kind: 'button', n }, `${hat} ${dir} = button ${n}`);
      }
    }
  }
  const pov = GRIP_SPOTS.find((x) => x.id === 'POV'), up = gripPoint({}, pov.x, pov.y + 9);
  assert.deepEqual(hitStick(up.x, up.y, {}), { kind: 'hat', direction: 'up' });
});

test('stick picture: no two hit areas overlap', () => {
  for (const v of STICK_STATES) {
    const spots = [...GRIP_SPOTS, ...BASE_SPOTS];
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spotAt(v, spots[i]), b = spotAt(v, spots[j]);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > hitRadius(spots[i]) + hitRadius(spots[j]), `${spots[i].id} overlaps ${spots[j].id}`);
    }
  }
});

test('stick picture: the confirmed layout (H1 top right, A right of H1, POV lower left of A, H2 below H1)', () => {
  const at = (id) => GRIP_SPOTS.find((x) => x.id === id);
  assert.ok(at('H1').x > 0 && at('H1').y > at('H2').y, 'H1 top right, H2 below it');
  assert.ok(at('A').x > at('H1').x, 'A to the right of H1');
  assert.ok(at('POV').x < at('A').x && at('POV').y < at('A').y, 'POV lower left of A');
  assert.ok(at('B').x > at('POV').x && at('B').y < at('POV').y, 'B on the right side, lower');
  assert.ok(at('pinky trigger').y < at('D').y && at('D').y < at('trigger').y, 'trigger, then D, then the pinky trigger down the grip');
});

test('stick picture: the hats light the right element', () => {
  const h1 = GRIP_SPOTS.find((x) => x.id === 'H1'), h2 = GRIP_SPOTS.find((x) => x.id === 'H2');
  assert.equal(hat4Lit(h1, new Set([8])), 'right');
  assert.equal(hat4Lit(h1, new Set([10])), 'left');
  assert.equal(hat4Lit(h1, new Set([13])), 'center', 'an H2 button does not light H1');
  assert.equal(hat4Lit(h2, new Set([13])), 'down');
  assert.equal(hat4Lit(h2, new Set([11, 2])), 'up');
  assert.equal(povLit('up-left'), 'up-left');
  assert.equal(povLit('center'), 'center');
  assert.equal(povLit(undefined), 'center');
});

const LEVER_STATES = [{ left: 0, right: 0 }, { left: 1, right: 1 }, { left: 1, right: 0 }, { left: 0, right: 1 }, { left: 0.5, right: 0.3 }];
const centerOf = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('throttle picture: every control has a hit area, and its middle hits that control', () => {
  const ids = hitBoxes().map((b) => b.id);
  for (const want of ['knob', 'K1', 'F', 'G', 'SLD', 'E', 'H3', 'H4', 'thumb', 'I', 'H', 'TGL1', 'TGL2', 'TGL3', 'TGL4', 'RTY3', 'RTY4', 'SW1/SW2', 'SW3/SW4', 'SW5/SW6', 'MODE', 'MODE M1', 'MODE M2', 'MODE S1', 'lock']) {
    assert.ok(ids.includes(want), want);
  }
  for (const v of LEVER_STATES) {
    for (const b of hitBoxes(v)) {
      const [x, y] = centerOf(b), hit = hitThrottle(x, y, v), s = b.spot;
      if (b.kind === 'button') assert.deepEqual(hit, { kind: 'button', n: s.n }, b.id);
      if (b.kind === 'dial') assert.deepEqual(hit, { kind: 'dial', axis: s.axis, n: s.n || null }, b.id);
      if (b.kind === 'thumb') assert.deepEqual(hit, { kind: 'thumb', n: 32 }, 'thumb stick press = button 32');
      if (b.kind === 'slide') assert.deepEqual(hit, { kind: 'slide' });
      if (b.kind === 'lock') assert.deepEqual(hit, { kind: 'lock' });
      if (b.kind === 'modeLabel') assert.deepEqual(hit, { kind: 'mode', position: b.position });
    }
  }
  assert.deepEqual(hitThrottle(60, 200, { left: 1 }), { kind: 'grip', lever: 'left' }, 'empty grip = drag the lever');
});

test('throttle picture: no two hit areas overlap, whatever the lever positions', () => {
  for (const v of LEVER_STATES) {
    const boxes = hitBoxes(v);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!overlap, `${a.id} overlaps ${b.id} at ${JSON.stringify(v)}`);
    }
    for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 480 && b.y + b.h <= 480, `${b.id} inside the canvas`);
  }
});

test('the three SW rockers: up half = SW1 / SW3 / SW5, down half = SW2 / SW4 / SW6', () => {
  const want = { 'SW1/SW2': [6, 7], 'SW3/SW4': [8, 9], 'SW5/SW6': [10, 11] };
  for (const [id, [up, down]] of Object.entries(want)) {
    const b = hitBoxes().find((x) => x.id === id);
    assert.equal(b.kind, 'rocker');
    assert.deepEqual(hitThrottle(b.x + b.w / 2, b.y + b.h * 0.25), { kind: 'button', n: up }, `${id} up`);
    assert.deepEqual(hitThrottle(b.x + b.w / 2, b.y + b.h * 0.75), { kind: 'button', n: down }, `${id} down`);
  }
  const k1 = hitBoxes().find((x) => x.id === 'K1');
  assert.deepEqual([hitThrottle(k1.x + 5, k1.y + 5).n, hitThrottle(k1.x + 5, k1.y + k1.h - 5).n], [28, 29]);
  const knob = hitBoxes().find((x) => x.id === 'knob');
  assert.deepEqual([hitThrottle(knob.x + 5, knob.y + 5).n, hitThrottle(knob.x + 5, knob.y + knob.h - 5).n], [30, 31]);
  const tgl = hitBoxes().find((x) => x.id === 'TGL3');
  assert.deepEqual(hitThrottle(tgl.x + 5, tgl.y + tgl.h - 5), { kind: 'button', n: 17, latch: true }, 'toggles stay two-way and latch');
});

test('the base layout: TGL4 to SW5/SW6 top to bottom, alternating right / left', () => {
  const order = ['TGL4', 'TGL3', 'TGL2', 'TGL1', 'RTY3', 'RTY4', 'SW1/SW2', 'SW3/SW4', 'SW5/SW6'];
  const boxes = order.map((id) => hitBoxes().find((b) => b.id === id));
  for (let i = 1; i < boxes.length; i++) assert.ok(centerOf(boxes[i])[1] > centerOf(boxes[i - 1])[1], `${order[i]} below ${order[i - 1]}`);
  boxes.forEach((b, i) => assert.equal(centerOf(b)[0] > 426, i % 2 === 0, `${order[i]} on the ${i % 2 ? 'left' : 'right'}`));
  const at = (id) => centerOf(hitBoxes().find((b) => b.id === id));
  assert.ok(at('F')[1] < at('G')[1] && at('G')[1] < at('H3')[1] && at('H3')[1] < at('H4')[1], 'F, G over H3, H4 down the right lever');
  assert.ok(Math.abs(at('G')[0] - at('H3')[0]) < 1, 'G hangs over H3');
  assert.ok(at('SLD')[1] < at('E')[1] && at('E')[1] < at('thumb')[1], 'SLD above E above the thumb stick');
  assert.ok(at('H3')[0] > at('E')[0], 'H3 to the right of E');
  assert.ok(at('MODE')[0] < 100 && at('MODE')[1] > 340, 'MODE bottom left');
});

test('each dial turns clockwise on screen as its axis rises (G upside down too)', () => {
  for (const b of hitBoxes().filter((x) => x.kind === 'dial')) {
    const up = b.spot.upsideDown;
    const a0 = dialAngle(0, up), a1 = dialAngle(0.5, up), a2 = dialAngle(1, up);
    assert.ok(a0 < a1 && a1 < a2, `${b.id}: angles rise clockwise`);
    assert.equal(a2 - a0, 270, `${b.id}: 270 degrees of travel`);
  }
  assert.equal(dialAngle(0, true) - dialAngle(0, false), 180, 'G (upside down) has its zero mark at the bottom');
});

test('levers: dragging a grip up is forward, within the travel (back stop 13 to forward stop 111)', () => {
  assert.equal(leverFromDrag(13, 300, 100), 111);
  assert.equal(leverFromDrag(111, 100, 300), 13);
});

test('the printed scale is drawn as on the throttle: 0-100, then the extra zone; each lever sits beside its mark', () => {
  const marks = SCALE_TICKS.filter((t) => t.kind === 'mark'), extra = SCALE_TICKS.filter((t) => t.kind === 'extra');
  assert.deepEqual(marks.map((t) => t.mark), [0, 25, 50, 75, 100]);
  assert.deepEqual(extra.map((t) => t.line), [1, 2], 'two lines past 100');
  assert.ok(extra.every((t) => t.y < marks[4].y), 'the extra zone is past (forward of) 100');
  assert.ok(marks[0].y > leverNotchY(13), 'mark 0 sits just behind the back stop: no lever reaches it');
  assert.equal(leverNotchY(-50), leverNotchY(13), 'a lever never draws past the back stop');
  assert.equal(leverNotchY(500), leverNotchY(111), 'or past the forward stop');
  // raw counts from the measured points -> the drawn notch sits beside the matching drawn mark, both levers, linked too
  for (const [raw, markPos] of [[1023, 13], [679, 50], [129, 100], [40, 108], [11, 111]]) {
    const lv = leverScale(raw);
    for (const view of [{ levers: { left: lv, right: leverScale(1023) } }, { levers: { left: leverScale(1023), right: lv } }, { levers: { left: lv, right: lv }, linked: true }]) {
      const grips = Object.fromEntries(throttleSpots(view).filter((s) => s.kind === 'grip').map((s) => [s.lever, s]));
      for (const side of ['left', 'right']) {
        if (view.levers[side] !== lv) continue;
        assert.ok(Math.abs(grips[side].y + grips[side].notch - scaleY(markPos)) < 1.5, `${side} at raw ${raw}: beside mark ${markPos}`);
      }
    }
  }
});
