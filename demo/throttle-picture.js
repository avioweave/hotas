// throttle-picture.js - a live, clickable drawing of the throttle, seen from the pilot's seat, laid out like the real
// one (not to scale): the left lever and the right lever side by side (each grip slides up as its lever goes
// forward), the dials, hats and thumb stick on the right lever's grip, and on the base the four toggles (TGL), the six
// switches (SW), the two base dials (RTY3, RTY4) and the 3-position MODE knob. Every control lights while active.
// Where exactly E, I, H, K1, the left knob and the SLD switch sit on the left grip is drawn from memory of the
// layout, not measured. Pure drawing + hit testing.

export const THROTTLE_W = 440, THROTTLE_H = 400;
const TRAVEL = 40;                          // px a grip slides between idle (down) and full power (up)
const MODE_ANGLES = { M1: -50, M2: 0, S1: 50 };

/** Every spot, in canvas coordinates for the current lever positions (v.left / v.right = power 0..1). */
export function throttleSpots(v) {
  const offL = (1 - (v.left ?? 0)) * TRAVEL, offR = (1 - (v.right ?? 0)) * TRAVEL;
  const L = (x, y) => ({ x, y: y + offL }), R = (x, y) => ({ x, y: y + offR });
  return [
    { kind: 'grip', lever: 'left', ...L(30, 30), w: 120, h: 160 },
    { kind: 'grip', lever: 'right', ...R(162, 30), w: 160, h: 160 },
    { kind: 'pair', up: 30, down: 31, ...L(90, 54), w: 30, h: 34, label: 'knob', round: true },
    { kind: 'button', n: 1, ...L(56, 70), r: 11, label: 'E' },
    { kind: 'slide', n: 33, ...L(52, 108), w: 48, h: 16, label: 'SLD' },
    { kind: 'pair', up: 28, down: 29, ...L(120, 116), w: 18, h: 40, label: 'K1' },
    { kind: 'button', n: 4, ...L(50, 146), r: 11, label: 'I', rect: true },
    { kind: 'button', n: 5, ...L(84, 160), r: 11, label: 'H', rect: true },
    { kind: 'dial', axis: 'Z', n: 2, ...R(196, 62), r: 19, label: 'F' },
    { kind: 'dial', axis: 'Rz', n: 3, ...R(196, 150), r: 19, label: 'G' },
    { kind: 'hat4', hat: 'H3', dirs: { up: 20, push: 21, down: 22, pull: 23 }, ...R(250, 62), r: 21, label: 'H3' },
    { kind: 'hat4', hat: 'H4', dirs: { up: 24, push: 25, down: 26, pull: 27 }, ...R(250, 146), r: 21, label: 'H4' },
    { kind: 'thumb', n: 32, ...R(296, 104), r: 17 },
    ...[1, 2, 3, 4].map((k) => ({ kind: 'pair', up: 10 + k * 2, down: 11 + k * 2, x: 26 + (k - 1) * 40, y: 268, w: 20, h: 40, label: `TGL${k}`, toggle: true })),
    ...[1, 2, 3, 4, 5, 6].map((k) => ({ kind: 'button', n: 5 + k, x: 36 + (k - 1) * 36, y: 352, r: 12, label: `SW${k}` })),
    { kind: 'dial', axis: 'Dial', x: 252, y: 300, r: 18, label: 'RTY3' },
    { kind: 'dial', axis: 'Slider', x: 312, y: 300, r: 18, label: 'RTY4' },
    { kind: 'mode', x: 388, y: 318, r: 20 },
  ];
}

const inRect = (x, y, s) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;

/**
 * v = { left, right, power (0..1), values: { Z, Rz, Dial, Slider: 0..1, Rx, Ry: -1..1 }, pressed: Set, controls
 *       (throttleControls()), labels, live, pretend, linked, missing: [button numbers this path can't see] }
 */
