// throttle-picture.js - a live, clickable drawing of the throttle, seen from the pilot's seat (not to scale), laid out
// like the real unit as its owner described it:
//   - LEFT LEVER: the silver wheel (rolls up 30 / down 31) on the handle's left-side corner, drawn edge-on; rocker K1
//     (up 28 / down 29) on the BACK of the handle, drawn dashed ("behind"); the mechanical lever lock at its lower
//     left (the computer can't read it).
//   - RIGHT LEVER, face toward the pilot: dials F and G as a pair hanging off the lever's right SIDE, drawn straight-on
//     in profile: F goes straight up, tapers in at 45 degrees to a flat top; G is its mirror image below (straight
//     down, in at 45 degrees, flat bottom) with nothing under it. Turning shows as the grooves scrolling sideways.
//     There is a gap between F and G, and the SLD slide switch sits in it, lined up with their left edge. The lower
//     right of the grip holds E (a parallelogram) above the thumb stick, with hats H3, then H4 below it, to the right
//     of E (left of G). Keeping that cluster low makes the grip thin. Trigger I behind the lever at the top left
//     (dashed), H at the top right.
//   - BASE, right side, top to bottom, alternating right / left: TGL4, TGL3, TGL2, TGL1 (two-way toggles), the dials
//     RTY3 and RTY4.
//   - BASE, bottom row, wider than the column above (it ends over half of SW5/6): the 3-position MODE switch
//     (positions stacked M1 top, M2, S1 bottom; the selected one lights green, as on the unit), then the toggles
//     SW1/SW2, SW3/SW4, SW5/SW6 (each one switch: the odd number at its top end, the even one at its bottom end),
//     with a metal guard bar on each side of every SW switch; each switch sits exactly halfway between its bars.
// No lights beside the switches: the real unit has none. Only short control labels: the lever marks and engine
// power are shown beside the drawing (throttleReadout()), never on it.
// Pure drawing + hit testing; every clickable area is an axis-aligned box (hitBoxes()), so hits match what is drawn
// and the tests can prove no two areas overlap.
import { SCALE_BACK, SCALE_END, EXTRA_LINES } from '../src/index.js';

export const THROTTLE_W = 444, THROTTLE_H = 480;   // thin grip (0.1.5): the base row still fits SW5/6's right guard bar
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
// MODE: a 3-position switch with its positions stacked, M1 at the top, M2 in the middle, S1 at the bottom
const MODE_STEP = 18;
const MODE_ANGLES = { M1: -1, M2: 0, S1: 1 };      // (kept name) each position's row: -1 top, 0 middle, 1 bottom
const PANEL = { x: 298, y: 10, w: 90, h: 322 };
const COL = { right: 364, left: 318 };
// the bottom row: MODE, then SW1/2, SW3/4, SW5/6 spread out; the column above ends over the middle of SW5/6. The SW
// switches sit on an even pitch with a guard bar halfway between neighbours, so each switch is centered between its bars.
const SW_PITCH = 104, SW_LAST = COL.right + 11;
const ROW = { y: 438, mode: 50, sw: [SW_LAST - 2 * SW_PITCH, SW_LAST - SW_PITCH, SW_LAST] };
// the right grip: thin, with F / G hanging off its right side and the E / thumb / H3 / H4 cluster at its lower right
const GRIP = { x: 140, w: 128 };
const DIAL_X = GRIP.x + GRIP.w + 2;          // F / G's middle, just past the grip's right edge
const DIAL_W = 40;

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
 * How far (px) dial F's or G's grooves have scrolled sideways for a value 0..1 (negative = left). F turned clockwise
 * (seen from above) moves its pilot-facing side to the left. G's grooves also move left as Rz rises: its owner turned
 * it by hand and the earlier opposite drawing looked backwards (confirmed by hand on a real throttle). `upsideDown`
 * is kept so a mount that does read the other way can be drawn with one change here.
 */
