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
 * The on-screen angle of a dial's pointer, in degrees clockwise from straight up, for a value 0..1. Clockwise on the
 * device (higher raw value) is always clockwise on screen. An upside-down dial (G) has its zero mark at the bottom.
 */
export function dialAngle(value, upsideDown = false) {
  return (upsideDown ? 180 : 0) - 135 + Math.max(0, Math.min(1, value)) * 270;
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
    { kind: 'rocker', id: 'SW1/SW2', up: 6, down: 7 },
    { kind: 'rocker', id: 'SW3/SW4', up: 8, down: 9 },
    { kind: 'rocker', id: 'SW5/SW6', up: 10, down: 11 },
  ].map((s, i) => {
    const cx = i % 2 === 0 ? COL.right : COL.left, cy = 34 + i * 50;
    return s.kind === 'dial' ? { ...s, x: cx, y: cy, r: 14 } : { ...s, x: cx - 10, y: cy - 17, w: 20, h: 34 };
  });
  return [
    { kind: 'grip', id: 'left lever', lever: 'left', ...L({ x: 16, y: SCALE.top - NOTCH.left }), w: 100, h: 190, notch: NOTCH.left },
    { kind: 'grip', id: 'right lever', lever: 'right', ...R({ x: 140, y: SCALE.top - NOTCH.right }), w: 236, h: 240, notch: NOTCH.right },
    L({ kind: 'knob', id: 'knob', up: 30, down: 31, x: 22, y: 50, w: 24, h: 36 }),
    L({ kind: 'rocker', id: 'K1', up: 28, down: 29, x: 74, y: 64, w: 18, h: 36, behind: true }),
    R({ kind: 'dial', id: 'F', axis: 'Z', n: 2, label: 'F', x: 186, y: 40, rx: 28, ry: 11 }),
    R({ kind: 'dial', id: 'G', axis: 'Rz', n: 3, label: 'G', x: 322, y: 96, rx: 26, ry: 10, upsideDown: true }),
    R({ kind: 'slide', id: 'SLD', n: 33, x: 152, y: 88, w: 48, h: 16 }),
    R({ kind: 'button', id: 'E', n: 1, label: 'E', x: 154, y: 128, w: 52, h: 22, shape: 'parallelogram' }),
    R({ kind: 'hat4', id: 'H3', hat: 'H3', dirs: { up: 20, push: 21, down: 22, pull: 23 }, x: 322, y: 148, r: 20 }),
    R({ kind: 'hat4', id: 'H4', hat: 'H4', dirs: { up: 24, push: 25, down: 26, pull: 27 }, x: 322, y: 202, r: 20 }),
    R({ kind: 'thumb', id: 'thumb', n: 32, x: 180, y: 196, r: 17 }),
    R({ kind: 'button', id: 'I', n: 4, label: 'I', x: 238, y: 140, w: 24, h: 20, shape: 'trigger' }),
    R({ kind: 'button', id: 'H', n: 5, label: 'H', x: 238, y: 186, w: 24, h: 20, shape: 'trigger' }),
    ...panel,
    { kind: 'mode', id: 'MODE', x: 58, y: 432, r: 18 },
    { kind: 'lock', id: 'lock', x: 128, y: 394, w: 44, h: 28 },
  ];
}