export function drawThrottle(ctx, v) {
  const on = (n) => v.pressed?.has(n);
  ctx.save();
  ctx.clearRect(0, 0, THROTTLE_W, THROTTLE_H);
  ctx.fillStyle = '#10161d'; ctx.fillRect(0, 0, THROTTLE_W, THROTTLE_H);
  // base and lever slots
  ctx.fillStyle = '#2a3038'; rr(ctx, 8, 250, THROTTLE_W - 16, 142, 14); ctx.fill();
  ctx.strokeStyle = '#3c444e'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#0b0f14'; rr(ctx, 84, 40, 12, 214, 6); ctx.fill(); rr(ctx, 236, 40, 12, 214, 6); ctx.fill();
  const spots = throttleSpots(v);
  for (const s of spots) drawSpot(ctx, v, s, on);
  // readouts
  ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = '#c9d1d9'; ctx.textAlign = 'left';
  ctx.fillText(`left ${pct(v.left)}`, 336, 30); ctx.fillText(`right ${pct(v.right)}`, 336, 46);
  ctx.fillStyle = '#ffd166'; ctx.fillText(`power ${pct(v.power)}`, 336, 64);
  ctx.fillStyle = '#8b949e';
  if (v.linked) ctx.fillText('levers linked', 336, 80);
  ctx.fillText('drag a grip:', 336, 110); ctx.fillText('up = forward', 336, 125); ctx.fillText('= more power', 336, 140);
  if (!v.live) { ctx.fillStyle = '#ffd166'; ctx.fillText('move a lever', 336, 170); ctx.fillText('to begin', 336, 185); }
  if (v.missing?.length) { ctx.fillStyle = '#ff8a70'; ctx.fillText(`can't see ${v.missing.join(', ')}`, 336, 215); }
  ctx.restore();
}

function drawSpot(ctx, v, s, on) {
  const lit = '#ffd166', idle = '#22272e', text = (t, x, y, color = '#e6edf3', size = 10) => {
    ctx.fillStyle = color; ctx.font = `bold ${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t, x, y + 0.5); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  };
  if (s.kind === 'grip') {
    ctx.fillStyle = '#3a414b'; rr(ctx, s.x, s.y, s.w, s.h, 18); ctx.fill();
    ctx.strokeStyle = '#59636f'; ctx.lineWidth = 2; ctx.stroke();
    text(s.lever === 'left' ? 'left lever' : 'right lever', s.x + s.w / 2, s.y + s.h - 10, '#8b949e', 10);
  } else if (s.kind === 'button') {
    ctx.fillStyle = on(s.n) ? lit : s.label === 'E' ? '#8b949e' : idle; ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); if (s.rect) rr(ctx, s.x - s.r, s.y - s.r * 0.8, s.r * 2, s.r * 1.6, 4); else ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    text(s.label, s.x, s.y, on(s.n) || s.label === 'E' ? '#000' : '#e6edf3', s.label.length > 2 ? 8 : 10);
  } else if (s.kind === 'pair') {
    const top = on(s.up), bottom = on(s.down);
    ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, s.round ? s.w / 2 : 4); ctx.fill();
    ctx.fillStyle = top ? lit : s.round ? '#9aa4ae' : '#444c56'; rr(ctx, s.x + 2, s.y + 2, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
    ctx.fillStyle = bottom ? lit : s.round ? '#9aa4ae' : '#444c56'; rr(ctx, s.x + 2, s.y + s.h / 2 + 1, s.w - 4, s.h / 2 - 3, 3); ctx.fill();
    if (s.toggle) { ctx.fillStyle = '#e6edf3'; const ty = top ? s.y + 4 : bottom ? s.y + s.h - 12 : s.y + s.h / 2 - 4; rr(ctx, s.x + 5, ty, s.w - 10, 8, 3); ctx.fill(); }
    ctx.fillStyle = '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(s.label, s.x + s.w / 2, s.y + s.h + 11); ctx.textAlign = 'left';
  } else if (s.kind === 'slide') {
    const right = v.controls?.slide === 'right';
    ctx.fillStyle = '#1b2027'; rr(ctx, s.x, s.y, s.w, s.h, 6); ctx.fill();
    ctx.fillStyle = right ? lit : '#9aa4ae'; rr(ctx, right ? s.x + s.w / 2 : s.x + 2, s.y + 2, s.w / 2 - 2, s.h - 4, 4); ctx.fill();
    ctx.fillStyle = '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${s.label} ${right ? 'right' : 'left'}`, s.x + s.w / 2, s.y + s.h + 10); ctx.textAlign = 'left';
  } else if (s.kind === 'dial') {
    const val = v.values?.[s.axis] ?? 0, ang = (-135 + val * 270) * Math.PI / 180 - Math.PI / 2;
    ctx.fillStyle = s.n && on(s.n) ? lit : '#2d333b'; ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = val > 0.02 ? lit : '#e6edf3'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(ang) * (s.r - 3), s.y + Math.sin(ang) * (s.r - 3)); ctx.stroke();
    ctx.fillStyle = '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${s.label} ${Math.round(val * 100)}%`, s.x, s.y + s.r + 11); ctx.textAlign = 'left';
  } else if (s.kind === 'hat4') {
    const dir = v.controls?.hats?.[s.hat] || 'center';
    ctx.fillStyle = '#9aa4ae'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    const pos = { up: [0, -1, '▲'], push: [1, 0, '▶'], down: [0, 1, '▼'], pull: [-1, 0, '◀'] };
    for (const [d, [dx, dy, arrow]] of Object.entries(pos)) {
      const x = s.x + dx * s.r * 0.6, y = s.y + dy * s.r * 0.6;
      ctx.fillStyle = dir === d ? lit : '#5c6670'; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
      text(arrow, x, y, dir === d ? '#000' : '#e6edf3', 8);
    }
    text(s.label, s.x, s.y, '#10161d', 8);
  } else if (s.kind === 'thumb') {
    ctx.fillStyle = on(s.n) ? lit : idle; ctx.strokeStyle = '#8b949e'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#79c0ff'; ctx.beginPath(); ctx.arc(s.x + (v.values?.Rx ?? 0) * s.r * 0.7, s.y + (v.values?.Ry ?? 0) * s.r * 0.7, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('thumb', s.x, s.y + s.r + 10); ctx.textAlign = 'left';
  } else if (s.kind === 'mode') {
    const mode = v.controls?.mode;
    ctx.fillStyle = '#2d333b'; ctx.strokeStyle = '#c9d1d9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (const [m, deg] of Object.entries(MODE_ANGLES)) {
      const a = (deg - 90) * Math.PI / 180;
      text(m, s.x + Math.cos(a) * (s.r + 14), s.y + Math.sin(a) * (s.r + 14), mode === m ? lit : '#8b949e', 10);
    }
    if (mode) {
      const a = (MODE_ANGLES[mode] - 90) * Math.PI / 180;
      ctx.strokeStyle = lit; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(a) * (s.r - 3), s.y + Math.sin(a) * (s.r - 3)); ctx.stroke();
    }
    ctx.fillStyle = '#8b949e'; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('MODE', s.x, s.y + s.r + 12); ctx.textAlign = 'left';
  }
}

