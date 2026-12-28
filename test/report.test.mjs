// The stick's report layout, read from its description, and the descriptor-driven decoding the throttle will use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  inputLayout, decodeReport, encodeReport, readBits, writeBits, hatDirection, hatValue, changedBits, changedText, undescribedBits,
  describeDevice, stickCollections, throttleSettingsCollections, throttleCollections, checkStickLayout, checkThrottleLayout, layoutSummary,
  hasJoystickCollection, isVendorDefinedOnly, STICK_FIELDS, STICK_BUTTON_BIT0, VERSION,
} from '../src/index.js';
import { readFileSync } from 'node:fs';

test('package.json version equals VERSION', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, VERSION);
});

test('the stick description gives the known layout (the Pointer collection is not counted twice)', () => {
  const r = inputLayout(stickCollections()).get(0);
  assert.equal(r.bits, 88);
  for (const want of STICK_FIELDS) {
    const f = r.fields.find((x) => x.name === want.name);
    assert.ok(f, want.name);
    assert.deepEqual([f.offset, f.size, f.min, f.max], [want.offset, want.size, want.min, want.max], want.name);
  }
  const buttons = r.fields.filter((f) => f.kind === 'button');
  assert.equal(buttons.length, 17);
  assert.deepEqual(buttons.map((b) => b.offset), Array.from({ length: 17 }, (_, i) => STICK_BUTTON_BIT0 + i));
  assert.deepEqual(r.fields.find((f) => f.kind === 'padding'), { kind: 'padding', offset: 65, size: 7 });
  assert.deepEqual(undescribedBits(r, 11), [], 'every bit is described');
  assert.equal(checkStickLayout(stickCollections()).ok, true);
});

test('decoding a real-shaped stick report byte by byte', () => {
  const L = inputLayout(stickCollections());
  const b = new Uint8Array(11);
  b[0] = 0x34; b[1] = 0x12;                  // X = 0x1234
  b[2] = 0xff; b[3] = 0xff;                  // Y = 65535
  b[4] = 0xab; b[5] = 0x3c;                  // Rz = 0xcab (low nibble of byte 5 = c), hat = 3 (high nibble)
  b[6] = 0b00000101;                         // buttons 1 and 3
  b[8] = 0b00000001;                         // button 17 (bit 64)
  b[9] = 200; b[10] = 7;
  const f = decodeReport(L, 0, b);
  assert.deepEqual(f.raw, { X: 0x1234, Y: 65535, Rz: 0xcab, Hat: 3, Rx: 200, Ry: 7 });
  assert.equal(f.hats.Hat, 'right');
  assert.deepEqual([...f.buttons].sort((a, c) => a - c), [1, 3, 17]);
  assert.deepEqual(encodeReport(L, 0, { raw: f.raw, hats: f.hats, buttons: f.buttons }), b);
});

test('hat: 1..8 clockwise from up, anything else is centered', () => {
  const field = { min: 1, max: 8, size: 4 };
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((v) => hatDirection(field, v)), ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left']);
  for (const v of [0, 9, 15]) assert.equal(hatDirection(field, v), 'center');
  assert.equal(hatValue(field, 'left'), 7);
  assert.equal(hatDirection(field, hatValue(field, 'center')), 'center');
  assert.equal(hatDirection({ min: 0, max: 7 }, 0), 'up', 'a 0..7 hat works too');
});

test('readBits / writeBits across byte edges', () => {
  const b = new Uint8Array(3);
  writeBits(b, 4, 12, 0xabc);
  assert.equal(readBits(b, 4, 12), 0xabc);
  assert.equal(b[0] >> 4, 0xc);
});

test('changed bits name the field that holds them', () => {
  const L = inputLayout(stickCollections()), r = L.get(0);
  const a = encodeReport(L, 0, {}), b = encodeReport(L, 0, { buttons: new Set([5]) });
  const c = changedBits(r, a, b);
  assert.deepEqual(c, [{ byte: 6, bit: 4, offset: 52, to: 1, field: 'button 5' }]);
  assert.equal(changedText(c), 'button 5: byte 6 bit 4 -> 1');
  const d = changedBits(r, a, encodeReport(L, 0, { raw: { X: 0 } }));
  assert.ok(d.every((x) => x.field === 'X') && d.length > 0);
  assert.match(changedText(d), /^X: byte 1 \(1 bits\)$|^X: bytes? /);
});