export const GROOVE_SIGN = { F: -1, G: -1 };
export function grooveShift(value, upsideDown = false) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (upsideDown ? GROOVE_SIGN.G : GROOVE_SIGN.F) * v * 64;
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
    { kind: 'grip', id: 'right lever', lever: 'right', ...R({ x: GRIP.x, y: SCALE.top - NOTCH.right }), w: GRIP.w, h: 230, notch: NOTCH.right },
    L({ kind: 'knob', id: 'knob', up: 30, down: 31, x: 22, y: 50, w: 22, h: 38 }),          // edge-on wheel, rolls up / down
    L({ kind: 'rocker', id: 'K1', label: 'K1', up: 28, down: 29, x: 74, y: 64, w: 18, h: 36, behind: true }),
    L({ kind: 'lock', id: 'lock', x: 22, y: 196, w: 36, h: 18 }),                             // lower left of the left lever
    R({ kind: 'button', id: 'I', n: 4, label: 'I', x: 150, y: 6, w: 28, h: 18, shape: 'trigger', behind: true }),   // behind the lever
    R({ kind: 'button', id: 'H', n: 5, label: 'H', x: GRIP.x + GRIP.w - 46, y: 6, w: 28, h: 18, shape: 'trigger' }),
    // F and G hang off the lever's right side with a gap between them; x, y = the middle of each profile
    R({ kind: 'dial', id: 'F', axis: 'Z', n: 2, label: 'F', x: DIAL_X, y: 64, w: DIAL_W, h: 24, profile: true }),
    R({ kind: 'dial', id: 'G', axis: 'Rz', n: 3, label: 'G', x: DIAL_X, y: 118, w: DIAL_W, h: 24, profile: true, upsideDown: true }),
    // SLD in the gap, halfway between F and G, its left end lined up with their left edge
    R({ kind: 'slide', id: 'SLD', n: 33, x: DIAL_X - DIAL_W / 2, y: 84, w: 36, h: 14 }),
    // the lower-right cluster: E above the thumb stick, H3 right of E, H4 below H3 (all left of G, nothing under G)
    R({ kind: 'button', id: 'E', n: 1, label: 'E', x: 152, y: 149, w: 52, h: 22, shape: 'parallelogram' }),
    R({ kind: 'thumb', id: 'thumb', n: 32, x: 178, y: 208, r: 17 }),
    R({ kind: 'hat4', id: 'H3', hat: 'H3', dirs: { up: 20, push: 21, down: 22, pull: 23 }, x: DIAL_X - DIAL_W / 2 - 24, y: 160, r: 20 }),
    R({ kind: 'hat4', id: 'H4', hat: 'H4', dirs: { up: 24, push: 25, down: 26, pull: 27 }, x: DIAL_X - DIAL_W / 2 - 24, y: 206, r: 20 }),
    ...panel,
    // the bottom row of the base, left to right: MODE, then the three SW toggles (momentary: they spring back)
    { kind: 'mode', id: 'MODE', x: ROW.mode, y: ROW.y, r: 18 },
    ...[['SW1/SW2', 6, 7, 'SW1', 'SW2'], ['SW3/SW4', 8, 9, 'SW3', 'SW4'], ['SW5/SW6', 10, 11, 'SW5', 'SW6']].map(([id, up, down, upLabel, downLabel], k) =>
      ({ kind: 'rocker', look: 'toggle', id, upLabel, downLabel, up, down, x: ROW.sw[k] - 10, y: ROW.y - 17, w: 20, h: 34 })),
  ];
}

/** The clickable box of a spot: { x, y, w, h }. Grips are the background, not boxes. */
function boxOf(s) {
  if (s.kind === 'dial') {
    if (s.small) return { x: s.x - s.r - 2, y: s.y - s.r - 2, w: 2 * s.r + 4, h: 2 * s.r + 4 };
    return { x: s.x - s.w / 2 - 2, y: s.y - s.h / 2 - 2, w: s.w + 4, h: s.h + 4 };
  }
  if (s.kind === 'hat4' || s.kind === 'thumb') return { x: s.x - s.r - 2, y: s.y - s.r - 2, w: 2 * s.r + 4, h: 2 * s.r + 4 };
  if (s.kind === 'mode') return { x: s.x - 9, y: s.y - MODE_STEP - 10, w: 18, h: 2 * MODE_STEP + 20 };
  return { x: s.x, y: s.y, w: s.w, h: s.h };
}
const modeLabelAt = (s, m) => ({ x: s.x - 24, y: s.y + MODE_ANGLES[m] * MODE_STEP });
/** Where the selected MODE position's stop sits on the switch (its green light). */
export const modeStopAt = (s, m) => ({ x: s.x, y: s.y + MODE_ANGLES[m] * MODE_STEP });
/** The guard bars' x positions: one each side of every SW switch (between two switches they share one), so every switch is centered between its two bars. */
export const GUARD_BARS = [ROW.sw[0] - SW_PITCH / 2, ...ROW.sw.map((x) => x + SW_PITCH / 2)];