/**
 * What is at (x, y)? { kind: 'button', n } | { kind: 'slide' } | { kind: 'dial', axis, n } | { kind: 'thumb', n }
 * | { kind: 'mode', position } | { kind: 'grip', lever } | null. Hat directions and pairs come back as buttons.
 */
export function hitThrottle(x, y, v) {
  const spots = throttleSpots(v);
  for (const s of spots.filter((q) => q.kind !== 'grip')) {
    if (s.kind === 'mode') {
      for (const [m, deg] of Object.entries(MODE_ANGLES)) {
        const a = (deg - 90) * Math.PI / 180;
        if (Math.hypot(x - (s.x + Math.cos(a) * (s.r + 14)), y - (s.y + Math.sin(a) * (s.r + 14))) < 11) return { kind: 'mode', position: m };
      }
      if (Math.hypot(x - s.x, y - s.y) <= s.r) return { kind: 'mode', position: null };
      continue;
    }
    if (s.kind === 'pair' || s.kind === 'slide') {
      if (!inRect(x, y, s)) continue;
      if (s.kind === 'slide') return { kind: 'slide' };
      return { kind: 'button', n: y < s.y + s.h / 2 ? s.up : s.down, latch: !!s.toggle };
    }
    const d = Math.hypot(x - s.x, y - s.y);
    if (d > s.r + 2) continue;
    if (s.kind === 'button') return { kind: 'button', n: s.n };
    if (s.kind === 'dial') return { kind: 'dial', axis: s.axis, n: s.n || null };
    if (s.kind === 'thumb') return { kind: 'thumb', n: s.n };
    if (s.kind === 'hat4') {
      const ang = (Math.atan2(x - s.x, -(y - s.y)) * 180) / Math.PI;
      const dir = ['up', 'push', 'down', 'pull'][((Math.round(ang / 90) % 4) + 4) % 4];
      return { kind: 'button', n: s.dirs[dir] };
    }
  }
  for (const s of spots.filter((q) => q.kind === 'grip')) if (inRect(x, y, s)) return { kind: 'grip', lever: s.lever };
  return null;
}

/** The lever power for dragging a grip from (y0, power0) to y: up = forward = more. */
export const leverFromDrag = (power0, y0, y) => Math.max(0, Math.min(1, power0 + (y0 - y) / (TRAVEL * 2.5)));

const pct = (v) => `${Math.round((v || 0) * 100)}%`;
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
