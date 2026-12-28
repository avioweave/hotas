// throttle-picture.js - a live, clickable drawing of the throttle, seen from the pilot's seat (not to scale), laid out
// like the real unit as its owner described it:
//   - LEFT LEVER: the silver knob (forward 30 / back 31) on the handle's left-side corner, with a diamond knurl on the
//     face toward the pilot; rocker K1 (up 28 / down 29) on the BACK of the handle, drawn dashed ("behind"). No other
//     controls.
//   - RIGHT LEVER, face toward the pilot, from the top: dial F on the very top; dial G below it, upside down, hanging
//     over hat H3; the SLD slide switch above button E (a parallelogram); E above the thumb stick; H3 to the right of E,
//     H4 below H3. Triggers I and H are drawn in the middle of the right lever: their exact place was not described
//     (they used to be drawn on the left lever, which has no other controls).
//   - BASE, right side, top to bottom, alternating right / left: TGL4, TGL3, TGL2, TGL1 (two-way toggles), the dials
//     RTY3 and RTY4, then three rockers: SW1 up / SW2 down, SW3 / SW4, SW5 / SW6.
//   - BASE, bottom left: the 3-position MODE knob (M1, M2, S1; the third label is read as "S1").
//   - BASE, bottom between the levers: the lock that holds the levers together. The computer can't read it.
// Dials turn in the true direction: clockwise on the device = clockwise in the picture (dialAngle()), with grooves
// that turn with the pointer. Every control lights while active. Each lever's grip slides up as it goes forward.
// Pure drawing + hit testing; every clickable area is an axis-aligned box (hitBoxes()), so hits match what is drawn
// and the tests can prove no two areas overlap.
import { SCALE_BACK, SCALE_END, EXTRA_LINES } from '../src/index.js';

export const THROTTLE_W = 480, THROTTLE_H = 480;
const TRAVEL = 100;                         // px a grip slides from the back stop to the forward stop
// The printed scale, drawn the way the throttle's base has it (src/lever-scale.js): marks 0-100 along the travel where
// they really fall (0 sits just behind the back stop and can't be reached; the back stop is at about 13), then the
// "extra" zone past 100 with its two lines (the second is the forward stop). ONE mapping: the grip's offset, its index
// notch and the ticks all come from leverNotchY(position on the printed scale).
const NOTCH = { left: 20, right: 46 };      // the index notch, below each grip's top edge (both land on the same scale)
const SCALE = { x: 128, top: 60 };          // the shared scale between the two grips: the forward stop at the top
const PER_MARK = TRAVEL / (SCALE_END - SCALE_BACK);
/** The y of a lever's index notch, and of the printed mark beside it, for a position on the printed scale (clamped to the travel for levers). */
export const scaleY = (pos) => SCALE.top + (SCALE_END - pos) * PER_MARK;
export const leverNotchY = (pos) => scaleY(Math.max(SCALE_BACK, Math.min(SCALE_END, Number.isFinite(pos) ? pos : SCALE_BACK)));
/** The printed marks: 0-100 every 25 (labeled 0, 50, 100; 0 can't be reached), then the two lines of the extra zone. */
export const SCALE_TICKS = [
  ...[0, 25, 50, 75, 100].map((mark) => ({ mark, y: scaleY(mark), labeled: mark % 50 === 0, kind: 'mark' })),
  ...EXTRA_LINES.map((mark, i) => ({ mark, y: scaleY(mark), kind: 'extra', line: i + 1 })),
];
/** A lever's position on the printed scale from the view: state.levers (preferred) or a 0..1 travel fraction. */
const leverPos = (v, lever) => v.levers?.[lever]?.pos ?? SCALE_BACK + (v[lever] ?? 0) * (SCALE_END - SCALE_BACK);
const MODE_ANGLES = { M1: -50, M2: 0, S1: 50 };
const PANEL = { x: 380, y: 10, w: 92, h: 460 };
const COL = { right: 450, left: 402 };

