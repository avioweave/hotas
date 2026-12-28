// The demo's pretend airplane and the pictures' hit testing (pure parts of the demo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAirplane, fromHotas, step, sceneState, partItems, IDLE_RPM, FULL_RPM } from '../demo/airplane.js';
import { hitStick, gripPoint, spotAt, spotLine, hitRadius, hat4Lit, povLit, stageLit, GRIP_SPOTS, BASE_SPOTS } from '../demo/stick-picture.js';
import { STICK_BUTTON_BY_NUMBER, STICK_HATS } from '../src/index.js';
import { hitThrottle, throttleSpots, hitBoxes, leverFromDrag, dialAngle, grooveShift, knobRoll, drawThrottle, THROTTLE_W, THROTTLE_H, throttleReadout, GUARD_BARS, leverNotchY, scaleY, SCALE_TICKS } from '../demo/throttle-picture.js';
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
  const want = { trigger: 1, A: 2, B: 3, D: 5, 'pinky switch': 6 };
  for (const v of STICK_STATES) {
    for (const [id, n] of Object.entries(want)) {
      const s = GRIP_SPOTS.find((x) => x.id === id);
      for (const [gx, gy] of s.len ? [[s.x, s.y - s.len / 2], [s.x, s.y], [s.x, s.y + s.len / 2]] : [[s.x, s.y]]) {
        const p = gripPoint(v, gx, gy);
        assert.deepEqual(hitStick(p.x, p.y, v), { kind: 'button', n }, `${id} = button ${n}`);
      }
    }
    assert.equal(STICK_BUTTON_BY_NUMBER[6].label, 'Pinky switch');
    assert.equal(STICK_BUTTON_BY_NUMBER[5].label, 'D');
    for (const s of BASE_SPOTS) assert.deepEqual(hitStick(s.x, s.y, v), { kind: 'button', n: s.n });
    const thumb = GRIP_SPOTS.find((x) => x.kind === 'thumb'), tp = spotAt(v, thumb);
    assert.deepEqual(hitStick(tp.x, tp.y, v), { kind: 'thumb', n: 4 }, 'the thumb stick presses in as button 4');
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
  const drawn = new Set([...GRIP_SPOTS, ...BASE_SPOTS].flatMap((x) => x.stages || (x.first ? [x.first, x.first + 1, x.first + 2, x.first + 3] : x.n ? [x.n] : [])));
  for (const n of [15, 16, 17]) assert.ok(!drawn.has(n), `button ${n} (not placed yet) is not drawn`);
  assert.equal(GRIP_SPOTS.find((x) => x.kind === 'thumb').n, 4, 'the thumb stick press is button 4');
});

test('stick picture: a control can list stages; a two-stage lever lights stage 1, then stage 2', () => {
  const six = GRIP_SPOTS.find((x) => x.id === 'pinky switch');
  assert.equal(six.stages, undefined, 'this stick\'s pinky switch is single-stage');
  assert.equal(stageLit(six, new Set([6])), 1);
  assert.equal(stageLit(six, new Set([4])), 0, 'single stage: button 4 is the thumb stick, not a second stage');
  const twoStage = { ...six, stages: [6, 4] };                    // what a confirmed second stage would look like
  assert.equal(stageLit(twoStage, new Set()), 0);
  assert.equal(stageLit(twoStage, new Set([6])), 1);
  assert.equal(stageLit(twoStage, new Set([6, 4])), 2);
});

test('stick picture: no two hit areas overlap (the long pinky switch included)', () => {
  const segDist = (a, b, c, d) => Math.min(...[[a, c, d], [b, c, d], [c, a, b], [d, a, b]].map(([p, q, r]) => {
    const dx = r.x - q.x, dy = r.y - q.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / l)) : 0;
    return Math.hypot(p.x - (q.x + t * dx), p.y - (q.y + t * dy));
  }));
  for (const v of STICK_STATES) {
    const spots = [...GRIP_SPOTS, ...BASE_SPOTS];
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const [a, b] = spotLine(v, spots[i]), [c, d] = spotLine(v, spots[j]);
      assert.ok(segDist(a, b, c, d) > hitRadius(spots[i]) + hitRadius(spots[j]), `${spots[i].id} overlaps ${spots[j].id}`);
    }
  }
});

