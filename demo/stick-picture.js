// stick-picture.js - a live, clickable drawing of the flight stick, seen from the pilot's seat. Not to scale.
//
// The grip leans with roll (left / right) and its head moves up or down with pitch (pushed forward = higher, as it
// leans away from you); the dial on the base shows the twist. The controls sit where the owner of a real stick found
// them (CONFIRMED): hat H1 (7-10) at the top right of the grip face, silver button A (2) to its right, the silver POV
// hat (the 8-way HID hat) lower left of A, hat H2 (11-14) below H1, silver button B (3) on the grip's right side by
// the index finger, the index-finger trigger (1), the pinky button D (5) and the pinky trigger, the lower lever (6).
// NOT confirmed: which of 7-10 / 11-14 is up, right, down or left (drawn in that order), button 4, buttons 15-17
// (drawn on the base) and where the small thumb stick sits (drawn on the left, dashed).
// Pure drawing + hit testing on a 2D canvas context; main.js wires the pointer.

export const STICK_W = 400, STICK_H = 400;
const PIVOT = { x: 200, y: 318 };          // where the grip enters the base
const MAX_LEAN = 14;                        // degrees the drawing leans at full roll
const DIAL = { x: 200, y: 362, r: 26 };     // twist dial on the base
const DIRS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const DIRS4 = ['up', 'right', 'down', 'left'];

// spots on the grip, in grip coordinates (x right, y up from the pivot, before leaning)
export const GRIP_SPOTS = [
  { kind: 'hat4', id: 'H1', first: 7, x: 18, y: 200, r: 20, style: 'rings' },   // 7 up, 8 right, 9 down, 10 left (order not confirmed)
  { kind: 'button', id: 'A', n: 2, x: 52, y: 206, r: 9, silver: true, name: 'A' },
  { kind: 'hat', id: 'POV', x: 44, y: 164, r: 13 },                              // the 8-way HID hat
  { kind: 'hat4', id: 'H2', first: 11, x: 6, y: 150, r: 17, style: 'well' },     // 11-14 (order not confirmed)
  { kind: 'button', id: 'B', n: 3, x: 60, y: 128, r: 9, silver: true, name: 'B' },
  { kind: 'button', id: 'trigger', n: 1, x: 50, y: 100, r: 11, shape: 'trigger', name: 'trigger' },
  { kind: 'button', id: 'D', n: 5, x: 26, y: 66, r: 9, name: 'D' },
  { kind: 'button', id: 'pinky trigger', n: 6, x: 24, y: 30, r: 9, shape: 'lever', name: 'pinky trigger' },
  { kind: 'thumb', id: 'thumb', n: 4, x: -42, y: 186, r: 14, unconfirmed: true },  // place and press not confirmed
];
// spots on the base (not leaning): buttons 15-17, not confirmed
export const BASE_SPOTS = [
  { kind: 'button', id: '15', n: 15, x: 290, y: 362, r: 10 },
  { kind: 'button', id: '16', n: 16, x: 318, y: 362, r: 10 },
  { kind: 'button', id: '17', n: 17, x: 346, y: 362, r: 10 },
];

/** Which direction element of a 4-way hat (H1 / H2) is lit for a Set of pressed buttons, or 'center'. */
export function hat4Lit(spot, pressed) {
  const k = DIRS4.findIndex((_, i) => pressed?.has(spot.first + i));
  return k < 0 ? 'center' : DIRS4[k];
}
/** Which direction of the POV hat is lit ('center' when nothing). */
export const povLit = (hat) => (DIRS.includes(hat) ? hat : 'center');

function gripTransform(v) {
  const a = (Math.max(-1, Math.min(1, v.roll || 0)) * MAX_LEAN * Math.PI) / 180;
  const stretch = 1 + 0.08 * -Math.max(-1, Math.min(1, v.pitch || 0));    // pushed forward: the head rises
  return { a, stretch };
}
/** grip coordinates -> canvas */
const G = 1.12;                              // grip drawing scale
export function gripPoint(v, x, y) {
  const { a, stretch } = gripTransform(v);
  x *= G;
  const yy = y * stretch * G;
  return { x: PIVOT.x + x * Math.cos(a) + yy * Math.sin(a), y: PIVOT.y - yy * Math.cos(a) + x * Math.sin(a) };
}

/** A spot's center on the canvas (base spots don't lean). */
export function spotAt(v, s) { return BASE_SPOTS.includes(s) ? { x: s.x, y: s.y } : gripPoint(v, s.x, s.y); }
/** A spot's hit radius on the canvas. */
export const hitRadius = (s) => (BASE_SPOTS.includes(s) ? s.r : s.r * G) + 3;