/**
 * The on-screen angle of a dial's pointer, in degrees clockwise from straight up, for a value 0..1. F, RTY3 and RTY4
 * turn clockwise on screen as their value rises. G is mounted upside down: as its value rises the drawing turns the
 * other way, which is how it looks from the pilot's seat (seen on a real throttle). Its zero mark is at the bottom.
 */
export function dialAngle(value, upsideDown = false) {
  const v = Math.max(0, Math.min(1, value));
  return upsideDown ? 180 + 135 - v * 270 : -135 + v * 270;
}

/**
 * The left lever's silver wheel rolls up (button 30) or down (31). While one is held the knurl scrolls that way:
 * returns { phase (px, the stripes' offset: negative = moving up), shift (px the wheel nudges) } for a time in ms.
 */
export function knobRoll(up, down, time = 0) {
  if (!up && !down) return { phase: 0, shift: 0 };
  const dir = up ? -1 : 1, step = ((time / 25) % 5 + 5) % 5;
  return { phase: dir * step, shift: dir * 1.5 };
}

/** Every control, in canvas coordinates for the current lever positions (v.left / v.right = power 0..1). */
export function throttleSpots(v = {}) {
  const offL = leverNotchY(leverPos(v, 'left')) - (SCALE.top), offR = leverNotchY(leverPos(v, 'right')) - (SCALE.top);
  const L = (o) => ({ ...o, y: o.y + offL }), R = (o) => ({ ...o, y: o.y + offR });
  const panel = [
    { kind: 'toggle', id: 'TGL4', up: 18, down: 19 },
    { kind: 'toggle', id: 'TGL3', up: 16, down: 17 },
    { kind: 'toggle', id: 'TGL2', up: 14, down: 15 },
    { kind: 'toggle', id: 'TGL1', up: 12, down: 13 },
    { kind: 'dial', id: 'RTY3', axis: 'Dial', label: 'RTY3', small: true },
    { kind: 'dial', id: 'RTY4', axis: 'Slider', label: 'RTY4', small: true },
  ].map((s, i) => {
    const cx = i % 2 === 0 ? COL.right : COL.left, cy = 34 + i * 50;
    return s.kind === 'dial' ? { ...s, x: cx, y: cy, r: 14 } : { ...s, x: cx - 10, y: cy - 17, w: 20, h: 34 };
  });
  return [
    { kind: 'grip', id: 'left lever', lever: 'left', ...L({ x: 16, y: SCALE.top - NOTCH.left }), w: 100, h: 190, notch: NOTCH.left },
    { kind: 'grip', id: 'right lever', lever: 'right', ...R({ x: 140, y: SCALE.top - NOTCH.right }), w: 236, h: 230, notch: NOTCH.right },
    L({ kind: 'knob', id: 'knob', up: 30, down: 31, x: 22, y: 50, w: 22, h: 38 }),          // edge-on wheel, rolls up / down
    L({ kind: 'rocker', id: 'K1', label: 'K1', up: 28, down: 29, x: 74, y: 64, w: 18, h: 36, behind: true }),
    L({ kind: 'lock', id: 'lock', x: 22, y: 196, w: 36, h: 18 }),                             // lower left of the left lever
    R({ kind: 'button', id: 'I', n: 4, label: 'I', x: 150, y: 6, w: 28, h: 18, shape: 'trigger', behind: true }),   // behind the lever
    R({ kind: 'button', id: 'H', n: 5, label: 'H', x: 338, y: 6, w: 28, h: 18, shape: 'trigger' }),
    R({ kind: 'dial', id: 'F', axis: 'Z', n: 2, label: 'F', x: 300, y: 52, rx: 28, ry: 11 }),
    R({ kind: 'dial', id: 'G', axis: 'Rz', n: 3, label: 'G', x: 300, y: 104, rx: 30, ry: 11, upsideDown: true }),
    R({ kind: 'slide', id: 'SLD', n: 33, x: 214, y: 70, w: 48, h: 16 }),
    R({ kind: 'button', id: 'E', n: 1, label: 'E', x: 160, y: 112, w: 52, h: 22, shape: 'parallelogram' }),
    R({ kind: 'thumb', id: 'thumb', n: 32, x: 186, y: 172, r: 17 }),
    R({ kind: 'hat4', id: 'H3', hat: 'H3', dirs: { up: 20, push: 21, down: 22, pull: 23 }, x: 300, y: 134, r: 20, tuck: 6 }),
    R({ kind: 'hat4', id: 'H4', hat: 'H4', dirs: { up: 24, push: 25, down: 26, pull: 27 }, x: 300, y: 180, r: 20 }),
    ...panel,
    // the bottom row of the base, left to right: MODE, then the three rockers at the same height
    { kind: 'mode', id: 'MODE', x: 50, y: 440, r: 18 },
    ...[['SW1/SW2', 6, 7, 'SW1/2'], ['SW3/SW4', 8, 9, 'SW3/4'], ['SW5/SW6', 10, 11, 'SW5/6']].map(([id, up, down, label], k) => ({ kind: 'rocker', id, label, up, down, x: 100 + k * 36, y: 423, w: 20, h: 34 })),
  ];
}

