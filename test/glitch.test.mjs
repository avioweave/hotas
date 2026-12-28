import test from 'node:test';
import assert from 'node:assert/strict';
import { Hotas, createMockHotas, encodeReport, IMPOSSIBLE_PAIRS, DEFAULT_SETTLE_MS } from '../src/index.js';
import { createControls } from '../demo/bindings.js';

// Lewis's real throttle, hands off: every second or two one byte of the button area reads with bits 1,2,5,6 (0x66) or
// 0,2,5,6 (0x65) set for about 10 ms, on byte 2 (dial presses F / G), 3 (SW1, SW2, SW5, SW6), 4 (TGL up AND down) or
// 5 (H3 / H4 down + pull), then the normal report again.
async function throttle() {
  const bus = createMockHotas({ throttleSettings: false });
  const t = await new Hotas({ hid: bus.hid, gamepads: null }).connect();   // the default glitch filter (settleMs 20)
  const p = await new Hotas({ hid: bus.hid, gamepads: null }).connect();
  const part = t.part === 'throttle' ? t : p;
  const events = [], controls = createControls();
  part.handleReport(0, restBytes(part), -1000); part.settle(-900);      // at rest (MODE M1 held), counted
  part.addEventListener('button', (e) => { events.push(e.detail); for (const l of controls.button('throttle', e.detail.number, e.detail.pressed, 0)) events.push(l); });
  return { part, events, controls };
}
const REST = { X: 11, Y: 7, Z: 0, Rx: 127, Rz: 0, Ry: 127, Slider: 0, Dial: 0 };
const restBytes = (part, buttons = [34]) => encodeReport(part.layout, part.reportId, { raw: REST, buttons: new Set(buttons) });
const glitch = (bytes, byte, mask) => { const b = bytes.slice(); b[byte] |= mask; return b; };

test('the glitch filter is on by default', async () => {
  const { part } = await throttle();
  assert.equal(part.settleMs, DEFAULT_SETTLE_MS); assert.equal(DEFAULT_SETTLE_MS, 20);
  assert.deepEqual(part.impossiblePairs, IMPOSSIBLE_PAIRS.throttle);
});

test("replaying Lewis's hands-off frames: no presses, no binding toggles, the lever doesn't jump", async () => {
  const { part, events, controls } = await throttle();
  const rest = restBytes(part);
  let t = 1000;
  part.handleReport(0, rest, t);
  const y0 = part.state.raw.Y;
  events.length = 0;
  const reports = [];
  part.addEventListener('report', (e) => reports.push(e.detail.verdict));
  for (let round = 0; round < 3; round++) {
    for (const [byte, mask] of [[2, 0x66], [3, 0x66], [4, 0x66], [4, 0x65], [5, 0x66], [3, 0x65], [2, 0x65]]) {
      t += 1500; part.handleReport(0, glitch(rest, byte, mask), t);
      t += 10; part.handleReport(0, rest, t);
      part.settle(t + 500);                                   // the settle timer firing later changes nothing
    }
  }
  assert.deepEqual(events, [], 'zero button events, zero binding changes');
  assert.deepEqual([...part.state.buttons], [34], 'only MODE M1, as at rest');
  assert.equal(part.state.raw.Y, y0, 'the right lever never jumped (byte 2 bits 0-2 are its top bits)');
  assert.ok(Object.values(controls.systems).every((on) => !on), 'no light or switch turned on');
  assert.equal(part.stats.glitches + part.stats.transient, 21, 'every glitch counted');
  assert.ok(part.stats.glitches >= 9, 'TGL / SW / hat both-ends frames are rejected outright');
  assert.ok(reports.includes('impossible') && reports.includes('held back') && reports.includes('repeat'));
  assert.ok(part.history.some((h) => /can't be real/.test(h.changed)), 'Copy report shows the ignored frames');
});

test('a both-ends frame that persists is still never counted', async () => {
  const { part, events } = await throttle();
  const rest = restBytes(part);
  part.handleReport(0, rest, 0);
  for (let t = 10; t < 500; t += 10) part.handleReport(0, glitch(rest, 4, 0x66), t);   // TGL2 + TGL4 up and down
  part.settle(1000);
  assert.deepEqual(events, []);
});

test('a real press still counts once it has lasted 20 ms (with or without a later report)', async () => {
  const { part, events, controls } = await throttle();
  const rest = restBytes(part);
  part.handleReport(0, rest, 0);
  part.handleReport(0, restBytes(part, [34, 6]), 100);         // SW1 pressed
  assert.equal(events.length, 0, 'held back for now');
  part.handleReport(0, (() => { const b = restBytes(part, [34, 6]); return b; })(), 105);   // same report again: a repeat
  part.settle(121);
  assert.equal(events[0].number, 6); assert.equal(events[0].pressed, true);
  assert.equal(controls.systems.nav, true, 'SW1 turned the nav lights on');
  part.handleReport(0, rest, 300); part.handleReport(0, rest, 301);
  part.handleReport(0, (() => { const b = rest.slice(); b[0] ^= 1; return b; })(), 330);   // an axis-only report commits the release
  assert.equal(part.state.buttons.has(6), false, 'released once the release lasted 20 ms');
  // a press, then a lever move 5 ms later with the button still held: one press, counted at 20 ms
  events.length = 0;
  part.handleReport(0, restBytes(part, [34, 8]), 1000);
  const moved = encodeReport(part.layout, part.reportId, { raw: { ...REST, X: 300 }, buttons: new Set([34, 8]) });
  part.handleReport(0, moved, 1005);
  part.handleReport(0, moved, 1025);
  assert.equal(events.filter((e) => e.number === 8).length, 1);
  assert.equal(part.state.raw.X, 300);
});

test('settleMs 0 turns the time filter off; impossible frames are still ignored', async () => {
  const bus = createMockHotas({ throttleSettings: false });
  const h = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0 });
  let part = await h.connect(); if (part.part !== 'throttle') part = await h.connect();
  const rest = restBytes(part), seen = [];
  part.handleReport(0, rest, 0);
  part.addEventListener('button', (e) => seen.push(e.detail.number));
  part.handleReport(0, restBytes(part, [34, 6]), 1);
  assert.deepEqual(seen, [6]);
  part.handleReport(0, glitch(rest, 4, 0x66), 2);
  assert.deepEqual(seen, [6], 'TGL up + down ignored');
  assert.equal(part.stats.glitches, 1);
});