test('stick picture: the confirmed layout', () => {
  const at = (id) => GRIP_SPOTS.find((x) => x.id === id);
  assert.ok(Math.abs(at('H1').x - at('H2').x) < 1 && at('H1').y > at('H2').y, 'H2 below H1, one column');
  assert.ok(at('POV').x < at('H1').x - at('H1').r, 'POV to the left of the hats');
  assert.ok(Math.abs(at('POV').y - (at('H1').y + at('H2').y) / 2) < 1, 'POV halfway between H1 and H2');
  assert.ok(at('A').x > at('H1').x && at('A').y > at('H1').y, 'A upper right of the hats');
  assert.ok(at('B').side && at('B').x > at('A').x && Math.abs(at('B').y - at('H1').y) < 6, 'B on the right side face, level with H1');
  assert.ok(at('B').y < at('A').y, 'A higher (on top), B lower on the side');
  assert.ok(at('pinky switch').y < at('trigger').y && at('pinky switch').len > 0, 'the pinky switch (6) below the index trigger');
  assert.ok(Math.abs(at('D').y - at('pinky switch').y) < 1 && at('D').x < at('pinky switch').x, 'D right behind the pinky switch');
  assert.ok(at('pinky switch').x - at('pinky switch').r - (at('D').x + at('D').r) <= 3, 'D touches (is next to) the pinky switch');
  const thumb = at('thumb');
  assert.ok(thumb.y < at('H2').y - at('H2').r && thumb.y < 96, 'the thumb stick is below the hats, on the stalk');
  assert.ok(thumb.stem > thumb.x, 'it comes out of the side of the stalk');
});

const LEVER_STATES = [{ left: 0, right: 0 }, { left: 1, right: 1 }, { left: 1, right: 0 }, { left: 0, right: 1 }, { left: 0.5, right: 0.3 }];
const centerOf = (b) => [b.x + b.w / 2, b.y + b.h / 2];

