import test from 'node:test';
import assert from 'node:assert/strict';
import { createControls, stepLook, BINDINGS, LOOK, TRIM_RATE } from '../demo/bindings.js';
import { createAirplane, sceneState, statusText } from '../demo/airplane.js';

test('POV hat: holding swings the view, diagonals both ways; centered eases back to straight ahead', () => {
  const c = createControls();
  c.hat('stick', 'Hat', 'right');
  for (let i = 0; i < 10; i++) c.frame(0.1);
  assert.ok(Math.abs(c.look.yaw - LOOK.rate) < 1e-9 && c.look.pitch === 0, 'one second right = LOOK.rate degrees');
  c.hat('stick', 'Hat', 'up-left');
  c.frame(0.5);
  assert.ok(c.look.yaw < LOOK.rate && c.look.pitch > 0);
  for (let i = 0; i < 100; i++) c.frame(0.1);
  assert.equal(c.look.pitch, LOOK.maxPitch, 'held: stops at the limit');
  c.hat('stick', 'Hat', 'center');
  const y0 = c.look.yaw; c.frame(0.1);
  assert.ok(Math.abs(c.look.yaw) < Math.abs(y0) && Math.abs(c.look.yaw) > 0, 'eases back smoothly (not a jump)');
  for (let i = 0; i < 60; i++) c.frame(0.1);
  assert.deepEqual(c.look, { yaw: 0, pitch: 0 });
  c.hat('throttle', 'Hat', 'left'); c.frame(1);
  assert.equal(c.look.yaw, 0, 'only the stick\'s POV hat looks around');
});

test('thumb stick press (4) recenters the view at once', () => {
  const c = createControls();
  c.hat('stick', 'Hat', 'left'); c.frame(1);
  assert.ok(c.look.yaw < 0);
  assert.deepEqual(c.button('stick', 4, true, 0), ['view: straight ahead']);
  assert.deepEqual(c.look, { yaw: 0, pitch: 0 });
});

test('trigger: push-to-talk only while the pinky switch (6) is held, when arming is required', () => {
  const c = createControls();
  assert.equal(c.requireArm, true, 'on by default');
  assert.deepEqual(c.button('stick', 1, true, 0), ['trigger: safe (hold the pinky switch to arm it)']);
  assert.equal(c.radio, 'safe');
  c.button('stick', 1, false, 100);
  assert.equal(c.radio, 'idle');
  assert.deepEqual(c.button('stick', 6, true, 200), ['trigger: armed']);
  assert.deepEqual(c.button('stick', 1, true, 300), ['radio: TX (push-to-talk)']);
  assert.equal(c.radio, 'TX');
  assert.deepEqual(c.button('stick', 6, false, 400), ['radio: TX off (the pinky switch was let go)', 'trigger: safe']);
  assert.equal(c.radio, 'safe');
  c.requireArm = false;
  c.button('stick', 1, false, 500);
  assert.deepEqual(c.button('stick', 1, true, 600), ['radio: TX (push-to-talk)'], 'arming off: the trigger always works');
});

test('switches latch in software and reach the 3D airplane\'s lights and systems', () => {
  const c = createControls(), a = createAirplane();
  a.systems = c.systems;
  assert.equal(sceneState(a).lights.nav, false, 'everything starts off');
  assert.deepEqual(c.button('throttle', 6, true, 0), ['SW1 (6): nav lights on']);
  assert.deepEqual(c.button('throttle', 6, false, 100), []);
  assert.equal(sceneState(a).lights.nav, true); assert.equal(c.lamps.throttle[6], true);
  c.button('throttle', 6, true, 200);
  assert.equal(sceneState(a).lights.nav, false, 'press again: off'); assert.equal(c.lamps.throttle[6], false);
  c.button('throttle', 6, false, 205); c.button('throttle', 6, true, 210);
  assert.equal(sceneState(a).lights.nav, false, 'chatter (bounce) is ignored');
  for (const [n, light] of [[7, 'beacon'], [8, 'strobe'], [9, 'taxi'], [10, 'landing'], [11, 'panel']]) {
    c.button('throttle', n, true, 1000); c.button('throttle', n, false, 1100);
    assert.equal(sceneState(a).lights[light], true, `button ${n}: ${light}`);
  }
  // TGL1-4: up = on, down = off
  for (const [up, key] of [[12, 'avionicsBus1'], [14, 'avionicsBus2'], [16, 'pitotHeat'], [18, 'deIce']]) {
    c.button('throttle', up, true, 2000);
    assert.equal(sceneState(a)[key], true, `${key} on`);
    c.button('throttle', up, false, 2100); c.button('throttle', up, true, 2200);
    assert.equal(sceneState(a)[key], true, `${key}: up again stays on (not a toggle)`);
    c.button('throttle', up, false, 2300); c.button('throttle', up + 1, true, 2400);
    assert.equal(sceneState(a)[key], false, `${key} off with down`);
    assert.equal(c.lamps.throttle[up], false);
  }
  assert.equal(sceneState(createAirplane()).lights.nav, true, 'without bindings the airplane keeps its old default lights');
});

test('H2 trims while held; the readout shows it', () => {
  const c = createControls(), a = createAirplane();
  const up = BINDINGS.find((b) => b.type === 'trim' && b.axis === 'pitch' && b.sign < 0).button;
  const right = BINDINGS.find((b) => b.type === 'trim' && b.axis === 'rudder' && b.sign > 0).button;
  c.button('stick', up, true, 0); c.frame(0.5); c.button('stick', up, false, 500); c.frame(0.5);
  assert.ok(Math.abs(c.trim.pitch + TRIM_RATE * 0.5) < 1e-9, 'nose down trim, stops when released');
  c.button('stick', right, true, 600); c.frame(0.25);
  a.trim = c.trim;
  assert.ok(sceneState(a).trim < 0 && sceneState(a).controls.rudder > 0);
  assert.match(statusText(a), /trim nose down 20%/); assert.match(statusText(a), /rudder trim right 10%/);
});

test('the bindings table: every row says what it does; H1 is left free; nothing on the vendor interface', () => {
  for (const b of BINDINGS) { assert.ok(b.input && b.does && (b.part === 'stick' || b.part === 'throttle')); }
  assert.ok(!BINDINGS.some((b) => [7, 8, 9, 10].includes(b.button) && b.part === 'stick'), 'the witch hat (H1) is free');
  const c = createControls(); c.button('throttle', 6, true, 0); c.reset();
  assert.equal(c.systems.nav, false); assert.deepEqual(c.look, { yaw: 0, pitch: 0 });
  assert.equal(stepLook({ yaw: 10, pitch: 0 }, 'center', 0).yaw, 10, 'dt 0: no change');
});
