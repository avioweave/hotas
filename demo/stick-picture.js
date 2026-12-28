// stick-picture.js - a live, clickable drawing of the flight stick, seen from the pilot's seat. Not to scale.
//
// The grip leans with roll (left / right) and its head moves up or down with pitch (pushed forward = higher, as it
// leans away from you); the dial on the base shows the twist. The controls sit where the owner of a real stick found
// them (CONFIRMED): hat H1, the pointy "witch hat" (7-10), and hat H2 (11-14) in a column on the grip face, H2 below
// H1; the silver POV hat (the 8-way HID hat) to their LEFT, halfway between them; silver button A (2) at the upper
// right of the hats, on top; silver button B (3) on the grip's right side face, level with and right of H1 (index
// finger); the index-finger trigger (1); below it the pinky switch (6), a long single-stage lever pulled by the ring
// finger and pinky together, with button D (5) right behind it; and the small thumb stick, sticking out of the stalk
// below the hats, which presses in as button 4.
// NOT confirmed (see the page's Legend): which of 7-10 / 11-14 is up, right, down or left (drawn in that order).
// Buttons 15-17 are seen but not placed: NOT drawn (they show in the log and the button chips).
// The layout is a table (GRIP_SPOTS): a control can list more than one button in `stages` (e.g. stages: [6, 4] for a
// two-stage lever on some other unit); the drawing then lights the first stage, and the second stage darker and
// pulled further. Nothing else needs to change. This stick's pinky switch is single-stage.
// Uncluttered: short labels only. Pure drawing + hit testing on a 2D canvas context; main.js wires the pointer.

export const STICK_W = 400, STICK_H = 400;
const PIVOT = { x: 200, y: 318 };          // where the grip enters the base
const MAX_LEAN = 14;                        // degrees the drawing leans at full roll
const DIAL = { x: 200, y: 362, r: 26 };     // twist dial on the base
const DIRS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const DIRS4 = ['up', 'right', 'down', 'left'];

// spots on the grip, in grip coordinates (x right, y up from the pivot, before leaning). `len` = a long control's
// height (its hit area is a capsule); `pad` = extra hit margin in px (default 3; tight where two controls touch).
export const GRIP_SPOTS = [
  { kind: 'hat4', id: 'H1', first: 7, x: 14, y: 200, r: 20, style: 'rings' },    // 7 up, 8 right, 9 down, 10 left (order not confirmed)
  { kind: 'hat4', id: 'H2', first: 11, x: 14, y: 152, r: 17, style: 'well' },    // 11-14 (order not confirmed)
  { kind: 'hat', id: 'POV', x: -30, y: 176, r: 13 },                             // left of H1 / H2, halfway between
  { kind: 'button', id: 'A', n: 2, x: 44, y: 222, r: 9, silver: true, name: 'A' },   // upper right of the hats, on top
  { kind: 'button', id: 'B', n: 3, x: 68, y: 196, r: 9, silver: true, name: 'B', side: true },   // right side face, level with H1
  { kind: 'button', id: 'trigger', n: 1, x: 50, y: 100, r: 11, shape: 'trigger' },
  { kind: 'button', id: 'pinky switch', n: 6, x: 52, y: 60, r: 8, len: 24, shape: 'long', name: 'Pinky switch (6)', pad: 1 },   // pulled by ring finger + pinky
  { kind: 'button', id: 'D', n: 5, x: 35, y: 60, r: 7, name: 'D', pad: 1 },       // right behind trigger 6
  { kind: 'thumb', id: 'thumb', n: 4, x: -58, y: 78, r: 9, stem: -40 },           // sticks out of the stalk; pressed in = 4
];
// spots on the base (not leaning). Empty: buttons 15-17 are seen but not placed yet, so they are not drawn
// (they show in the log and the button chips). Add a row here once a place is confirmed.
export const BASE_SPOTS = [];

/**
 * Which stage of a button control is lit: 0 none, 1 the first, 2 the second ... A control lists its buttons in
 * `stages` (default [n]); a two-stage lever, if one is confirmed, would be e.g. stages: [6, 4] (pulled further = 4).
 */
export function stageLit(spot, pressed) {
  const stages = spot.stages || [spot.n];
  for (let i = stages.length - 1; i >= 0; i--) if (pressed?.has(stages[i])) return i + 1;
  return 0;
}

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
/** A spot's hit radius on the canvas (around its center, or around its center line for a long control). */
export const hitRadius = (s) => (BASE_SPOTS.includes(s) ? s.r : s.r * G) + (s.pad ?? 3);
/** A spot's center line on the canvas: [a, b] (the same point twice for a round control). */
export function spotLine(v, s) {
  if (!s.len) { const p = spotAt(v, s); return [p, p]; }
  return [gripPoint(v, s.x, s.y + s.len / 2), gripPoint(v, s.x, s.y - s.len / 2)];
}
/** Distance from (x, y) to a spot's center line. */
export const spotDistance = (v, s, x, y) => { const [a, b] = spotLine(v, s); return distToSegment(x, y, a, b); };

