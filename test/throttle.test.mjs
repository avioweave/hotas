// The throttle: lever normalization (forward = full power), the MODE knob, the SLD switch, the hats, the thumb-stick
// press, the button map and the throttle calibration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Hotas, createMockHotas, throttleControls, normalizeAxis, normCalibration, createCalibration, THROTTLE_CAL_STEPS,
  THROTTLE_DEFAULT_CALIBRATION, THROTTLE_BUTTONS, THROTTLE_BUTTON_BY_NUMBER, THROTTLE_HATS, THROTTLE_AXES,
  inputLayout, decodeReport, throttleCollections, writeBits, dialReading, leverScale, scalePosition, rawForPosition,
} from '../src/index.js';

const lever = (axis) => normCalibration(THROTTLE_DEFAULT_CALIBRATION[axis], [0, 1023], false);

test('levers: the forward stop (raw 0-14, including the 11 / 7 it springs back to) reads exactly full power', () => {
  for (const raw of [0, 7, 11, 14, 20]) assert.equal(normalizeAxis(raw, lever('X')), 1, `X raw ${raw}`);
  for (const raw of [0, 6, 7]) assert.equal(normalizeAxis(raw, lever('Y')), 1, `Y raw ${raw}`);
  assert.equal(normalizeAxis(1023, lever('X')), 0, 'all the way back = idle = 0%');
  assert.equal(normalizeAxis(1005, lever('X')), 0, 'inside the 2% dead zone at the back');
  const mid = normalizeAxis(511, lever('X'));
  assert.ok(mid > 0.49 && mid < 0.51, `half way: ${mid}`);
});

