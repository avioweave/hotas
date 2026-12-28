import test from 'node:test';
import assert from 'node:assert/strict';
import { createToggle, createSwitchPair, latch, DEFAULT_DEBOUNCE_MS } from '../src/index.js';

test('toggle: flips on the press edge only; holding or releasing does nothing', () => {
  const t = createToggle();
  assert.equal(t.on, false);
  assert.equal(t.update(true, 0), true); assert.equal(t.on, true);
  assert.equal(t.update(true, 100), false, 'still held: no new edge');
  assert.equal(t.update(true, 500), false);
  assert.equal(t.update(false, 600), false, 'release edge: no change'); assert.equal(t.on, true);
  assert.equal(t.update(true, 700), true); assert.equal(t.on, false, 'second press: off');
});

test('toggle: bounce within debounceMs is ignored', () => {
  const t = createToggle({ debounceMs: 30 });
  t.update(true, 1000);                                     // on
  assert.equal(t.update(false, 1005), false); assert.equal(t.update(true, 1010), false); assert.equal(t.update(false, 1020), false);
  assert.equal(t.on, true, 'chatter right after the press does not flip it back');
  assert.equal(t.held, true, 'the chatter was not accepted');
  t.update(false, 1200); t.update(true, 1210);
  assert.equal(t.on, true, 'a second press 10 ms after the release is bounce too');
  t.update(false, 1300); t.update(true, 1500);
  assert.equal(t.on, false, 'a real second press flips it');
  assert.equal(DEFAULT_DEBOUNCE_MS, 30);
  const none = createToggle({ debounceMs: 0 });
  none.update(true, 0); none.update(false, 0); none.update(true, 0);
  assert.equal(none.on, false, 'debounce 0: every edge counts');
});

test('toggle: set() and reset()', () => {
  const t = createToggle({ on: true });
  assert.equal(t.on, true);
  assert.equal(t.set(false), true); assert.equal(t.set(false), false);
  t.update(true, 0); t.reset();
  assert.equal(t.on, true); assert.equal(t.held, false);
  assert.equal(t.update(true, 1), true, 'after reset the next press is a fresh edge'); assert.equal(t.on, false);
});

test('switch pair: up = on, down = off, held or momentary', () => {
  const s = createSwitchPair();
  assert.equal(s.update(true, false, 0), true); assert.equal(s.on, true);
  assert.equal(s.update(false, false, 100), false, 'released (spring back): stays on');
  assert.equal(s.update(true, false, 200), false, 'up again: still on (not a toggle)');
  assert.equal(s.update(false, true, 300), true); assert.equal(s.on, false);
  assert.equal(s.update(false, true, 900), false, 'held down: stays off');
  assert.equal(s.update(false, false, 1000), false);
  s.update(true, false, 1005);
  assert.equal(s.on, true, 'up and down are debounced on their own');
});

test('latch(): listens to a part\'s button events for one number', () => {
  const part = new EventTarget();
  let clock = 0; const seen = [];
  const send = (number, pressed) => part.dispatchEvent(new CustomEvent('button', { detail: { number, pressed } }));
  const l = latch(part, 6, { onChange: (on) => seen.push(on), now: () => clock });
  send(6, true); clock = 100; send(6, false); clock = 200; send(7, true); clock = 300; send(6, true);
  assert.deepEqual(seen, [true, false]);
  assert.equal(l.toggle.on, false);
  l.stop(); clock = 500; send(6, false); clock = 600; send(6, true);
  assert.deepEqual(seen, [true, false], 'stopped: no more changes');
});