/**
 * Draw the stick. v = { roll, pitch, twist, thumbX, thumbY (-1..1), hat, pressed: Set of numbers, labels: { n: text } }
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
  ctx.textAlign = 'left';
  // grip: a tapered body, narrow at the base and wide at the head, drawn in grip coordinates so it leans
  const outline = [[-15, 0], [-22, 60], [-62, 96], [-70, 205], [-42, 240], [42, 240], [66, 205], [58, 96], [22, 60], [15, 0]];
  ctx.beginPath();
  outline.forEach(([x, y], i) => { const q = gripPoint(v, x, y); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  ctx.closePath();
  ctx.fillStyle = '#3a414b'; ctx.fill(); ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2; ctx.stroke();
  // spots
  for (const s of [...GRIP_SPOTS, ...BASE_SPOTS]) drawSpot(ctx, v, s);
  // readouts on the base
  ctx.textAlign = 'left'; ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#c9d1d9';
  ctx.fillText(`roll ${sgn(v.roll)}`, 32, 328); ctx.fillText(`pitch ${sgn(v.pitch)}`, 32, 341); ctx.fillText(`twist ${sgn(v.twist)}`, 32, 354);
  ctx.fillText(`thumb ${sgn(v.thumbX)} ${sgn(v.thumbY)}`, 32, 367); ctx.fillText(`hat ${v.hat || 'center'}`, 32, 380);
  ctx.restore();
}

function drawSpot(ctx, v, s) {
  const p = spotAt(v, s), r = BASE_SPOTS.includes(s) ? s.r : s.r * G;
  const text = (t, x, y, color, font = 'bold 11px system-ui, sans-serif') => {
    ctx.fillStyle = color; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y + 0.5); ctx.textBaseline = 'alphabetic';
  };
  const name = (t, dy = r + 9) => text(t, p.x, p.y + dy, '#8b949e', '9px system-ui, sans-serif');
  if (s.kind === 'button') {
    const stage = stageLit(s, v.pressed);
    ctx.fillStyle = stage >= 2 ? STAGE2 : stage === 1 ? LIT : s.silver ? '#c3cad1' : s.n === 1 ? '#5b2a2a' : '#22272e';
    ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (s.shape === 'long') {
      // the long lower trigger, drawn along the grip (it leans with it)
      const [a, b] = spotLine(v, s), ang = Math.atan2(b.x - a.x, -(b.y - a.y)), len = Math.hypot(b.x - a.x, b.y - a.y);
      const pull = stage >= 2 ? 4 : stage === 1 ? 2 : 0;          // a pulled lever moves back toward the grip
      ctx.save(); ctx.translate(p.x - pull, p.y); ctx.rotate(ang); roundRect(ctx, -r, -len / 2 - r, 2 * r, len + 2 * r, r); ctx.restore();
    } else if (s.shape === 'trigger') roundRect(ctx, p.x - r, p.y - r * 0.8, r * 2, r * 1.6, 4);
    else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    text(String(s.n), p.x, p.y, stage || s.silver ? '#000' : '#e6edf3');
    const label = v.labels?.[s.n] || s.name;
    if (label && s.shape === 'long') { ctx.save(); ctx.fillStyle = v.labels?.[s.n] ? '#7ee787' : '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label.slice(0, 16), p.x + r + 4, p.y); ctx.restore(); }
    else if (label && s.side) text(label.slice(0, 14), p.x + r + 7, p.y, v.labels?.[s.n] ? '#7ee787' : '#8b949e', '9px system-ui, sans-serif');
    else if (label && s.id === 'D') { ctx.save(); ctx.fillStyle = v.labels?.[s.n] ? '#7ee787' : '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(label.slice(0, 14), p.x - r - 3, p.y); ctx.restore(); }
    else if (label) text(label.slice(0, 14), p.x, p.y - r - 7, v.labels?.[s.n] ? '#7ee787' : '#8b949e', '9px system-ui, sans-serif');
  } else if (s.kind === 'hat') {
    // POV: silver, a smooth well; the pressed direction lights
    const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 1, p.x, p.y, r);
    g.addColorStop(0, '#e6eaee'); g.addColorStop(1, '#8a939c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e7781'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2); ctx.fill();
    const lit = povLit(v.hat), i = DIRS.indexOf(lit);
    if (i >= 0) { const ang = -Math.PI / 2 + (i * Math.PI) / 4; ctx.fillStyle = LIT; ctx.beginPath(); ctx.arc(p.x + Math.cos(ang) * r * 0.72, p.y + Math.sin(ang) * r * 0.72, 4.5, 0, Math.PI * 2); ctx.fill(); }
    name('POV', r + 8);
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
    // a small stick coming out of the side of the stalk: a stem from the stalk's edge, and its knob (moves with Rx / Ry)
    const base = gripPoint(v, s.stem, s.y);
    ctx.strokeStyle = '#59636f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.lineCap = 'butt';
    const kx = p.x + (v.thumbX || 0) * r * 0.6, ky = p.y + (v.thumbY || 0) * r * 0.6;
    ctx.fillStyle = v.pressed?.has(s.n) ? LIT : '#22272e'; ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(kx, ky, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(kx, ky, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = 'left';
}
const LIT = '#ffd166', STAGE2 = '#e8890c';           // second stage: darker, pulled further

/**
 * What is at canvas point (x, y)? Returns { kind: 'button', n } | { kind: 'hat', direction } | { kind: 'thumb', n }
 * | { kind: 'twist' } | { kind: 'grip' } | null.
 */
export function hitStick(x, y, v) {
  for (const s of [...BASE_SPOTS, ...GRIP_SPOTS]) {
    const p = spotAt(v, s), d = Math.hypot(x - p.x, y - p.y);
    if (spotDistance(v, s, x, y) > hitRadius(s)) continue;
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
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
  return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const sgn = (v) => `${(v || 0) >= 0 ? '+' : ''}${Math.round((v || 0) * 100)}%`;