/** The clickable box of a spot: { x, y, w, h }. Grips are the background, not boxes. */
function boxOf(s) {
  if (s.kind === 'dial') {
    if (s.small) return { x: s.x - s.r - 2, y: s.y - s.r - 2, w: 2 * s.r + 4, h: 2 * s.r + 4 };
    const band = 7;
    return { x: s.x - s.rx - 2, y: s.y - s.ry - 2 - (s.upsideDown ? band : 0), w: 2 * s.rx + 4, h: 2 * s.ry + 4 + band };
  }
  if (s.kind === 'hat4' || s.kind === 'thumb') { const t = s.tuck || 0; return { x: s.x - s.r - 2, y: s.y - s.r - 2 + t, w: 2 * s.r + 4, h: 2 * s.r + 4 - t }; }   // H3 sits partly under G
  if (s.kind === 'mode') return { x: s.x - s.r, y: s.y - s.r, w: 2 * s.r, h: 2 * s.r };
  return { x: s.x, y: s.y, w: s.w, h: s.h };
}
const modeLabelAt = (s, m) => { const a = ((MODE_ANGLES[m] - 90) * Math.PI) / 180; return { x: s.x + Math.cos(a) * (s.r + 20), y: s.y + Math.sin(a) * (s.r + 20) }; };

