// bindings.js - what the demo makes the buttons DO. The library only reports buttons; this page decides their
// meaning, and every binding is a row in the BINDINGS table below (the Legend's "Controls" table is built from it).
// Change a row to rebind a control; nothing else needs to change. Pure logic (no page), so it is unit tested.
//
// Row types:
//   look      the POV hat swings the 3D view while held; centered, it eases back to straight ahead
//   recenter  a press puts the view straight ahead at once
//   arm       held = the trigger is armed (when "require pinky to arm" is ticked)
//   ptt       radio push-to-talk: "TX" while held and armed; "safe" (does nothing) when not armed
//   trim      while held, nudges a trim: pitch (+ = nose up) or rudder (+ = nose right), at TRIM_RATE a second
//   toggle    a momentary button latched in software: each press flips `what` on / off (the library's createToggle)
//   pair      a switch with up and down buttons: up = on, down = off (createSwitchPair), whether it springs back or not
// `what` is a key of the airplane's systems (lights and switches the 3D airplane shows).
import { createToggle, createSwitchPair, STICK_HATS } from '../src/index.js';

export const TRIM_RATE = 0.4;                     // trim travel a second while a trim button is held (full = 1)
export const LOOK = { rate: 70, maxYaw: 150, maxPitch: 35, ease: 3 };   // deg / s while held; limits; ease-back speed

const H2 = STICK_HATS.H2;                         // 11-14 (which way is up is not confirmed yet)

export const BINDINGS = [
  { part: 'stick', type: 'look', input: 'POV hat', does: 'look around: hold to keep swinging the view; let go and it eases back to straight ahead' },
  { part: 'stick', type: 'recenter', button: 4, input: 'thumb stick press (4)', does: 'view straight ahead at once' },
  { part: 'stick', type: 'arm', button: 6, input: 'Pinky switch (6), held', does: 'arms the trigger (with "require pinky to arm" ticked)' },
  { part: 'stick', type: 'ptt', button: 1, input: 'trigger (1)', does: 'radio push-to-talk: TX while held, if armed; otherwise "safe"' },
  { part: 'stick', type: 'trim', button: H2.up, axis: 'pitch', sign: -1, input: `H2 up (${H2.up})`, does: 'elevator trim, nose down' },
  { part: 'stick', type: 'trim', button: H2.down, axis: 'pitch', sign: 1, input: `H2 down (${H2.down})`, does: 'elevator trim, nose up' },
  { part: 'stick', type: 'trim', button: H2.left, axis: 'rudder', sign: -1, input: `H2 left (${H2.left})`, does: 'rudder trim, nose left' },
  { part: 'stick', type: 'trim', button: H2.right, axis: 'rudder', sign: 1, input: `H2 right (${H2.right})`, does: 'rudder trim, nose right' },
  { part: 'throttle', type: 'toggle', button: 6, what: 'nav', input: 'SW1 (6)', does: 'navigation lights on / off' },
  { part: 'throttle', type: 'toggle', button: 7, what: 'beacon', input: 'SW2 (7)', does: 'beacon on / off' },
  { part: 'throttle', type: 'toggle', button: 8, what: 'strobe', input: 'SW3 (8)', does: 'strobe lights on / off' },
  { part: 'throttle', type: 'toggle', button: 9, what: 'taxi', input: 'SW4 (9)', does: 'taxi light on / off' },
  { part: 'throttle', type: 'toggle', button: 10, what: 'landing', input: 'SW5 (10)', does: 'landing light on / off' },
  { part: 'throttle', type: 'toggle', button: 11, what: 'cabin', input: 'SW6 (11)', does: 'cabin and panel lights on / off' },
  { part: 'throttle', type: 'pair', up: 12, down: 13, what: 'avionicsBus1', input: 'TGL1 up / down (12 / 13)', does: 'avionics bus 1 on / off (upper radios)' },
  { part: 'throttle', type: 'pair', up: 14, down: 15, what: 'avionicsBus2', input: 'TGL2 up / down (14 / 15)', does: 'avionics bus 2 on / off (lower radios)' },
  { part: 'throttle', type: 'pair', up: 16, down: 17, what: 'pitotHeat', input: 'TGL3 up / down (16 / 17)', does: 'pitot heat on / off (shows only with teaching aids)' },
  { part: 'throttle', type: 'pair', up: 18, down: 19, what: 'deIce', input: 'TGL4 up / down (18 / 19)', does: 'wing de-ice boots on / off' },
];
// H1 (the witch hat, 7-10) is left free for your own use.

export const SYSTEM_NAMES = {
  nav: 'nav lights', beacon: 'beacon', strobe: 'strobes', taxi: 'taxi light', landing: 'landing light', cabin: 'cabin light',
  avionicsBus1: 'avionics bus 1', avionicsBus2: 'avionics bus 2', pitotHeat: 'pitot heat', deIce: 'de-ice boots',
};