test('throttle picture: every control has a hit area, and its middle hits that control', () => {
  const ids = hitBoxes().map((b) => b.id);
  for (const want of ['knob', 'K1', 'lock', 'F', 'G', 'SLD', 'E', 'H3', 'H4', 'thumb', 'I', 'H', 'TGL1', 'TGL2', 'TGL3', 'TGL4', 'RTY3', 'RTY4', 'SW1/SW2', 'SW3/SW4', 'SW5/SW6', 'MODE', 'MODE M1', 'MODE M2', 'MODE S1']) {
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
    for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= THROTTLE_W && b.y + b.h <= THROTTLE_H, `${b.id} inside the canvas`);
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

test('the throttle layout as seen on the real unit', () => {
  // base right side: TGL4 .. RTY4 top to bottom, alternating right / left
  const order = ['TGL4', 'TGL3', 'TGL2', 'TGL1', 'RTY3', 'RTY4'];
  const boxes = order.map((id) => hitBoxes().find((b) => b.id === id));
  for (let i = 1; i < boxes.length; i++) assert.ok(centerOf(boxes[i])[1] > centerOf(boxes[i - 1])[1], `${order[i]} below ${order[i - 1]}`);
  boxes.forEach((b, i) => assert.equal(centerOf(b)[0] > 341, i % 2 === 0, `${order[i]} on the ${i % 2 ? 'left' : 'right'}`));
  const at = (id) => centerOf(hitBoxes().find((b) => b.id === id));
  // the bottom row: MODE, SW1/2, SW3/4, SW5/6 left to right, level with MODE, spread wider than the column above:
  // the column ends over half of SW5/6
  const row = ['MODE', 'SW1/SW2', 'SW3/SW4', 'SW5/SW6'].map(at);
  for (let i = 1; i < row.length; i++) { assert.ok(row[i][0] > row[i - 1][0] + 100, 'left to right, spread out'); assert.ok(Math.abs(row[i][1] - row[0][1]) < 1, 'level with MODE'); }
  assert.ok(row[0][0] < 100 && row[0][1] > 400, 'MODE bottom left');
  const colRight = Math.max(...throttleSpots().filter((x) => /^(TGL|RTY)/.test(x.id)).map((x) => (x.r ? x.x + x.r : x.x + x.w)));
  const sw56 = hitBoxes().find((b) => b.id === 'SW5/SW6');
  assert.ok(Math.abs(colRight - (sw56.x + sw56.w / 2)) <= 3, 'the column above ends over the middle of SW5/6');
  for (const sp of throttleSpots().filter((x) => /^SW/.test(x.id))) assert.ok(sp.look === 'toggle' && /^SW\d$/.test(sp.upLabel) && /^SW\d$/.test(sp.downLabel), `${sp.id}: one toggle, two labels`);
  // right lever: F above G, hanging off its right side; nothing under G; SLD in the gap between them (0.1.5)
  const F = throttleSpots().find((x) => x.id === 'F'), G = throttleSpots().find((x) => x.id === 'G');
  const grip = throttleSpots().find((x) => x.lever === 'right');
  assert.ok(F.profile && G.profile && G.upsideDown && !F.upsideDown, 'both drawn in profile; G is the mirror image');
  assert.ok(Math.abs(F.x - G.x) < 1 && F.y < G.y, 'G directly below F');
  assert.ok(F.x + F.w / 2 > grip.x + grip.w, 'the pair hangs off the side of the lever');
  const under = hitBoxes().filter((b) => b.id !== 'G' && b.id !== 'F' && b.kind !== 'grip' && b.x < G.x + G.w / 2 && b.x + b.w > G.x - G.w / 2 && b.y > G.y && b.y < grip.y + grip.h);
  assert.deepEqual(under.map((b) => b.id), [], 'nothing under G');
  assert.ok(at('H3')[0] < G.x - G.w / 2 && at('H3')[1] < at('H4')[1] && Math.abs(at('H3')[0] - at('H4')[0]) < 1, 'H3, then H4 below it, left of the dials');
  assert.ok(at('H3')[0] > at('E')[0], 'H3 right of E');
  const sld = throttleSpots().find((b) => b.id === 'SLD');
  assert.ok(sld.y >= F.y + F.h / 2 && sld.y + sld.h <= G.y - G.h / 2, 'SLD in the gap between F and G');
  assert.ok(Math.abs(at('SLD')[1] - (F.y + G.y) / 2) < 1, 'SLD halfway between F and G');
  assert.ok(at('E')[1] < at('thumb')[1], 'E above the thumb stick');
  // triggers: I top-left (behind the lever, dashed), H top-right
  const I = throttleSpots().find((x) => x.id === 'I'), H = throttleSpots().find((x) => x.id === 'H');
  assert.ok(I.behind && I.x < grip.x + 20 && I.y < grip.y + 12, 'I at the top left, behind');
  assert.ok(!H.behind && H.x + H.w > grip.x + grip.w - 20 && H.y < grip.y + 12, 'H at the top right');
  // left lever: the lock at its lower left; the knob on the left corner; K1 behind
  const left = throttleSpots().find((x) => x.lever === 'left'), lock = throttleSpots().find((x) => x.id === 'lock');
  assert.ok(lock.x < left.x + left.w / 2 && lock.y > left.y + left.h / 2 && lock.y + lock.h < left.y + left.h, 'lock at the lower left of the left lever');
  assert.ok(throttleSpots().find((x) => x.id === 'K1').behind);
});

test('dials: RTY3 / RTY4 turn clockwise on screen; F and G scroll their grooves as confirmed by hand', () => {
  for (const b of hitBoxes().filter((x) => x.kind === 'dial')) {
    const up = b.spot.upsideDown, a0 = dialAngle(0, up), a1 = dialAngle(0.5, up), a2 = dialAngle(1, up);
    if (up) assert.ok(a0 > a1 && a1 > a2, `${b.id}: drawn angle falls as Rz rises`);
    else assert.ok(a0 < a1 && a1 < a2, `${b.id}: drawn angle rises clockwise`);
    assert.equal(Math.abs(a2 - a0), 270, `${b.id}: 270 degrees of travel`);
  }
  const dF = dialAngle(0.6, false) - dialAngle(0.4, false), dG = dialAngle(0.6, true) - dialAngle(0.4, true);
  const sF = grooveShift(0.6, false) - grooveShift(0.4, false), sG = grooveShift(0.6, true) - grooveShift(0.4, true);
  assert.ok(sF < 0, 'F: grooves scroll left as Z rises');
  assert.ok(sG < 0, 'G: grooves scroll left as Rz rises (flipped in 0.1.4: the other way looked backwards by hand)');
  assert.equal(grooveShift(0, false), -0); assert.ok(Math.abs(grooveShift(1, true)) > 40, 'a full turn scrolls them a long way');
  assert.ok(dF > 0 && dG < 0 && Math.abs(dF + dG) < 1e-9, 'same delta, opposite rotation');
});

test('0.1.4: F / G short straight part, MODE stacked, no readout text on the drawing, guard bars both sides', async () => {
  const F = throttleSpots().find((x) => x.id === 'F'), G = throttleSpots().find((x) => x.id === 'G');
  assert.ok(F.h <= 26 && G.h <= 26, 'profiles: the straight part is about a quarter of 0.1.3\'s (34 -> 9 px)');
  const at = (id) => centerOf(hitBoxes().find((b) => b.id === id));
  const [m1, m2, s1] = ['MODE M1', 'MODE M2', 'MODE S1'].map(at);
  assert.ok(Math.abs(m1[0] - m2[0]) < 1 && Math.abs(m2[0] - s1[0]) < 1 && m1[1] < m2[1] && m2[1] < s1[1], 'M1 top, M2 middle, S1 bottom, one column');
  const mode = hitBoxes().find((b) => b.id === 'MODE');
  for (const [pos, dy] of [['M1', -18], ['M2', 0], ['S1', 18]]) assert.deepEqual(hitThrottle(mode.x + mode.w / 2, mode.y + mode.h / 2 + dy), { kind: 'mode', position: pos });
  // every SW switch has a guard bar on both sides, clear of the switch and inside the base
  const sws = hitBoxes().filter((b) => /^SW/.test(b.id));
  for (const b of sws) {
    assert.ok(GUARD_BARS.some((g) => g + 4 <= b.x && g > b.x - 70), `${b.id}: a bar on its left`);
    assert.ok(GUARD_BARS.some((g) => g - 4 >= b.x + b.w && g < b.x + b.w + 70), `${b.id}: a bar on its right`);
  }
  assert.ok(Math.max(...GUARD_BARS) + 4 <= THROTTLE_W - 10, 'the last bar is inside the base');
  // no text but short labels: draw onto a recording context and check every string
  const texts = [];
  const ctx = new Proxy({}, { get: (t, k) => (k === 'fillText' ? (s) => texts.push(String(s)) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  drawThrottle(ctx, { levers: { left: { mark: 13, power: 0, pos: 13 }, right: { mark: 13, power: 0, pos: 13 } }, power: 0, controls: { mode: 'M1' }, pressed: new Set() });
  for (const t of texts) assert.ok(t.length <= 5 && !/mark|power|%/i.test(t), `only short labels on the drawing, not "${t}"`);
  assert.ok(texts.includes('M1') && texts.includes('SW5') && texts.includes('G'));
  assert.equal(throttleReadout({ levers: { left: { mark: 13, power: 0, pos: 13 }, right: { mark: 50, power: 0.33, pos: 50 } }, power: 0.165 }), 'Left: mark 13, 0% · Right: mark 50, 33% · Engine power 17%');
});

test('the left lever wheel rolls: stripes scroll up for 30, down for 31, still otherwise', () => {
  assert.deepEqual(knobRoll(false, false, 1234), { phase: 0, shift: 0 });
  const up = [0, 25, 50].map((t) => knobRoll(true, false, t)), down = [0, 25, 50].map((t) => knobRoll(false, true, t));
  assert.ok(up.every((r) => r.shift < 0) && down.every((r) => r.shift > 0), 'the wheel nudges the same way');
  assert.ok(up[1].phase < up[0].phase && up[2].phase < up[1].phase, 'up: stripes move up (negative y) over time');
  assert.ok(down[1].phase > down[0].phase && down[2].phase > down[1].phase, 'down: stripes move down over time');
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

test('0.1.5: a gap between F and G with SLD in it on their left edge; the E / thumb / H3 / H4 cluster low on the right; a thin grip', () => {
  const sp = (id) => throttleSpots().find((x) => x.id === id);
  const F = sp('F'), G = sp('G'), sld = sp('SLD'), grip = throttleSpots().find((x) => x.lever === 'right');
  const fBottom = F.y + F.h / 2, gTop = G.y - G.h / 2;
  assert.ok(gTop - fBottom >= 20, `a visible gap between F and G (${gTop - fBottom} px)`);
  assert.ok(Math.abs(sld.x - (F.x - F.w / 2)) <= 1 && Math.abs(sld.x - (G.x - G.w / 2)) <= 1, 'SLD lined up with F / G\'s left edge');
  assert.ok(sld.x + sld.w <= F.x + F.w / 2, 'SLD no wider than the dials');
  const midY = grip.y + grip.h / 2 - 20;
  for (const id of ['E', 'thumb', 'H3', 'H4']) {
    const b = hitBoxes().find((x) => x.id === id), [cx, cy] = centerOf(b);
    assert.ok(cy > G.y + G.h / 2, `${id} below G (the lower part of the grip)`);
    assert.ok(cy > midY, `${id} in the lower half of the grip`);
    assert.ok(cx > grip.x + 20, `${id} away from the grip's left edge`);
  }
  assert.ok(grip.w <= 140, `the right grip is thin (${grip.w} px, was 212)`);
  assert.ok(THROTTLE_W <= 450, `the canvas is narrower than 0.1.4's 500 px (${THROTTLE_W})`);
});

test('0.1.5: every SW switch sits centered between its two guard bars (within 1 px)', () => {
  const bars = [...GUARD_BARS].sort((a, b) => a - b);
  const sws = hitBoxes().filter((b) => /^SW/.test(b.id)).sort((a, b) => a.x - b.x);
  assert.equal(sws.length, 3); assert.equal(bars.length, 4, 'one bar each side of every switch, shared between neighbours');
  sws.forEach((b, k) => {
    const cx = b.x + b.w / 2, left = bars.filter((g) => g < cx).pop(), right = bars.find((g) => g > cx);
    assert.equal(bars.indexOf(left), k, `${b.id}: its own left bar`);
    assert.ok(Math.abs(cx - (left + right) / 2) <= 1, `${b.id} at ${cx}, bars ${left} / ${right}: centered`);
    assert.ok(left + 4 <= b.x && right - 4 >= b.x + b.w, `${b.id} clear of both bars`);
  });
});