/** The readout shown BESIDE the drawing (never on it): "Left: mark 13, 0% · Right: mark 13, 0% · Engine power 0%". */
export function throttleReadout(v = {}) {
  const one = (side) => { const l = v.levers?.[side]; return `${side === 'left' ? 'Left' : 'Right'}: ${!l ? '?' : l.pos > 100.5 ? 'extra' : `mark ${l.mark}`}${l ? `, ${pct(l.power)}` : ''}`; };
  return `${one('left')} · ${one('right')} · Engine power ${pct(v.power)}`;
}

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
      case 'mode': { const row = Math.max(-1, Math.min(1, Math.round((y - s.y) / MODE_STEP))); return { kind: 'mode', position: Object.keys(MODE_ANGLES).find((m) => MODE_ANGLES[m] === row) }; }   // the stop nearest the click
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
const LIT = '#ffd166', IDLE = '#22272e', METAL = '#9aa4ae', MUTED = '#8b949e', GREEN = '#3fb950';
const DRAW_ORDER = { dial: 2 };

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
  rr(ctx, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12); ctx.fill(); ctx.stroke();
  rr(ctx, 8, 322, THROTTLE_W - 16, 150, 14); ctx.fill(); ctx.stroke();
  // metal guard bars (they keep a hand from bumping the switches): one on each side of every SW switch
  for (const gx of GUARD_BARS) {
    const g = ctx.createLinearGradient(gx - 4, 0, gx + 4, 0);
    g.addColorStop(0, '#5d656e'); g.addColorStop(0.5, '#c9d1d9'); g.addColorStop(1, '#5d656e');
    ctx.fillStyle = g; rr(ctx, gx - 4, ROW.y - 28, 8, 56, 4); ctx.fill();
  }
  ctx.fillStyle = '#0b0f14'; rr(ctx, 60, 60, 12, 296, 6); ctx.fill(); rr(ctx, GRIP.x + GRIP.w / 2 - 6, 40, 12, 316, 6); ctx.fill();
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
  // no readout text on the drawing: the levers' marks and the engine power are shown beside it (throttleReadout())
  ctx.restore();
}

function drawGrip(ctx, s) {
  ctx.fillStyle = '#3a414b'; ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2;
  rr(ctx, s.x, s.y, s.w, s.h, 18); ctx.fill(); ctx.stroke();
  // the index notch: a small yellow triangle on the edge facing the scale, at the lever's mark
  const ny = s.y + s.notch, ex = s.lever === 'left' ? s.x + s.w : s.x, d = s.lever === 'left' ? 1 : -1;
  ctx.fillStyle = LIT; ctx.beginPath(); ctx.moveTo(ex - d, ny - 4); ctx.lineTo(ex + d * 5, ny); ctx.lineTo(ex - d, ny + 4); ctx.closePath(); ctx.fill();
}