const VEC = { up: [0, 1], 'up-right': [1, 1], right: [1, 0], 'down-right': [1, -1], down: [0, -1], 'down-left': [-1, -1], left: [-1, 0], 'up-left': [-1, 1] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * Advance the look direction by dt seconds. look = { yaw, pitch } in degrees (yaw + = right, pitch + = up);
 * hat = the POV hat's direction. Held: keeps swinging at LOOK.rate; centered: eases back toward straight ahead.
 */
export function stepLook(look, hat, dt) {
  const v = VEC[hat];
  if (v) {
    look.yaw = clamp(look.yaw + v[0] * LOOK.rate * dt, -LOOK.maxYaw, LOOK.maxYaw);
    look.pitch = clamp(look.pitch + v[1] * LOOK.rate * dt, -LOOK.maxPitch, LOOK.maxPitch);
  } else {
    const k = Math.exp(-LOOK.ease * dt);
    look.yaw *= k; look.pitch *= k;
    if (Math.abs(look.yaw) < 0.05) look.yaw = 0;
    if (Math.abs(look.pitch) < 0.05) look.pitch = 0;
  }
  return look;
}

/**
 * The demo's controls engine. Feed it button and hat events and call frame(dt) each frame.
 *   c.systems  { nav, beacon, ... }   on / off (the 3D airplane shows them)
 *   c.lamps    { throttle: { [button]: on } }   the small lamp dots next to the switches on the picture
 *   c.look     { yaw, pitch }  c.trim { pitch, rudder }  c.radio 'idle' | 'TX' | 'safe'
 * button(part, n, pressed, now) and hat(part, name, direction) return log lines (strings) for what they did.
 */
export function createControls({ requireArm = true, bindings = BINDINGS } = {}) {
  const held = { stick: new Set(), throttle: new Set() };
  const latches = new Map(bindings.filter((b) => b.type === 'toggle' || b.type === 'pair')
    .map((b) => [b, b.type === 'toggle' ? createToggle() : createSwitchPair()]));
  const c = {
    requireArm,
    bindings,
    systems: Object.fromEntries(bindings.filter((b) => b.what).map((b) => [b.what, false])),
    lamps: { stick: {}, throttle: {} },
    look: { yaw: 0, pitch: 0 },
    pov: 'center',
    trim: { pitch: 0, rudder: 0 },
    radio: 'idle',
    get armed() { return !c.requireArm || bindings.some((b) => b.type === 'arm' && held[b.part]?.has(b.button)); },
    button(part, n, pressed, now = 0) {
      const out = [];
      if (!held[part]) return out;
      if (pressed) held[part].add(n); else held[part].delete(n);
      for (const b of bindings) {
        if (b.part !== part) continue;
        if (b.type === 'toggle' && b.button === n) {
          const t = latches.get(b);
          if (t.update(pressed, now)) { c.systems[b.what] = t.on; c.lamps[part][b.button] = t.on; out.push(`${b.input}: ${SYSTEM_NAMES[b.what] || b.what} ${t.on ? 'on' : 'off'}`); }
        } else if (b.type === 'pair' && (b.up === n || b.down === n)) {
          const s = latches.get(b);
          if (s.update(held[part].has(b.up), held[part].has(b.down), now)) { c.systems[b.what] = s.on; c.lamps[part][b.up] = s.on; out.push(`${b.input.split(' (')[0]}: ${SYSTEM_NAMES[b.what] || b.what} ${s.on ? 'on' : 'off'}`); }
        } else if (b.type === 'recenter' && b.button === n && pressed) {
          c.look.yaw = 0; c.look.pitch = 0; out.push('view: straight ahead');
        } else if (b.type === 'ptt' && b.button === n) {
          const was = c.radio;
          c.radio = pressed ? (c.armed ? 'TX' : 'safe') : 'idle';
          if (c.radio === 'TX') out.push('radio: TX (push-to-talk)');
          else if (c.radio === 'safe') out.push('trigger: safe (hold the pinky switch to arm it)');
          else if (was === 'TX') out.push('radio: TX off');
        } else if (b.type === 'arm' && b.button === n) {
          if (c.radio === 'TX' && !c.armed) { c.radio = 'safe'; out.push('radio: TX off (the pinky switch was let go)'); }
          if (c.requireArm) out.push(pressed ? 'trigger: armed' : 'trigger: safe');
        }
      }
      return out;
    },
    hat(part, name, direction) {
      if (part === 'stick' && bindings.some((b) => b.type === 'look' && b.part === part)) c.pov = direction || 'center';
      return [];
    },
    frame(dt) {
      stepLook(c.look, c.pov, dt);
      for (const b of bindings) {
        if (b.type === 'trim' && held[b.part]?.has(b.button)) c.trim[b.axis] = clamp(c.trim[b.axis] + b.sign * TRIM_RATE * dt, -1, 1);
      }
      return c;
    },
    reset() {
      for (const t of latches.values()) t.reset();
      for (const k of Object.keys(c.systems)) c.systems[k] = false;
      c.lamps = { stick: {}, throttle: {} }; c.look = { yaw: 0, pitch: 0 }; c.trim = { pitch: 0, rudder: 0 }; c.radio = 'idle'; c.pov = 'center';
      held.stick.clear(); held.throttle.clear();
    },
  };
  return c;
}

/** The Legend's "Controls" table: [input, what it does] for each part. */
export function bindingRows(bindings = BINDINGS) {
  return bindings.map((b) => ({ part: b.part, input: b.input, does: b.does }));
}
