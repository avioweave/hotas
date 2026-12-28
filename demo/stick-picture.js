// stick-picture.js - a live, clickable drawing of the flight stick, seen from the pilot's seat. Not to scale.
//
// The grip leans with roll (left / right) and its head moves up or down with pitch (pushed forward = higher, as it
// leans away from you); the dial on the base shows the twist; the small circle on the grip's left side is the thumb
// stick. Every button is a numbered spot. WHERE each number sits comes from public button charts for this kind of
// stick and is NOT confirmed (see protocol.js STICK_BUTTON_HINTS); the numbers themselves are what the stick sends.
// Pure drawing + hit testing on a 2D canvas context; main.js wires the pointer.

export const STICK_W = 400, STICK_H = 400;
const PIVOT = { x: 200, y: 318 };          // where the grip enters the base
const MAX_LEAN = 14;                        // degrees the drawing leans at full roll
const DIAL = { x: 200, y: 362, r: 26 };     // twist dial on the base
const DIRS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

// spots on the grip, in grip coordinates (x right, y up from the pivot, before leaning)
export const GRIP_SPOTS = [
  { kind: 'hat', x: 0, y: 186, r: 17 },                                  // the main hat (8 directions)
  { kind: 'button', n: 2, x: 0, y: 220, r: 10 },                         // top button
  { kind: 'button', n: 3, x: 44, y: 186, r: 10 },                        // side button
  { kind: 'hat4', first: 7, x: -46, y: 206, r: 21 },                     // thumb hat 1: 7 up, 8 right, 9 down, 10 left
  { kind: 'hat4', first: 11, x: -46, y: 150, r: 21 },                    // thumb hat 2: 11-14
  { kind: 'thumb', n: 4, x: -34, y: 100, r: 15 },                        // thumb stick (press = 4)
  { kind: 'button', n: 1, x: 34, y: 128, r: 11, shape: 'trigger' },      // trigger
  { kind: 'button', n: 5, x: 30, y: 70, r: 10 },                         // pinkie button
  { kind: 'button', n: 6, x: 22, y: 36, r: 10, shape: 'lever' },         // pinkie lever
];
// spots on the base (not leaning)
export const BASE_SPOTS = [
  { kind: 'button', n: 15, x: 290, y: 362, r: 10 },
  { kind: 'button', n: 16, x: 318, y: 362, r: 10 },
  { kind: 'button', n: 17, x: 346, y: 362, r: 10 },
];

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

function spotAt(v, s) { return s.kind && BASE_SPOTS.includes(s) ? { x: s.x, y: s.y } : gripPoint(v, s.x, s.y); }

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
  ctx.textAlign = 'center'; ctx.fillText('mode?', 318, 384); ctx.textAlign = 'left';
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
  if (v.hints !== false) { ctx.fillText('button places: public', STICK_W - 10, 22); ctx.fillText('charts, not confirmed', STICK_W - 10, 37); }
  ctx.textAlign = 'left';
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#c9d1d9';
  ctx.fillText(`roll ${sgn(v.roll)}`, 32, 328); ctx.fillText(`pitch ${sgn(v.pitch)}`, 32, 341); ctx.fillText(`twist ${sgn(v.twist)}`, 32, 354);
  ctx.fillText(`thumb ${sgn(v.thumbX)} ${sgn(v.thumbY)}`, 32, 367); ctx.fillText(`hat ${v.hat || 'center'}`, 32, 380);
  ctx.fillStyle = '#8b949e'; ctx.fillText('drag the grip: tilt', 10, 22); ctx.fillText('drag the dial: twist', 10, 37);
  ctx.restore();
}

function drawSpot(ctx, v, s) {
  const p = spotAt(v, s), on = (n) => v.pressed?.has(n);
  const label = (n, x, y) => {
    ctx.fillStyle = on(n) ? '#000' : '#e6edf3'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(n), x, y + 0.5); ctx.textBaseline = 'alphabetic';
  };
  if (s.kind === 'button') {
    ctx.fillStyle = on(s.n) ? '#ffd166' : s.n === 1 ? '#5b2a2a' : '#22272e';
    ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (s.shape === 'trigger' || s.shape === 'lever') roundRect(ctx, p.x - s.r, p.y - s.r * 0.8, s.r * 2, s.r * 1.6, 4); else ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    label(s.n, p.x, p.y);
    if (v.labels?.[s.n]) { ctx.fillStyle = '#7ee787'; ctx.font = '10px system-ui, sans-serif'; ctx.fillText(v.labels[s.n].slice(0, 14), p.x, p.y + s.r + 10); }
  } else if (s.kind === 'hat') {
    ctx.fillStyle = '#2d333b'; ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const i = DIRS.indexOf(v.hat);
    if (i >= 0) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 4;
      ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(p.x + Math.cos(ang) * s.r * 0.6, p.y + Math.sin(ang) * s.r * 0.6, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#8b949e'; ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('hat', p.x, p.y + 3);
  } else if (s.kind === 'hat4') {
    const offs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    ctx.fillStyle = '#2d333b'; ctx.beginPath(); ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2); ctx.fill();
    offs.forEach(([dx, dy], k) => {
      const n = s.first + k, x = p.x + dx * s.r * 0.85, y = p.y + dy * s.r * 0.85;
      ctx.fillStyle = on(n) ? '#ffd166' : '#444c56'; ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = on(n) ? '#000' : '#e6edf3'; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y + 0.5); ctx.textBaseline = 'alphabetic';
    });
  } else if (s.kind === 'thumb') {
    ctx.fillStyle = on(s.n) ? '#ffd166' : '#22272e'; ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(p.x + (v.thumbX || 0) * s.r * 0.7, p.y + (v.thumbY || 0) * s.r * 0.7, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b949e'; ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`thumb · ${s.n}`, p.x, p.y + s.r + 11);
  }
  ctx.textAlign = 'left';
}

/**
 * What is at canvas point (x, y)? Returns { kind: 'button', n } | { kind: 'hat', direction } | { kind: 'thumb', n }
 * | { kind: 'twist' } | { kind: 'grip' } | null.
 */
export function hitStick(x, y, v) {
  for (const s of [...BASE_SPOTS, ...GRIP_SPOTS]) {
    const p = spotAt(v, s), d = Math.hypot(x - p.x, y - p.y);
    if (d > s.r + 3) continue;
    if (s.kind === 'button') return { kind: 'button', n: s.n };
    if (s.kind === 'thumb') return { kind: 'thumb', n: s.n };
    if (s.kind === 'hat' || s.kind === 'hat4') {
      if (d < s.r * 0.3 && s.kind === 'hat') return { kind: 'hat', direction: 'center' };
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