/** A two-way toggle switch: a lever bat that sits up, down or in the middle; the pressed end lights. */
function drawToggle(ctx, s, up, down) {
  ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 4); ctx.fill();
  ctx.fillStyle = up ? LIT : '#444c56'; rr(ctx, s.x + 2, s.y + 2, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
  ctx.fillStyle = down ? LIT : '#444c56'; rr(ctx, s.x + 2, s.y + s.h / 2 + 1, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
  ctx.fillStyle = '#e6edf3'; rr(ctx, s.x + 5, up ? s.y + 4 : down ? s.y + s.h - 12 : s.y + s.h / 2 - 4, s.w - 10, 8, 3); ctx.fill();
}

function label(ctx, t, x, y, color = MUTED, size = 9, bold = false) {
  ctx.fillStyle = color; ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
}

function drawSpot(ctx, v, s, on) {
  switch (s.kind) {
    case 'toggle': {
      drawToggle(ctx, s, on(s.up), on(s.down));
      label(ctx, s.id, s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'rocker': {
      const up = on(s.up), down = on(s.down);
      if (s.look === 'toggle') {
        // SW1/SW2 ...: one momentary toggle, drawn like the TGL switches, the odd number at the top end
        drawToggle(ctx, s, up, down);
        label(ctx, s.upLabel, s.x + s.w / 2, s.y - 7, up ? LIT : MUTED);
        label(ctx, s.downLabel, s.x + s.w / 2, s.y + s.h + 8, down ? LIT : MUTED);
        break;
      }
      if (s.behind) ctx.setLineDash([3, 3]);
      ctx.strokeStyle = s.behind ? MUTED : '#c9d1d9'; ctx.lineWidth = 1.5;
      ctx.fillStyle = s.behind ? 'rgba(27,32,39,0.4)' : '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      // the rocker tips toward the pressed half: that half lights and looks pushed in
      ctx.fillStyle = up ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + 3, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      ctx.fillStyle = down ? LIT : s.behind ? 'rgba(68,76,86,0.5)' : '#444c56'; rr(ctx, s.x + 3, s.y + s.h / 2 + 1, s.w - 6, s.h / 2 - 4, 4); ctx.fill();
      label(ctx, s.label || s.id, s.x + s.w / 2, s.y + s.h + 8);
      break;
    }
    case 'knob': drawKnob(ctx, v, s, on(s.up), on(s.down)); break;
    case 'dial': drawDial(ctx, v, s, on(s.n)); break;
    case 'slide': {
      const right = v.controls?.slide === 'right';
      ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill();
      ctx.fillStyle = right ? LIT : METAL; rr(ctx, right ? s.x + s.w / 2 : s.x + 2, s.y + 2, s.w / 2 - 2, s.h - 4, 4); ctx.fill();
      label(ctx, 'SLD', s.x - 12, s.y + s.h / 2);            // to its left: the gap between F and G has no room below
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
      // a vertical slot with three stops; the lever sits at the selected one, which lights green (as on the unit)
      ctx.fillStyle = '#1b2027'; ctx.strokeStyle = '#59636f'; ctx.lineWidth = 1.5;
      rr(ctx, s.x - 7, s.y - MODE_STEP - 8, 14, 2 * MODE_STEP + 16, 7); ctx.fill(); ctx.stroke();
      for (const m of Object.keys(MODE_ANGLES)) {
        const p = modeLabelAt(s, m), q = modeStopAt(s, m);
        label(ctx, m, p.x, p.y, mode === m ? GREEN : MUTED, 10, mode === m);
        ctx.fillStyle = '#444c56'; ctx.beginPath(); ctx.arc(q.x, q.y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
      if (mode) {
        const q = modeStopAt(s, mode);
        const lx = q.x, ly = q.y;
        const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 7);
        glow.addColorStop(0, 'rgba(63,185,80,0.9)'); glow.addColorStop(1, 'rgba(63,185,80,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(lx, ly, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#7ee787'; ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, Math.PI * 2); ctx.fill();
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
  drawProfile(ctx, s, val, pressed);
}

/**
 * Dial F or G seen straight-on, in profile: F's body goes straight up from its mount, then tapers in at 45 degrees to
 * a flat top; G is the mirror image hanging below (straight down, in at 45 degrees, flat bottom). The lined grooves on
 * the straight part scroll sideways as the dial turns (grooveShift); one groove is lighter so the motion shows. The
 * body lights while pressed.
 */
function drawProfile(ctx, s, val, pressed) {
  const w = s.w, h = s.h, x0 = s.x - w / 2, taper = 10, straight = h - taper - 5, r = w / 2;   // straight part: 9 px
  const up = !s.upsideDown, base = up ? s.y + h / 2 : s.y - h / 2, dir = up ? -1 : 1;
  const yS = base + dir * straight, yEnd = base + dir * (straight + taper);
  // each dial's mount: a short stub on its base, facing the gap (where SLD sits)
  ctx.fillStyle = '#59636f'; rr(ctx, x0 - 4, up ? base : base - 4, w + 8, 4, 2); ctx.fill();
  const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);          // round body: dark edges, light middle
  g.addColorStop(0, '#4a525c'); g.addColorStop(0.45, pressed ? LIT : '#c3cad1'); g.addColorStop(1, '#4a525c');
  ctx.fillStyle = g; ctx.strokeStyle = pressed ? LIT : '#d0d7de'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x0, base); ctx.lineTo(x0, yS); ctx.lineTo(x0 + taper, yEnd); ctx.lineTo(x0 + w - taper, yEnd); ctx.lineTo(x0 + w, yS); ctx.lineTo(x0 + w, base); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // grooves on the straight part, spaced evenly round the wheel and projected; they scroll as it turns
  ctx.save(); ctx.beginPath(); ctx.rect(x0, Math.min(base, yS), w, straight); ctx.clip();
  const phase = grooveShift(val, s.upsideDown);
  for (let k = -14; k <= 14; k++) {
    const a = (k * 5 + phase) / r;
    if (Math.abs(a) >= Math.PI / 2) continue;
    const gx = s.x + Math.sin(a) * r, index = ((k % 8) + 8) % 8 === 0;
    ctx.strokeStyle = index ? '#f0f3f6' : 'rgba(30,35,42,0.7)'; ctx.lineWidth = index ? 1.6 : 1;
    ctx.beginPath(); ctx.moveTo(gx, Math.min(base, yS) + 1); ctx.lineTo(gx, Math.max(base, yS) - 1); ctx.stroke();
  }
  ctx.restore();
  label(ctx, s.label, s.x, (yS + yEnd) / 2, '#10161d', 9, true);
}

const pct = (v) => `${Math.round((v || 0) * 100)}%`;
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
