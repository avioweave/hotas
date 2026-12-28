// airplane.js - a tiny pretend airplane for the demo, so the stick and throttle have something to fly. Pure logic,
// no browser: the devices only report positions; THIS file decides what they mean. Simplified on purpose:
//   - tilting the stick left / right moves the AILERONS (hinged panels at the back of the wingtips; they tip the
//     wings to roll the airplane),
//   - pushing / pulling it moves the ELEVATOR (the hinged panel on the tail; pull back = nose up),
//   - twisting it moves the RUDDER (the hinged panel on the tail fin; it swings the nose left or right),
//   - the throttle's two levers set the ENGINE speed (their average; back = idle, all the way forward = full power).
// The airplane sits on the ground, so nothing actually flies. A real HOTAS is mostly used for jets and spaceships
// in games; the AvioWeave 3D model is a small propeller airplane, which shows the same three control surfaces.

export const IDLE_RPM = 700;
export const FULL_RPM = 2500;

export function createAirplane() {
  return { roll: 0, pitch: 0, twist: 0, power: 0, rpm: IDLE_RPM, throttleKnown: false };
}

/** Copy the parts' smoothed values onto the airplane. stick / throttle: { roll, pitch, twist } / { power } or null. */
export function fromHotas(a, stick, throttle) {
  a.roll = stick?.roll ?? 0;
  a.pitch = stick?.pitch ?? 0;
  a.twist = stick?.twist ?? 0;
  a.power = Math.max(0, Math.min(1, throttle?.power ?? 0));
  a.throttleKnown = !!throttle;
}

/** Advance by dt seconds: the engine speeds up and slows down smoothly toward what the throttle asks. */
export function step(a, dt) {
  const target = IDLE_RPM + a.power * (FULL_RPM - IDLE_RPM);
  a.rpm += (target - a.rpm) * Math.min(1, dt * 2.5);
  if (Math.abs(target - a.rpm) < 1) a.rpm = target;
}

/** The state the 3D airplane (AvioWeave Hangar's Needle, plane.update()) takes. */
export function sceneState(a) {
  return {
    controls: { aileron: a.roll, elevator: a.pitch, rudder: a.twist },
    rpm: a.rpm,
    lights: { nav: true, beacon: true, panel: true, strobe: false, taxi: false, landing: false },
    blink: true,
    gear: { nose: 1, left: 1, right: 1 },
  };
}

const pct = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
const side = (v, neg, pos, mid) => (v > 0.02 ? pos : v < -0.02 ? neg : mid);

/** [name, state, what it means] for each part (the word list, and browsers without 3D). */
export function partItems(a) {
  return [
    ['Ailerons', `${pct(a.roll)} (${side(a.roll, 'roll left', 'roll right', 'level')})`, 'Tilt the stick left or right. The panels at the back of the wingtips move opposite ways and tip the wings.'],
    ['Elevator', `${pct(a.pitch)} (${side(a.pitch, 'nose down', 'nose up', 'neutral')})`, 'Push the stick forward for nose down, pull it back for nose up. The hinged panel on the tail moves.'],
    ['Rudder', `${pct(a.twist)} (${side(a.twist, 'nose left', 'nose right', 'centered')})`, 'Twist the stick. The hinged panel on the tail fin swings the nose left or right (pedals do this in a real airplane).'],
    ['Engine', `${Math.round(a.rpm)} rpm (${Math.round(a.power * 100)}% power${a.throttleKnown ? '' : ', pretend throttle'})`, 'Push the throttle levers forward for more power, pull them back for idle. The engine takes the average of the two levers (or the left one when the levers are linked).'],
  ];
}

/** One short status line for under the 3D view. */
export function statusText(a) {
  return `ailerons ${pct(a.roll)} · elevator ${pct(a.pitch)} · rudder ${pct(a.twist)} · engine ${Math.round(a.rpm)} rpm`;
}