/** The clickable box of a spot: { x, y, w, h }. Grips are the background, not boxes. */
function boxOf(s) {
  if (s.kind === 'dial') {
    if (s.small) return { x: s.x - s.r - 2, y: s.y - s.r - 2, w: 2 * s.r + 4, h: 2 * s.r + 4 };
    const band = 7;
    return { x: s.x - s.rx - 2, y: s.y - s.ry - 2 - (s.upsideDown ? band : 0), w: 2 * s.rx + 4, h: 2 * s.ry + 4 + band };
  }
  if (s.kind === 'hat4' || s.kind === 'thumb') return { x: s.x - s.r - 2, y: s.y - s.r - 2, w: 2 * s.r + 4, h: 2 * s.r + 4 };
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
const LIT = '#ffd166', IDLE = '#22272e', METAL = '#9aa4ae', MUTED = '#8b949e';

/**
 * v = { left, right, power (0..1), values: { Z, Rz, Dial, Slider: 0..1, Rx, Ry: -1..1 }, raw: { Z: 182, ... },
 *       dials: { F, G } (HotasPart state.dials: turn reading as an offset from rest, pressed),
 *       pressed: Set, controls (throttleControls()), live, linked, missing: [button numbers this path can't see] }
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
  // the printed scale between the grips (the notches on the grips point at it)
  ctx.lineWidth = 1;
  for (const t of SCALE_TICKS) {
    ctx.strokeStyle = t.kind === 'extra' ? '#ff8a70' : '#8b949e';
    const half = t.kind === 'extra' ? 9 : t.labeled ? 4 : 7, gap = t.kind === 'extra' ? 0 : t.labeled ? 0 : 4;
    ctx.beginPath(); ctx.moveTo(SCALE.x - half - (t.labeled ? 3 : 0), t.y); ctx.lineTo(SCALE.x - gap - (t.labeled ? 7 : 0), t.y);
    ctx.moveTo(SCALE.x + gap + (t.labeled ? 7 : 0), t.y); ctx.lineTo(SCALE.x + half + (t.labeled ? 3 : 0), t.y); ctx.stroke();
    if (t.labeled) label(ctx, String(t.mark), SCALE.x, t.y, '#c9d1d9', 7);
  }
  for (const s of spots.filter((q) => q.kind === 'grip')) drawGrip(ctx, s);
  label(ctx, 'extra', SCALE.x, SCALE.top - 16, '#ff8a70', 8, true);            // the zone past 100 (meaning not confirmed)
  label(ctx, 'past 100', SCALE.x, SCALE.top - 7, '#ff8a70', 7);
  for (const s of spots.filter((q) => q.kind !== 'grip')) drawSpot(ctx, v, s, on);
  // readouts in the base: each lever's printed mark and power, then the engine power
  const X0 = 196, lv = v.levers;
  ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
  for (const [i, side] of ['left', 'right'].entries()) {
    const l = lv?.[side], y = 378 + i * 30;
    ctx.fillStyle = '#c9d1d9'; ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(`${side === 'left' ? 'Left' : 'Right'}: ${!l ? '?' : l.pos > 100.5 ? 'past 100 (extra)' : `mark ${l.mark}`}`, X0, y);
    ctx.font = '10px system-ui, sans-serif'; ctx.fillStyle = l?.extraLine || l?.extra > 0 ? '#ff8a70' : MUTED;
    ctx.fillText(l ? l.powerText : '', X0, y + 13);
  }
  ctx.fillStyle = LIT; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.fillText(`Engine power ${pct(v.power)}`, X0, 444);
  ctx.fillStyle = MUTED; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(v.missing?.length ? `can't see ${v.missing.join(', ')}` : !v.live ? 'move a lever to begin' : v.linked ? 'levers linked (software)' : 'drag a grip up = forward', X0, 460);
  ctx.restore();
}

function drawGrip(ctx, s) {
  ctx.fillStyle = '#3a414b'; ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2;
  rr(ctx, s.x, s.y, s.w, s.h, 18); ctx.fill(); ctx.stroke();
  label(ctx, s.lever === 'left' ? 'left lever' : 'right lever', s.x + s.w / 2, s.y + s.h - 10, MUTED, 10);
  // the index notch: a small yellow triangle on the edge facing the scale, at the lever's power
  const ny = s.y + s.notch, ex = s.lever === 'left' ? s.x + s.w : s.x, d = s.lever === 'left' ? 1 : -1;
  ctx.fillStyle = LIT; ctx.beginPath(); ctx.moveTo(ex - d, ny - 4); ctx.lineTo(ex + d * 5, ny); ctx.lineTo(ex - d, ny + 4); ctx.closePath(); ctx.fill();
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
      break;
    }
    case 'rocker': {
      const up = on(s.up), down = on(s.down);
      if (s.behind) ctx.setLineDash([3, 3]);
      ctx.strokeStyle = s.behind ? MUTED : '#c9d1d9'; ctx.lineWidth = 1.5;
      ctx.fillStyle = s.behind ? 'rgba(27,32,39,0.4)' : '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = up ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + 3, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      ctx.fillStyle = down ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + s.h / 2 + 1, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      label(ctx, '▲', s.x + s.w / 2, s.y + s.h / 4, up ? '#000' : '#c9d1d9', 8);
      label(ctx, '▼', s.x + s.w / 2, s.y + (3 * s.h) / 4, down ? '#000' : '#c9d1d9', 8);
      label(ctx, s.behind ? 'K1 (behind)' : s.id, s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'knob': {
      const fwd = on(s.up), back = on(s.down);
      ctx.save(); rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fillStyle = fwd || back ? LIT : '#c3cad1'; ctx.fill(); ctx.clip();
      ctx.strokeStyle = 'rgba(60,68,78,0.55)'; ctx.lineWidth = 1;
      for (let d = -s.h; d < s.w + s.h; d += 4) {            // fine diamond knurl: two sets of diagonals
        ctx.beginPath(); ctx.moveTo(s.x + d, s.y); ctx.lineTo(s.x + d + s.h, s.y + s.h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s.x + d, s.y + s.h); ctx.lineTo(s.x + d + s.h, s.y); ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = '#59636f'; ctx.lineWidth = 1; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.stroke();
      if (fwd || back) label(ctx, fwd ? '▲' : '▼', s.x + s.w / 2, fwd ? s.y + 8 : s.y + s.h - 8, '#000', 9);
      label(ctx, 'knob', s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'dial': drawDial(ctx, v, s, on(s.n)); break;
    case 'slide': {
      const right = v.controls?.slide === 'right';
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill();
      ctx.fillStyle = right ? LIT : METAL; rr(ctx, right ? s.x + s.w / 2 : s.x + 2, s.y + 2, s.w / 2 - 2, s.h - 4, 4); ctx.fill();
      label(ctx, `SLD ${right ? 'right (on)' : 'left'}`, s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'button': {
      const lit = on(s.n);
      ctx.fillStyle = lit ? LIT : s.id === 'E' ? '#c3cad1' : IDLE; ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5;
      if (s.shape === 'parallelogram') {
        const k = 7;
        ctx.beginPath(); ctx.moveTo(s.x + k, s.y); ctx.lineTo(s.x + s.w, s.y); ctx.lineTo(s.x + s.w - k, s.y + s.h); ctx.lineTo(s.x, s.y + s.h); ctx.closePath();
      } else rr(ctx, s.x, s.y, s.w, s.h, 5);
      ctx.fill(); ctx.stroke();
      label(ctx, s.label, s.x + s.w / 2, s.y + s.h / 2, lit || s.id === 'E' ? '#000' : '#e6edf3', 10, true);
      if (s.shape === 'trigger') label(ctx, 'trigger', s.x + s.w / 2, s.y + s.h + 7);
      break;
    }
    case 'hat4': {
      const dir = v.controls?.hats?.[s.hat] || 'center';
      ctx.fillStyle = METAL; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      for (const [d, [dx, dy, arrow]] of Object.entries({ up: [0, -1, '▲'], push: [1, 0, '▶'], down: [0, 1, '▼'], pull: [-1, 0, '◀'] })) {
        const x = s.x + dx * s.r * 0.6, y = s.y + dy * s.r * 0.6;
        ctx.fillStyle = dir === d ? LIT : '#5c6670'; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
        label(ctx, arrow, x, y, dir === d ? '#000' : '#e6edf3', 8);
      }
      label(ctx, s.hat, s.x, s.y, '#10161d', 8, true);
      break;
    }
    case 'thumb': {
      ctx.fillStyle = on(s.n) ? LIT : IDLE; ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(s.x + (v.values?.Rx ?? 0) * s.r * 0.7, s.y + (v.values?.Ry ?? 0) * s.r * 0.7, 5, 0, Math.PI * 2); ctx.fill();
      label(ctx, 'thumb stick', s.x, s.y + s.r + 8);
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
      label(ctx, 'MODE', s.x + s.r + 22, s.y + 10);
      break;
    }
    case 'lock': {
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y + s.h / 2 - 4, s.w, 8, 4); ctx.fill();
      ctx.fillStyle = METAL; rr(ctx, s.x + s.w / 2 - 6, s.y, 12, s.h, 4); ctx.fill();
      label(ctx, 'lock (not read', s.x + s.w / 2, s.y + s.h + 9, MUTED, 9);
      label(ctx, 'by the computer)', s.x + s.w / 2, s.y + s.h + 20, MUTED, 9);
      break;
    }
    default:
  }
}

/** A dial: the base dials are round knobs; F and G are slanted, grooved wheels. Clockwise = clockwise on screen. */
function drawDial(ctx, v, s, pressed) {
  const val = v.values?.[s.axis] ?? 0, deg = dialAngle(val, s.upsideDown), rad = (deg * Math.PI) / 180;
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
    label(ctx, `${s.label} ${v.raw?.[s.axis] ?? '?'}`, s.x, s.y + s.r + 8);
    return;
  }
  // slanted wheel: a face ellipse and a grooved side band (below for F; above for G, which hangs upside down).
  // The turn and the press are shown apart: the pointer and the readout show the turn (as an offset from the resting
  // point when the dial springs back), the cap lights and "F pressed" appears while the dial is pressed.
  const dial = v.dials?.[s.label], turn = dial ? dial.value : val;
  const prad = (dialAngle(turn, s.upsideDown) * Math.PI) / 180;
  const band = 7, dir = s.upsideDown ? -1 : 1, bandY = s.y + dir * band;
  ctx.fillStyle = '#20252c'; ctx.beginPath(); ctx.ellipse(s.x, bandY, s.rx, s.ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(s.x - s.rx, Math.min(s.y, bandY), 2 * s.rx, band);
  ctx.strokeStyle = '#7d8790'; ctx.lineWidth = 1.2;
  for (let k = 0; k < 24; k++) {                              // grooves move with the pointer
    const phi = prad + (k * Math.PI) / 12, c = Math.cos(phi);
    if (s.upsideDown ? c <= 0.05 : c >= -0.05) continue;      // only the rim facing the pilot is visible
    const x = s.x + s.rx * Math.sin(phi), y = s.y - s.ry * c;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + dir * band); ctx.stroke();
  }
  ctx.fillStyle = pressed ? LIT : '#3d444d'; ctx.strokeStyle = pressed ? LIT : '#c9d1d9'; ctx.lineWidth = pressed ? 2.5 : 1.5;
  ctx.beginPath(); ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const moved = dial ? !dial.centered : turn > 0.02;
  ctx.strokeStyle = pressed ? '#000' : moved ? LIT : '#e6edf3'; ctx.lineWidth = 3;          // the pointer tick
  ctx.beginPath(); ctx.moveTo(s.x + Math.sin(prad) * s.rx * 0.35, s.y - Math.cos(prad) * s.ry * 0.35); ctx.lineTo(s.x + Math.sin(prad) * s.rx * 0.9, s.y - Math.cos(prad) * s.ry * 0.9); ctx.stroke();
  label(ctx, s.label, s.x, s.y, pressed ? '#000' : '#e6edf3', 9, true);
  // a small clockwise arrow and the readout beside the wheel (right of F, left of G)
  const side = s.upsideDown ? -1 : 1, ax = s.x + side * (s.rx + 11);
  ctx.strokeStyle = MUTED; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ax, s.y, 6, -Math.PI * 0.8, Math.PI * 0.5); ctx.stroke();
  ctx.fillStyle = MUTED; ctx.beginPath(); ctx.moveTo(ax - 3, s.y + 8); ctx.lineTo(ax + 3, s.y + 3); ctx.lineTo(ax + 3, s.y + 10); ctx.closePath(); ctx.fill();
  const tx = ax + side * 10, raw = dial?.raw ?? v.raw?.[s.axis];
  ctx.textAlign = s.upsideDown ? 'right' : 'left';
  if (pressed) { ctx.font = 'bold 10px system-ui, sans-serif'; ctx.fillStyle = LIT; ctx.fillText(`${s.label} pressed`, tx, s.y - 14); }
  ctx.font = 'bold 10px system-ui, sans-serif'; ctx.fillStyle = '#e6edf3'; ctx.fillText(dial ? dial.line1 : `${s.label}: ${raw ?? '?'}`, tx, s.y - 2);
  ctx.font = '9px system-ui, sans-serif'; ctx.fillStyle = MUTED; ctx.fillText(dial?.line2 || '', tx, s.y + 9);
  ctx.font = '8px system-ui, sans-serif'; ctx.fillText(`raw ${raw ?? '?'}${dial?.springs ? ` · rest ${dial.rest}` : ''}`, tx, s.y + (dial?.line2 ? 19 : 9));
  ctx.textAlign = 'left';
}

const pct = (v) => `${Math.round((v || 0) * 100)}%`;
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