test('undescribed bits are found and shown as unknown', () => {
  const cols = [{ type: 1, usagePage: 1, usage: 4, inputReports: [{ reportId: 0, items: [{ usages: [0x00010030], reportSize: 8, reportCount: 1, logicalMinimum: 0, logicalMaximum: 255 }] }], children: [] }];
  const r = inputLayout(cols).get(0);
  assert.deepEqual(undescribedBits(r, 2), [8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal(changedBits(r, new Uint8Array(2), Uint8Array.of(0, 1))[0].field, 'not described');
});

test('the throttle settings interface has no controls; the joystick interface is the known layout', () => {
  const s = throttleSettingsCollections();
  assert.equal(hasJoystickCollection(s), false);
  assert.equal(isVendorDefinedOnly(s), true);
  assert.deepEqual(s[0].featureReports.map((r) => r.reportId).sort((a, b) => a - b), [1, 8, 9, 11]);
  assert.equal(inputLayout(s).get(255).fields.filter((f) => f.kind === 'axis' || f.kind === 'button').length, 0);
  const p = throttleCollections();
  assert.equal(hasJoystickCollection(p), true);
  assert.equal(layoutSummary(p), 'report 0: 8 axes (X Y Z Rx Rz Ry Slider Dial), 0 hats, 36 buttons, 13 bytes');
  assert.equal(checkThrottleLayout(p).ok, true);
  const r = inputLayout(p).get(0);
  assert.equal(r.bits, 104, 'the Pointer collection is not counted twice');
  assert.deepEqual(undescribedBits(r, 13), []);
  const at = (name) => r.fields.find((f) => f.name === name);
  assert.deepEqual([at('X').offset, at('Y').offset, at('Z').offset, at('Rx').offset, at('Rz').offset, at('Ry').offset, at('Slider').offset, at('Dial').offset], [0, 10, 56, 64, 72, 80, 88, 96]);
  assert.equal(r.fields.find((f) => f.kind === 'button' && f.number === 36).offset, 55);
});

test('a hand-made 13-byte throttle report decodes by usage (Rx before Rz before Ry)', () => {
  const L = inputLayout(throttleCollections());
  const b = new Uint8Array(13);
  writeBits(b, 0, 10, 11);                   // X = 11 (left lever, sprung back from the forward stop)
  writeBits(b, 10, 10, 1023);                // Y = 1023 (right lever all the way back)
  writeBits(b, 19 + 32, 1, 1);               // button 32 (thumb stick pressed)
  writeBits(b, 19 + 34, 1, 1);               // button 34 (mode M1)
  b[7] = 255; b[8] = 127; b[9] = 0; b[10] = 127; b[11] = 200; b[12] = 50;
  const f = decodeReport(L, 0, b);
  assert.deepEqual(f.raw, { X: 11, Y: 1023, Z: 255, Rx: 127, Rz: 0, Ry: 127, Slider: 200, Dial: 50 });
  assert.deepEqual([...f.buttons].sort((x, y) => x - y), [32, 34]);
  assert.deepEqual(encodeReport(L, 0, { raw: f.raw, buttons: f.buttons }), b, 'and back');
});

test('any new throttle description decodes by name (descriptor-driven)', () => {
  // a made-up throttle with a report id, two Sliders and 3 buttons: nothing in the code knows this layout
  const cols = [{ type: 1, usagePage: 1, usage: 4, inputReports: [{ reportId: 2, items: [
    { usages: [0x00010036, 0x00010036], reportSize: 8, reportCount: 2, logicalMinimum: 0, logicalMaximum: 255 },
    { isRange: true, usages: [], usageMinimum: 0x00090001, usageMaximum: 0x00090003, reportSize: 1, reportCount: 3, logicalMinimum: 0, logicalMaximum: 1 },
    { isConstant: true, reportSize: 5, reportCount: 1 },
  ] }], children: [] }];
  const L = inputLayout(cols);
  const f = decodeReport(L, 2, Uint8Array.of(10, 250, 0b100));
  assert.deepEqual(f.raw, { Slider: 10, Slider2: 250 });
  assert.deepEqual([...f.buttons], [3]);
  assert.equal(decodeReport(L, 0, Uint8Array.of(1)), null, 'unknown report id');
});

test('What the device says: plain words with byte positions', () => {
  const t = describeDevice({ productName: 'Pretend stick', vendorId: 0x0738, productId: 0x2221, collections: stickCollections() });
  for (const want of ['vendor 0x0738 product 0x2221', 'bytes 0-3: 2 x 16 bits, X axis, Y axis, values 0..65535', 'bits 32-43: 1 x 12 bits, Rz axis', 'byte 5 bits 4-7: 1 x 4 bits, Hat switch, values 1..8', 'bits 48-64: 17 x 1 bit, Button 1 to Button 17', 'byte 8 bits 1-7: 1 x 7 bits, padding', 'byte 9: 1 x 8 bits, Rx axis', 'byte 10: 1 x 8 bits, Ry axis', 'collection (Physical): usage page 0x0001, usage 0x0001 (Pointer)']) {
    assert.ok(t.includes(want), want);
  }
  const v = describeDevice({ productName: 'x', vendorId: 0x0738, productId: 0xa221, collections: throttleSettingsCollections() });
  assert.ok(v.includes('feature (settings, both ways) report id 8: 128 bits = 16 bytes'));
  assert.ok(v.includes('input (device to computer) report id 255: 504 bits = 63 bytes'));
});