/**
 * Draw the stick. v = { roll, pitch, twist, thumbX, thumbY (-1..1), hat, pressed: Set of numbers, labels: { n: text },
 * live, pretend, hints: true (show 'button places are hints') }
 */
export function drawStick(ctx, v) {
  ctx.save();
  ctx.clearRect(0, 0, STICK_W, STICK_H);
  ctx.fillStyle = '#10161d'; ctx.fillRect(0, 0, STICK_W, STICK_H);
  // base
  ctx.fillStyle = '#2a3038'; roundRect(ctx, 20, 312, 360, 76, 16); ctx.fill();
  ctx.strokeStyle = '#3c444e'; ctx.lineWidth = 2; ctx.stroke();
  // twist dial
  ctx.strokeStyle = '#59636f'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(DIAL.x, DIAL.y, DIAL.r, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  const ta = Math.PI * 1.5 + (v.twist || 0) * Math.PI * 0.35;
  ctx.strokeStyle = Math.abs(v.twist || 0) > 0.03 ? '#ffd166' : '#c9d1d9'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(DIAL.x, DIAL.y); ctx.lineTo(DIAL.x + Math.cos(ta) * DIAL.r, DIAL.y + Math.sin(ta) * DIAL.r); ctx.stroke();
  ctx.fillStyle = '#8b949e'; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('twist', DIAL.x, DIAL.y + 20);
  ctx.textAlign = 'center'; ctx.font = '10px system-ui, sans-serif'; ctx.fillText('15-17: not confirmed', 318, 388); ctx.textAlign = 'left';
  // grip: a tapered body, narrow at the base and wide at the head, drawn in grip coordinates so it leans
  const outline = [[-15, 0], [-22, 60], [-62, 96], [-70, 205], [-42, 240], [42, 240], [66, 205], [58, 96], [22, 60], [15, 0]];
  ctx.beginPath();
  outline.forEach(([x, y], i) => { const q = gripPoint(v, x, y); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  ctx.closePath();
  ctx.fillStyle = '#3a414b'; ctx.fill(); ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2; ctx.stroke();
  // spots
  for (const s of [...GRIP_SPOTS, ...BASE_SPOTS]) drawSpot(ctx, v, s);
  // top-right: what the numbers mean
  ctx.fillStyle = '#8b949e'; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(v.live ? '' : 'move the stick to begin', STICK_W - 10, 54);
  if (v.hints !== false) { ctx.fillText('hat directions, 4, 15-17,', STICK_W - 10, 22); ctx.fillText('thumb stick place: not confirmed', STICK_W - 10, 37); }
  ctx.textAlign = 'left';
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#c9d1d9';
  ctx.fillText(`roll ${sgn(v.roll)}`, 32, 328); ctx.fillText(`pitch ${sgn(v.pitch)}`, 32, 341); ctx.fillText(`twist ${sgn(v.twist)}`, 32, 354);
  ctx.fillText(`thumb ${sgn(v.thumbX)} ${sgn(v.thumbY)}`, 32, 367); ctx.fillText(`hat ${v.hat || 'center'}`, 32, 380);
  ctx.fillStyle = '#8b949e'; ctx.fillText('drag the grip: tilt', 10, 22); ctx.fillText('drag the dial: twist', 10, 37);
  ctx.restore();
}

function drawSpot(ctx, v, s) {
  const p = spotAt(v, s), on = (n) => !!v.pressed?.has(n), r = BASE_SPOTS.includes(s) ? s.r : s.r * G;
  const text = (t, x, y, color, font = 'bold 11px system-ui, sans-serif') => {
    ctx.fillStyle = color; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y + 0.5); ctx.textBaseline = 'alphabetic';
  };
  const name = (t, dy = r + 9) => text(t, p.x, p.y + dy, '#8b949e', '9px system-ui, sans-serif');
  if (s.kind === 'button') {
    ctx.fillStyle = on(s.n) ? LIT : s.silver ? '#c3cad1' : s.n === 1 ? '#5b2a2a' : '#22272e';
    ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (s.shape === 'trigger' || s.shape === 'lever') roundRect(ctx, p.x - r, p.y - r * 0.8, r * 2, r * 1.6, 4); else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    text(String(s.n), p.x, p.y, on(s.n) || s.silver ? '#000' : '#e6edf3');
    const label = v.labels?.[s.n] || s.name;
    if (label) text(label.slice(0, 14), p.x, p.y + r + 9, v.labels?.[s.n] ? '#7ee787' : '#8b949e', '9px system-ui, sans-serif');
  } else if (s.kind === 'hat') {
    // POV: silver, a smooth well; the pressed direction lights
    const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 1, p.x, p.y, r);
    g.addColorStop(0, '#e6eaee'); g.addColorStop(1, '#8a939c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e7781'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
    const lit = povLit(v.hat), i = DIRS.indexOf(lit);
    if (i >= 0) { const ang = -Math.PI / 2 + (i * Math.PI) / 4; ctx.fillStyle = LIT; ctx.beginPath(); ctx.arc(p.x + Math.cos(ang) * r * 0.72, p.y + Math.sin(ang) * r * 0.72, 4.5, 0, Math.PI * 2); ctx.fill(); }
    name('POV');
  } else if (s.kind === 'hat4') {
    const lit = hat4Lit(s, v.pressed);
    if (s.style === 'rings') {
      // H1: concentric rings from the center out, sloping outward (lighter toward the rim)
      for (const [k, c] of [[1, '#2d333b'], [0.78, '#3d444d'], [0.56, '#4d555f'], [0.34, '#5e6670']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(p.x, p.y, r * k, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#6e7781'; ctx.lineWidth = 1; for (const k of [1, 0.78, 0.56]) { ctx.beginPath(); ctx.arc(p.x, p.y, r * k, 0, Math.PI * 2); ctx.stroke(); }
    } else {
      // H2: a ringed well with four lobes; the corners between them are flat
      ctx.fillStyle = '#3a414b'; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#262b32';
      for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; ctx.beginPath(); ctx.arc(p.x + Math.sin(a) * r * 0.55, p.y - Math.cos(a) * r * 0.55, r * 0.42, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = '#6e7781'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.35, 0, Math.PI * 2); ctx.stroke();
    }
    DIRS4.forEach((d, k) => {
      const a = (k * Math.PI) / 2, n = s.first + k, x = p.x + Math.sin(a) * r * 0.62, y = p.y - Math.cos(a) * r * 0.62;
      const isLit = lit === d;
      ctx.fillStyle = isLit ? LIT : 'rgba(68,76,86,0.9)'; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
      text(String(n), x, y, isLit ? '#000' : '#e6edf3', 'bold 8px system-ui, sans-serif');
    });
    name(s.id, -r - 7);
  } else if (s.kind === 'thumb') {
    ctx.fillStyle = on(s.n) ? LIT : '#22272e'; ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    if (s.unconfirmed) ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(p.x + (v.thumbX || 0) * r * 0.7, p.y + (v.thumbY || 0) * r * 0.7, 5, 0, Math.PI * 2); ctx.fill();
    name(`thumb stick? · ${s.n}?`);
  }
  ctx.textAlign = 'left';
}
const LIT = '#ffd166';

/**
 * What is at canvas point (x, y)? Returns { kind: 'button', n } | { kind: 'hat', direction } | { kind: 'thumb', n }
 * | { kind: 'twist' } | { kind: 'grip' } | null.
 */
export function hitStick(x, y, v) {
  for (const s of [...BASE_SPOTS, ...GRIP_SPOTS]) {
    const p = spotAt(v, s), d = Math.hypot(x - p.x, y - p.y);
    if (d > hitRadius(s)) continue;
    if (s.kind === 'button') return { kind: 'button', n: s.n };
    if (s.kind === 'thumb') return { kind: 'thumb', n: s.n };
    if (s.kind === 'hat' || s.kind === 'hat4') {
      if (d < s.r * G * 0.3 && s.kind === 'hat') return { kind: 'hat', direction: 'center' };
      const ang = (Math.atan2(x - p.x, -(y - p.y)) * 180) / Math.PI;           // 0 = up, clockwise
      if (s.kind === 'hat') return { kind: 'hat', direction: DIRS[((Math.round(ang / 45) % 8) + 8) % 8] };
      return { kind: 'button', n: s.first + (((Math.round(ang / 90) % 4) + 4) % 4) };
    }
  }
  if (Math.hypot(x - DIAL.x, y - DIAL.y) < DIAL.r + 8) return { kind: 'twist' };
  const top = gripPoint(v, 0, 220);
  if (distToSegment(x, y, PIVOT, top) < 64) return { kind: 'grip' };
  return null;
}

function distToSegment(x, y, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const sgn = (v) => `${(v || 0) >= 0 ? '+' : ''}${Math.round((v || 0) * 100)}%`;