test('a real-shaped report: every field and the named controls', async () => {
  const L = inputLayout(throttleCollections());
  const b = new Uint8Array(13);
  writeBits(b, 0, 10, 11); writeBits(b, 10, 10, 1023);
  writeBits(b, 19 + 32, 1, 1); writeBits(b, 19 + 34, 1, 1);
  b[7] = 255; b[8] = 127; b[9] = 0; b[10] = 127; b[11] = 200; b[12] = 50;
  const bus = createMockHotas({ stick: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  bus.throttle.rawReport(b);
  const s = t.state;
  assert.deepEqual(s.raw, decodeReport(L, 0, b).raw);
  assert.deepEqual(s.raw, { X: 11, Y: 1023, Z: 255, Rx: 127, Rz: 0, Ry: 127, Slider: 200, Dial: 50 });
  assert.equal(s.named.left, 1, 'left lever forward: full power');
  assert.equal(s.named.right, 0, 'right lever back: idle');
  assert.equal(s.named.power, 0.5);
  assert.equal(s.named.dialF, 1, 'dial F full clockwise');
  assert.equal(s.named.dialG, 0);
  assert.equal(s.named.thumbPush, 0, 'thumb stick at rest');
  assert.equal(s.named.thumbY, 0);
  assert.ok(Math.abs(s.named.rty4 - 0.796) < 0.01 && Math.abs(s.named.rty3 - 0.183) < 0.01, `${s.named.rty4} ${s.named.rty3}`);
  assert.equal(s.controls.thumbPressed, true);
  assert.equal(s.controls.mode, 'M1');
  assert.equal(s.controls.slide, 'left');
});

test('MODE knob: exactly one of 34 / 35 / 36 held', () => {
  assert.equal(throttleControls([34]).mode, 'M1');
  assert.equal(throttleControls([35]).mode, 'M2');
  assert.equal(throttleControls([36]).mode, 'S1');
  assert.equal(throttleControls([]).mode, null, 'between positions');
  assert.equal(throttleControls([34, 35]).mode, null, 'two at once: unknown');
});

test('SLD slide switch: one latching bit (33 held = right)', async () => {
  assert.equal(throttleControls([33]).slide, 'right');
  assert.equal(throttleControls([]).slide, 'left');
  const bus = createMockHotas({ stick: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  const sides = [];
  t.addEventListener('slide', (e) => sides.push(e.detail.side));
  bus.throttle.slide('left');
  bus.throttle.slide('right');
  bus.throttle.slide('left');
  assert.deepEqual(sides, ['right', 'left'], 'the first report sets the starting side quietly');
});

test('hat-button pairs: H3 20-23, H4 24-27; toggles, rocker, knob, thumb press', () => {
  assert.deepEqual(THROTTLE_HATS, { H3: { up: 20, push: 21, down: 22, pull: 23 }, H4: { up: 24, push: 25, down: 26, pull: 27 } });
  for (const [hat, dirs] of Object.entries(THROTTLE_HATS)) {
    for (const [dir, n] of Object.entries(dirs)) assert.equal(throttleControls([n]).hats[hat], dir, `${hat} ${dir}`);
  }
  assert.deepEqual(throttleControls([]).hats, { H3: 'center', H4: 'center' });
  const c = throttleControls([12, 15, 17, 18, 28, 31, 32, 6, 11]);
  assert.deepEqual(c.toggles, { TGL1: 'up', TGL2: 'down', TGL3: 'down', TGL4: 'up' });
  assert.equal(c.rocker, 'up');
  assert.equal(c.knob, 'back');
  assert.equal(c.thumbPressed, true);
  assert.deepEqual(c.switches, { SW1: true, SW2: false, SW3: false, SW4: false, SW5: false, SW6: true });
});

test('the button map names all 36 buttons, exported like the yoke\'s', () => {
  assert.equal(THROTTLE_BUTTONS.length, 36);
  assert.deepEqual(THROTTLE_BUTTONS.map((b) => b.number), Array.from({ length: 36 }, (_, i) => i + 1));
  assert.ok(THROTTLE_BUTTONS.every((b) => b.label), 'every button has a name');
  const named = (n) => THROTTLE_BUTTON_BY_NUMBER[n].label;
  assert.deepEqual([1, 2, 3, 4, 5, 32, 33].map(named), ['E (silver button)', 'dial F pressed', 'dial G pressed', 'trigger I', 'trigger H', 'thumb stick pressed down', 'SLD slide switch right (on)']);
  assert.deepEqual(THROTTLE_AXES, { left: 'X', right: 'Y', dialF: 'Z', dialG: 'Rz', thumbPush: 'Rx', thumbY: 'Ry', rty3: 'Dial', rty4: 'Slider' });
});

test('throttle calibration: both levers, both dials, the thumb stick, RTY3 / RTY4; forward learned as full power', () => {
  const ranges = { X: [0, 1023], Y: [0, 1023], Z: [0, 255], Rx: [0, 255], Rz: [0, 255], Ry: [0, 255], Slider: [0, 255], Dial: [0, 255] };
  const cal = createCalibration({ steps: THROTTLE_CAL_STEPS, ranges, centered: ['Rx', 'Ry'] });
  const rest = { X: 1023, Y: 1023, Z: 0, Rz: 0, Rx: 127, Ry: 127, Slider: 0, Dial: 0 };
  let t = 0, s;
  const hold = (raw) => { for (let k = 0; k < 32; k++, t += 20) s = cal.update({ ...rest, ...raw }, t); };
  hold({});                                           // levers resting at idle: the center step only checks the thumb stick
  assert.equal(s.step, 'dialRest');
  hold({ Z: 130, Rz: 126 });                          // dials F and G at rest (any steady place)
  assert.equal(s.step, 'leftForward');
  hold({});
  assert.equal(s.step, 'leftForward', 'a lever resting at the idle stop is not taken for forward');
  // F springs back to 130 after its turns (checked during G's first step); G stays at 1 where it was left
  const F = { Z: 130 };
  for (const raw of [{ X: 11 }, { X: 1023 }, { Y: 7 }, { Y: 1023 }, { Z: 255 }, { Z: 0 }, { ...F, Rz: 254 }, { ...F, Rz: 1 }, { ...F, Rz: 1, Rx: 255 }, { ...F, Rz: 1, Rx: 0 }, { ...F, Rz: 1, Ry: 0 }, { ...F, Rz: 1, Ry: 255 }, { ...F, Rz: 1, Dial: 255 }, { ...F, Rz: 1, Dial: 0 }, { ...F, Rz: 1, Slider: 255 }, { ...F, Rz: 1, Slider: 0 }]) hold(raw);
  assert.equal(s.done, true);
  assert.deepEqual(s.result.X, { min: 11, max: 1023, invert: true });
  assert.deepEqual(s.result.Y, { min: 7, max: 1023, invert: true });
  assert.deepEqual(s.result.Z, { max: 255, min: 0, invert: false });
  assert.deepEqual(s.result.Rx, { max: 255, min: 0, center: 127, invert: false });
  assert.deepEqual(s.result.Ry, { min: 0, max: 255, center: 127, invert: false });
  assert.equal(s.result.Dial.invert, false);
  assert.deepEqual(s.dials, { Z: { rest: 130, springs: true }, Rz: { rest: 126, springs: false } }, 'rest recorded; F springs back, G stays where left');
});

test('dials F and G read 0-100% (they stay where turned); the press is reported on its own', async () => {
  const bus = createMockHotas({ stick: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  bus.throttle.set({ Z: 130, Rz: 130 });
  bus.throttle.press(2); bus.throttle.press(3);
  const d = t.state.dials;
  assert.equal(d.F.pressed, true); assert.equal(d.G.pressed, true);
  assert.equal(d.F.text, 'F: 51% (turned clockwise)', 'pressing does not change the turn reading');
  assert.equal(d.G.line1, 'G: 51%');
  bus.throttle.release(2);
  assert.equal(t.state.dials.F.pressed, false, 'the press is its own reading');
  bus.throttle.set({ Z: 0 });
  assert.equal(t.state.dials.F.text, 'F: 0% (not turned)');
  bus.throttle.set({ Z: 255 });
  assert.equal(t.state.dials.F.text, 'F: 100% (fully clockwise)');
  // option, for a dial that springs back: an offset from its resting point
  t.setDial('Z', { springs: true, rest: 128 });
  bus.throttle.set({ Z: 130 });
  assert.equal(t.state.dials.F.text, 'F: centered');
  bus.throttle.set({ Z: 179 });
  assert.equal(t.state.dials.F.text, 'F: +40% clockwise');
  bus.throttle.set({ Z: 96 });
  assert.equal(t.state.dials.F.text, 'F: −25% counter-clockwise');
  assert.throws(() => t.setDial('Dial', {}), /no spring-back dial Dial/);
});

test('dial rest (springs option) = the value seen at connect, or 128 before anything is seen', async () => {
  const bus = createMockHotas({ stick: false, throttleOptions: { rest: { X: 1023, Y: 1023, Rx: 127, Ry: 127, Z: 140, Rz: 120, Dial: 0, Slider: 0 } } });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0, throttle: { dials: { Z: { springs: true }, Rz: { springs: true } } } }).connect();
  assert.equal(t.state.dials.F.rest, 128, 'nothing seen yet');
  bus.throttle.send();
  assert.deepEqual([t.state.dials.F.rest, t.state.dials.G.rest], [140, 120]);
  assert.equal(t.state.dials.F.text, 'F: centered');
  assert.equal(dialReading('G', null).text, 'G: ?');
});

test('the printed scale: each measured point gives its mark (±2) and power', () => {
  // raw counts worked back from what v0.1.0 showed at each printed mark (see src/lever-scale.js)
  const v010raw = (pct) => 1023 * (0.02 + 0.96 * (1 - pct / 100));
  const cases = [
    { raw: 1023, mark: 13, power: 0, extra: 0, line: 0 },             // fully back: about mark 13
    { raw: v010raw(33), mark: 50, power: (50 - 13) / 87, extra: 0, line: 0 },
    { raw: v010raw(89), mark: 100, power: 1, extra: 0, line: 0 },
    { raw: v010raw(98), mark: 100, power: 1, line: 1 },               // the extra zone, 1st line
    { raw: 11, mark: 100, power: 1, extra: 1, line: 2 },              // the forward stop, 2nd line
  ];
  for (const c of cases) {
    const l = leverScale(c.raw);
    assert.ok(Math.abs(l.mark - c.mark) <= 2, `raw ${Math.round(c.raw)}: mark ${l.mark}, expected ${c.mark}`);
    assert.ok(Math.abs(l.power - c.power) <= 0.03, `raw ${Math.round(c.raw)}: power ${l.power}, expected ${c.power}`);
    if (c.extra != null) assert.ok(Math.abs(l.extra - c.extra) <= 0.05, `raw ${Math.round(c.raw)}: extra ${l.extra}`);
    assert.equal(l.extraLine, c.line, `raw ${Math.round(c.raw)}: extra line`);
  }
  assert.equal(leverScale(679).markText, 'Mark: 50 on the throttle scale');
  assert.equal(leverScale(1023).powerText, 'Power: 0%');
  assert.equal(leverScale(129).powerText, 'Power: 100%');
  assert.equal(leverScale(40).powerText, 'Power: 100% + extra (1st line)');
  assert.equal(leverScale(7).powerText, 'Power: 100% + extra (2nd line)', 'the right lever rests further forward: clamped to the stop');
  assert.equal(leverScale(2000).mark, 13, 'clamped at the back stop');
  for (const pos of [13, 30, 50, 75, 100, 108, 111]) assert.ok(Math.abs(scalePosition(rawForPosition(pos)) - pos) < 0.2, `round trip ${pos}`);
});

test('state.levers and engine power follow the printed scale; link levers keeps both in step', async () => {
  const bus = createMockHotas({ stick: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  bus.throttle.set({ X: 679, Y: 1023 });
  assert.equal(t.state.levers.left.mark, 50);
  assert.equal(t.state.levers.right.mark, 13);
  assert.ok(Math.abs(t.state.named.power - (37 / 87) / 2) < 0.01, `engine power = average of the two: ${t.state.named.power}`);
  t.linkLevers = true;
  assert.deepEqual(t.state.levers.right, t.state.levers.left, 'linked: the right lever reads the left one');
  assert.ok(Math.abs(t.state.named.power - 37 / 87) < 0.01);
  bus.throttle.set({ X: 11 });
  assert.equal(t.state.levers.right.extraLine, 2);
  assert.equal(t.state.named.power, 1);
});

test('RTY3 / RTY4 stay 0-100% (clockwise = 255)', async () => {
  const bus = createMockHotas({ stick: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 }).connect();
  bus.throttle.set({ Dial: 255, Slider: 0 });
  assert.equal(t.state.named.rty3, 1);
  assert.equal(t.state.named.rty4, 0);
  assert.deepEqual(Object.keys(t.state.dials), ['F', 'G'], 'only F and G get the rest / spring reading');
});

test('throttle calibration does not guess springs when a dial rested at one of its ends', () => {
  const ranges = { X: [0, 1023], Y: [0, 1023], Z: [0, 255], Rx: [0, 255], Rz: [0, 255], Ry: [0, 255], Slider: [0, 255], Dial: [0, 255] };
  const cal = createCalibration({ steps: THROTTLE_CAL_STEPS, ranges, centered: ['Rx', 'Ry'] });
  const rest = { X: 1023, Y: 1023, Z: 0, Rz: 0, Rx: 127, Ry: 127, Slider: 0, Dial: 0 };
  let t = 0, s;
  const hold = (raw) => { for (let k = 0; k < 32; k++, t += 20) s = cal.update({ ...rest, ...raw }, t); };
  for (const raw of [{}, {}, { X: 11 }, { X: 1023 }, { Y: 7 }, { Y: 1023 }, { Z: 255 }, { Z: 0 }, { Rz: 254 }, { Rz: 1 }, { Rx: 255 }, { Rx: 0 }, { Ry: 0 }, { Ry: 255 }, { Dial: 255 }, { Dial: 0 }, { Slider: 255 }, { Slider: 0 }]) hold(raw);
  assert.equal(s.done, true);
  assert.deepEqual(s.dials, { Z: { rest: 0 }, Rz: { rest: 0 } }, 'rest recorded, springs left undecided');
});