test('short reports are ignored (missing bytes would read as released buttons)', async () => {
  const { part, events } = await throttle();
  part.handleReport(0, restBytes(part), 0);
  part.handleReport(0, restBytes(part).slice(0, 8), 50);
  part.settle(200);
  assert.deepEqual(events, []); assert.equal(part.stats.short, 1);
});

// Lewis's raw frames, second powered hub (more often there). Baseline idle, then each bad frame between baselines:
// exactly one of bytes 2-6 jumps to 0xFF for one report.
const hexBytes = (h) => Uint8Array.from(h.split(' ').map((x) => parseInt(x, 16)));
const BASELINE = 'ff ff 0f 00 00 00 30 57 7f 19 7f ff ff';
const SPIKES = [
  ['ff ff 0f ff 00 00 30 57 7f 19 7f fd ff', 3],
  ['ff ff 0f 00 ff 00 30 57 7f 19 7f ff ff', 4],
  ['ff ff ff 00 00 00 30 57 7f 19 7f ff ff', 2],
  ['ff ff 0f 00 00 ff 30 57 7f 19 7f ff ff', 5],
  ['ff ff 0f 00 00 ff 30 57 7f 19 7f ff ff', 5],
  ['ff ff 0f 00 00 00 ff 57 7f 19 7f ff ff', 6],
  ['ff ff 0f 00 00 ff 30 81 7f 81 7f ff ff', 5],
];

test("replaying Lewis's raw all-on frames between idle frames: dropped whole, nothing moves", async () => {
  const bus = createMockHotas({ throttleSettings: false });
  const h = new Hotas({ hid: bus.hid, gamepads: null });
  let part = await h.connect(); if (part.part !== 'throttle') part = await h.connect();
  assert.deepEqual(part.buttonByteIndexes, [2, 3, 4, 5, 6], 'button bits sit in bytes 2-6');
  let t = 0;
  part.handleReport(0, hexBytes(BASELINE), t); part.settle(t += 100);
  const before = JSON.stringify({ raw: part.state.raw, buttons: [...part.state.buttons] });
  const events = [], logs = [], controls = createControls();
  for (const type of ['button', 'axis', 'hat', 'mode', 'slide']) part.addEventListener(type, (e) => events.push([type, e.detail.number ?? e.detail.axis ?? '']));
  part.addEventListener('button', (e) => controls.button('throttle', e.detail.number, e.detail.pressed, t));
  part.addEventListener('log', (e) => logs.push(e.detail.message));
  for (const [frame, byte] of SPIKES) {
    t += 1000; part.handleReport(0, hexBytes(frame), t);
    t += 10; part.handleReport(0, hexBytes(BASELINE), t);
    part.settle(t += 500);
    assert.ok(logs.includes(`ignored a glitch: byte ${byte} briefly read all-on (known device glitch)`), `byte ${byte}: logged`);
    logs.length = 0;
  }
  assert.deepEqual(events, [], 'zero presses, zero axis moves (the lever bits in byte 2 and the dials never jumped)');
  assert.equal(JSON.stringify({ raw: part.state.raw, buttons: [...part.state.buttons] }), before);
  assert.ok(Object.values(controls.systems).every((on) => !on), 'zero binding changes');
  assert.equal(part.stats.spikes, SPIKES.length);
});

test('an all-on byte that holds for 2 reports in a row is real', async () => {
  const bus = createMockHotas({ throttleSettings: false });
  const h = new Hotas({ hid: bus.hid, gamepads: null, settleMs: 0, throttle: { impossiblePairs: [] } });
  let part = await h.connect(); if (part.part !== 'throttle') part = await h.connect();
  part.handleReport(0, hexBytes(BASELINE), 0);
  const seen = [];
  part.addEventListener('button', (e) => seen.push(e.detail.number));
  part.handleReport(0, hexBytes('ff ff 0f 00 00 ff 30 57 7f 19 7f ff ff'), 10);
  assert.deepEqual(seen, [], 'one report: held');
  part.handleReport(0, hexBytes('ff ff 0f 00 00 ff 30 57 7f 19 7f ff fe'), 20);
  assert.deepEqual(seen.sort((a, b) => a - b), [21, 22, 23, 24, 25, 26, 27, 28], 'still 0xFF in the next report: all of byte 5 counts');
  assert.equal(part.stats.spikes, 0);
});