/** Every clickable box, labeled: [{ id, kind, x, y, w, h, spot }]. The MODE knob's three labels are boxes too. */
export function hitBoxes(v = {}) {
  const out = [];
  for (const s of throttleSpots(v)) {
    if (s.kind === 'grip') continue;
    out.push({ id: s.id, kind: s.kind, ...boxOf(s), spot: s });
    if (s.kind === 'mode') for (const m of Object.keys(MODE_ANGLES)) { const p = modeLabelAt(s, m); out.push({ id: `MODE ${m}`, kind: 'modeLabel', position: m, x: p.x - 10, y: p.y - 8, w: 20, h: 16, spot: s }); }
  }
  return out;
}
const inBox = (x, y, b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

/**
 * What is at (x, y)? { kind: 'button', n, latch? } (buttons, hat directions, rocker / toggle / knob halves)
 * | { kind: 'slide' } | { kind: 'dial', axis, n } | { kind: 'thumb', n } | { kind: 'mode', position } | { kind: 'lock' }
 * | { kind: 'grip', lever } | null.
 */
export function hitThrottle(x, y, v = {}) {
  for (const b of hitBoxes(v)) {
    if (!inBox(x, y, b)) continue;
    const s = b.spot, top = y < b.y + b.h / 2;
    switch (b.kind) {
      case 'modeLabel': return { kind: 'mode', position: b.position };
      case 'mode': { const order = Object.keys(MODE_ANGLES), i = order.indexOf(v.controls?.mode); return { kind: 'mode', position: order[(i + 1) % order.length] }; }
      case 'toggle': return { kind: 'button', n: top ? s.up : s.down, latch: true };
      case 'rocker': case 'knob': return { kind: 'button', n: top ? s.up : s.down };
      case 'button': return { kind: 'button', n: s.n };
      case 'slide': return { kind: 'slide' };
      case 'dial': return { kind: 'dial', axis: s.axis, n: s.n || null };
      case 'thumb': return { kind: 'thumb', n: s.n };
      case 'lock': return { kind: 'lock' };
      case 'hat4': {
        const ang = (Math.atan2(x - s.x, -(y - s.y)) * 180) / Math.PI;
        return { kind: 'button', n: s.dirs[['up', 'push', 'down', 'pull'][((Math.round(ang / 90) % 4) + 4) % 4]] };
      }
      default: return null;
    }
  }
  for (const s of throttleSpots(v).filter((q) => q.kind === 'grip')) if (inBox(x, y, s)) return { kind: 'grip', lever: s.lever };
  return null;
}

/** The lever's position on the printed scale after dragging its grip from (y0, pos0) to y: up = forward. */
export const leverFromDrag = (pos0, y0, y) => Math.max(SCALE_BACK, Math.min(SCALE_END, pos0 + (y0 - y) / PER_MARK));

// ---------------------------------------------------------------- drawing
// Uncluttered on purpose: short control labels and the levers' Mark / Power readouts only. State shows by highlight
// or rotation; the explanations live in the page's Legend and the README.
const LIT = '#ffd166', IDLE = '#22272e', METAL = '#9aa4ae', MUTED = '#8b949e';
// hats first, so dial G (hanging over them) is drawn on top
const DRAW_ORDER = { hat4: 0, dial: 2 };

/**
 * v = { left, right, power (0..1), values: { Z, Rz, Dial, Slider: 0..1, Rx, Ry: -1..1 }, levers (state.levers),
 *       pressed: Set, controls (throttleControls()), time (ms, for the rolling knob) }
 */
export function drawThrottle(ctx, v) {
  const on = (n) => !!v.pressed?.has(n);
  ctx.save();
  ctx.clearRect(0, 0, THROTTLE_W, THROTTLE_H);
  ctx.fillStyle = '#10161d'; ctx.fillRect(0, 0, THROTTLE_W, THROTTLE_H);
  // base: a band along the bottom and the tall right-side panel
  ctx.fillStyle = '#2a3038'; ctx.strokeStyle = '#3c444e'; ctx.lineWidth = 2;
  rr(ctx, 8, 322, 372, 150, 14); ctx.fill(); ctx.stroke();
  rr(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#0b0f14'; rr(ctx, 60, 60, 12, 296, 6); ctx.fill(); rr(ctx, 252, 40, 12, 316, 6); ctx.fill();
  const spots = throttleSpots(v);
  // the printed scale between the grips: 0, 50, 100 labeled; the two extra-zone lines in orange
  ctx.lineWidth = 1;
  for (const t of SCALE_TICKS) {
    ctx.strokeStyle = t.kind === 'extra' ? '#ff8a70' : '#8b949e';
    const half = t.kind === 'extra' ? 9 : t.labeled ? 4 : 7, gap = t.kind === 'extra' ? 0 : t.labeled ? 0 : 4;
    ctx.beginPath(); ctx.moveTo(SCALE.x - half - (t.labeled ? 3 : 0), t.y); ctx.lineTo(SCALE.x - gap - (t.labeled ? 7 : 0), t.y);
    ctx.moveTo(SCALE.x + gap + (t.labeled ? 7 : 0), t.y); ctx.lineTo(SCALE.x + half + (t.labeled ? 3 : 0), t.y); ctx.stroke();
    if (t.labeled) label(ctx, String(t.mark), SCALE.x, t.y, '#c9d1d9', 7);
  }
  for (const s of spots.filter((q) => q.kind === 'grip')) drawGrip(ctx, s);
  const rest = spots.filter((q) => q.kind !== 'grip').sort((a, b) => (DRAW_ORDER[a.kind] ?? 1) - (DRAW_ORDER[b.kind] ?? 1));
  for (const s of rest) drawSpot(ctx, v, s, on);
  // readouts in the base: each lever's printed mark and power, then the engine power
  const X0 = 214, lv = v.levers;
  for (const [i, side] of ['left', 'right'].entries()) {
    const l = lv?.[side], y = 372 + i * 30;
    ctx.textAlign = 'left'; ctx.fillStyle = '#c9d1d9'; ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(`${side === 'left' ? 'Left' : 'Right'}: ${!l ? '?' : l.pos > 100.5 ? 'past 100 (extra)' : `mark ${l.mark}`}`, X0, y);
    ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = l?.extraLine || l?.extra > 0 ? '#ff8a70' : MUTED;
    ctx.fillText(l ? l.powerText : '', X0, y + 13);
  }
  ctx.fillStyle = LIT; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.fillText(`Engine power ${pct(v.power)}`, X0, 450);
  ctx.restore();
}

function drawGrip(ctx, s) {
  ctx.fillStyle = '#3a414b'; ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2;
  rr(ctx, s.x, s.y, s.w, s.h, 18); ctx.fill(); ctx.stroke();
  // the index notch: a small yellow triangle on the edge facing the scale, at the lever's mark
  const ny = s.y + s.notch, ex = s.lever === 'left' ? s.x + s.w : s.x, d = s.lever === 'left' ? 1 : -1;
  ctx.fillStyle = LIT; ctx.beginPath(); ctx.moveTo(ex - d, ny - 4); ctx.lineTo(ex + d * 5, ny); ctx.lineTo(ex - d, ny + 4); ctx.closePath(); ctx.fill();
}

/** A small lamp dot: green while the demo's binding for button n is on (v.lamps), nothing otherwise. */
function lamp(ctx, v, n, x, y) {
  if (!v.lamps?.[n]) return;
  ctx.fillStyle = '#3fb950'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
}

function label(ctx, t, x, y, color = MUTED, size = 9, bold = false) {
  ctx.fillStyle = color; ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
}

function drawSpot(ctx, v, s, on) {
  switch (s.kind) {
    case 'toggle': {
      const up = on(s.up), down = on(s.down);
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 4); ctx.fill();
      ctx.fillStyle = up ? LIT : '#444c56'; rr(ctx, s.x + 2, s.y + 2, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
      ctx.fillStyle = down ? LIT : '#444c56'; rr(ctx, s.x + 2, s.y + s.h / 2 + 1, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
      ctx.fillStyle = '#e6edf3'; rr(ctx, s.x + 5, up ? s.y + 4 : down ? s.y + s.h - 12 : s.y + s.h / 2 - 4, s.w - 10, 8, 3); ctx.fill();
      label(ctx, s.id, s.x + s.w / 2, s.y + s.h + 8);
      lamp(ctx, v, s.up, s.x + s.w + 4, s.y + 6);
      break;
    }
    case 'rocker': {
      const up = on(s.up), down = on(s.down);
      if (s.behind) ctx.setLineDash([3, 3]);
      ctx.strokeStyle = s.behind ? MUTED : '#c9d1d9'; ctx.lineWidth = 1.5;
      ctx.fillStyle = s.behind ? 'rgba(27,32,39,0.4)' : '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      // the rocker tips toward the pressed half: that half lights and looks pushed in
      ctx.fillStyle = up ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + 3, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      ctx.fillStyle = down ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + s.h / 2 + 1, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      label(ctx, s.label || s.id, s.x + s.w / 2, s.y + s.h + 8);
      lamp(ctx, v, s.up, s.x + s.w + 4, s.y + 7); lamp(ctx, v, s.down, s.x + s.w + 4, s.y + s.h - 7);
      break;
    }
    case 'knob': drawKnob(ctx, v, s, on(s.up), on(s.down)); break;
    case 'dial': drawDial(ctx, v, s, on(s.n)); break;
    case 'slide': {
      const right = v.controls?.slide === 'right';
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill();
      ctx.fillStyle = right ? LIT : METAL; rr(ctx, right ? s.x + s.w / 2 : s.x + 2, s.y + 2, s.w / 2 - 2, s.h - 4, 4); ctx.fill();
      label(ctx, 'SLD', s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'button': {
      const lit = on(s.n);
      if (s.behind) ctx.setLineDash([3, 3]);
      ctx.fillStyle = lit ? LIT : s.id === 'E' ? '#c3cad1' : s.behind ? 'rgba(34,39,46,0.45)' : IDLE; ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5;
      if (s.shape === 'parallelogram') {
        const k = 7;
        ctx.beginPath(); ctx.moveTo(s.x + k, s.y); ctx.lineTo(s.x + s.w, s.y); ctx.lineTo(s.x + s.w - k, s.y + s.h); ctx.lineTo(s.x, s.y + s.h); ctx.closePath();
      } else rr(ctx, s.x, s.y, s.w, s.h, 5);
      ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      label(ctx, s.label, s.x + s.w / 2, s.y + s.h / 2, lit || s.id === 'E' ? '#000' : '#e6edf3', 10, true);
      break;
    }
    case 'hat4': {
      const dir = v.controls?.hats?.[s.hat] || 'center';
      ctx.fillStyle = METAL; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      for (const [d, [dx, dy]] of Object.entries({ up: [0, -1], push: [1, 0], down: [0, 1], pull: [-1, 0] })) {
        ctx.fillStyle = dir === d ? LIT : '#5c6670'; ctx.beginPath(); ctx.arc(s.x + dx * s.r * 0.6, s.y + dy * s.r * 0.6, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      label(ctx, s.hat, s.x, s.y, '#10161d', 8, true);
      break;
    }
    case 'thumb': {
      ctx.fillStyle = on(s.n) ? LIT : IDLE; ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(s.x + (v.values?.Rx ?? 0) * s.r * 0.7, s.y + (v.values?.Ry ?? 0) * s.r * 0.7, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'mode': {
      const mode = v.controls?.mode;
      ctx.fillStyle = '#2d333b'; ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      for (const m of Object.keys(MODE_ANGLES)) { const p = modeLabelAt(s, m); label(ctx, m, p.x, p.y, mode === m ? LIT : MUTED, 10, mode === m); }
      if (mode) {
        const a = ((MODE_ANGLES[mode] - 90) * Math.PI) / 180;
        ctx.strokeStyle = LIT; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(a) * (s.r - 3), s.y + Math.sin(a) * (s.r - 3)); ctx.stroke();
      }
      break;
    }
    case 'lock': {
      // the mechanical lever lock: a small lever on a pivot (not read by the computer; see the Legend)
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y + s.h / 2 - 3, s.w, 6, 3); ctx.fill();
      ctx.fillStyle = METAL; ctx.beginPath(); ctx.arc(s.x + 6, s.y + s.h / 2, 5, 0, Math.PI * 2); ctx.fill();
      rr(ctx, s.x + 6, s.y + s.h / 2 - 2.5, s.w - 8, 5, 2.5); ctx.fill();
      break;
    }
    default:
  }
}

/** The left lever's silver wheel, edge-on: knurl stripes on a rounded rim, scrolling up (30) or down (31). */
function drawKnob(ctx, v, s, up, down) {
  const { phase, shift } = knobRoll(up, down, v.time ?? 0), cy = s.y + s.h / 2 + shift, r = s.h / 2;
  const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);       // light in the middle, dark at the top and bottom
  g.addColorStop(0, '#5d656e'); g.addColorStop(0.5, up || down ? LIT : '#d5dbe0'); g.addColorStop(1, '#5d656e');
  ctx.save(); rr(ctx, s.x, cy - r, s.w, s.h, 6); ctx.fillStyle = g; ctx.fill(); ctx.clip();
  ctx.strokeStyle = 'rgba(40,46,54,0.65)'; ctx.lineWidth = 1;
  for (let k = -12; k <= 12; k++) {                                // stripes spaced evenly round the wheel, projected
    const a = ((k * 5 + phase) / r);                               // angle from the middle of the visible rim
    if (Math.abs(a) >= Math.PI / 2) continue;
    const y = cy + Math.sin(a) * r;
    ctx.beginPath(); ctx.moveTo(s.x, y); ctx.lineTo(s.x + s.w, y); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#59636f'; ctx.lineWidth = 1; rr(ctx, s.x, cy - r, s.w, s.h, 6); ctx.stroke();
}

/** A dial: the base dials are round knobs; F and G are slanted, grooved wheels (G hangs upside down). */
function drawDial(ctx, v, s, pressed) {
  const dial = v.dials?.[s.label], val = dial ? dial.value : v.values?.[s.axis] ?? 0;
  const rad = (dialAngle(val, s.upsideDown) * Math.PI) / 180;
  if (s.small) {
    ctx.fillStyle = '#2d333b'; ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (let k = 0; k < 12; k++) {                            // grooves round the edge turn with the dial
      const a = rad + (k * Math.PI) / 6;
      ctx.strokeStyle = '#59636f'; ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(s.x + Math.sin(a) * (s.r - 3), s.y - Math.cos(a) * (s.r - 3)); ctx.lineTo(s.x + Math.sin(a) * s.r, s.y - Math.cos(a) * s.r); ctx.stroke();
    }
    ctx.strokeStyle = val > 0.02 ? LIT : '#e6edf3'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.sin(rad) * (s.r - 4), s.y - Math.cos(rad) * (s.r - 4)); ctx.stroke();
    label(ctx, s.label, s.x, s.y + s.r + 8);
    return;
  }
  // slanted wheel: a face ellipse and a grooved side band (below for F; above for G). The cap lights while pressed.
  const band = 7, dir = s.upsideDown ? -1 : 1, bandY = s.y + dir * band;
  ctx.fillStyle = '#20252c'; ctx.beginPath(); ctx.ellipse(s.x, bandY, s.rx, s.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(s.x - s.rx, Math.min(s.y, bandY), 2 * s.rx, band);
  ctx.strokeStyle = '#7d8790'; ctx.lineWidth = 1.2;
  for (let k = 0; k < 24; k++) {                              // grooves move with the pointer
    const phi = rad + (k * Math.PI) / 12, c = Math.cos(phi);
    if (s.upsideDown ? c <= 0.05 : c >= -0.05) continue;      // only the rim facing the pilot is visible
    const x = s.x + s.rx * Math.sin(phi), y = s.y - s.ry * c;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + dir * band); ctx.stroke();
  }
  ctx.fillStyle = pressed ? LIT : '#3d444d'; ctx.strokeStyle = pressed ? LIT : '#c9d1d9'; ctx.lineWidth = pressed ? 2.5 : 1.5;
  ctx.beginPath(); ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const moved = dial ? !dial.centered && val > 0.02 : val > 0.02;
  ctx.strokeStyle = pressed ? '#000' : moved ? LIT : '#e6edf3'; ctx.lineWidth = 3;          // the pointer tick
  ctx.beginPath(); ctx.moveTo(s.x + Math.sin(rad) * s.rx * 0.35, s.y - Math.cos(rad) * s.ry * 0.35); ctx.lineTo(s.x + Math.sin(rad) * s.rx * 0.9, s.y - Math.cos(rad) * s.ry * 0.9); ctx.stroke();
  label(ctx, s.label, s.x, s.y, pressed ? '#000' : '#e6edf3', 9, true);
}

const pct = (v) => `${Math.round((v || 0) * 100)}%`;
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
