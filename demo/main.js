// main.js - the demo page: live, clickable pictures of the throttle and the stick, the raw bytes (with the bytes and
// bits that changed), numbered button chips, a log, "What the device says", Copy report, Label buttons, calibration,
// and a 3D airplane flown by the set: stick X = ailerons, Y = elevator, twist = rudder, throttle = engine.
//
//   index.html                 pretend stick and throttle you can drag and click; Connect for real ones (Chrome / Edge)
//   index.html?mock=1          pretend devices behind the Connect button too (the real-device code path)
//     &yoke=1                  ... plus a remembered yoke from "another AvioWeave page" and the throttle's settings
//                              interface, both of which must be left alone
//     &wrong=1                 ... and the first Connect hands over the yoke (tests the wrong-device message)
//   index.html?flat=1          acts as if the browser had no WebGL
// The pretend devices are mock HID devices (src/mock.js) carrying a description, so every click goes through the
// same parsing as a real device.
import { Hotas, createMockHotas, createCalibration, buildReportText, axisPosition, rawForPosition, THROTTLE_CAL_STEPS, THROTTLE_CENTERED, VERSION } from '../src/index.js';
import { createAirplane, fromHotas, step, partItems, statusText } from './airplane.js';
import { drawStick, hitStick, STICK_W, STICK_H } from './stick-picture.js';
import { drawThrottle, hitThrottle, leverFromDrag, throttleReadout, THROTTLE_W, THROTTLE_H } from './throttle-picture.js';
import { createView3d } from './scene3d.js';
import { createControls, BINDINGS } from './bindings.js';
import { bytesHtml, changeLine, makeChips, updateChips } from './raw-view.js';
import { loadLabels, saveLabels, renderButtonTable } from './labels.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const YOKE = { productName: 'Pretend yoke', vendorId: 0x294b, productId: 0x1900 };
const bus = params.has('mock') ? createMockHotas({ others: params.has('yoke') || params.has('wrong') ? [YOKE] : [] }) : null;
if (bus && params.has('yoke')) { bus.grant(bus.others[0]); bus.grant(bus.throttleSettings); }
if (bus && params.has('wrong')) bus.pickOnly = bus.others[0];
const labels = { stick: loadLabels('stick'), throttle: loadLabels('throttle') };
const settings = { significantPercent: 1, linkLevers: false };
const partOptions = (part) => ({ labels: labels[part], significantPercent: settings.significantPercent, linkLevers: settings.linkLevers });
// real devices keep the glitch filter (a button change must last 20 ms); pretend devices answer clicks at once
const hotas = new Hotas(bus ? { hid: bus.hid, gamepads: bus.gamepads, settleMs: 0, stick: partOptions('stick'), throttle: partOptions('throttle') } : { stick: partOptions('stick'), throttle: partOptions('throttle') });
const support = Hotas.support();
const pretendBus = createMockHotas({ throttleSettings: false });
const pretendHotas = new Hotas({ hid: pretendBus.hid, gamepads: null, settleMs: 0, stick: partOptions('stick'), throttle: partOptions('throttle') });
const pretend = { stick: null, throttle: null };
const plane = createAirplane();
// what the buttons do (demo/bindings.js): look around, push-to-talk with the pinky switch as the arm, trim, lights
const controls = createControls({ requireArm: true });
plane.systems = controls.systems; plane.trim = controls.trim;
const started = performance.now();

// ---------------------------------------------------------------- log (newest first on screen, oldest first in the report)
const logLines = [];
function log(text) {
  const t = ((performance.now() - started) / 1000).toFixed(2).padStart(7);
  logLines.push(`${t} s  ${text}`);
  if (logLines.length > 400) logLines.shift();
  const li = document.createElement('li'); li.textContent = logLines.at(-1);
  const ul = $('log'); ul.prepend(li);
  while (ul.children.length > 150) ul.lastChild.remove();
}

// ---------------------------------------------------------------- raw log: every report as it arrives (hex, report id, length)
// Identical reports in a row are counted on one line. "Copy raw log" copies it; Copy report carries the last lines.
const rawLog = [], RAW_MAX = 4000;
const rawLast = {};
function rawReport(p, d) {
  const who = nameOf(p), key = `${who} ${d.reportId} ${d.hex}`;
  if (rawLast[who]?.key === key) { rawLast[who].n++; rawLast[who].line.text = `${rawLast[who].line.base}  (x${rawLast[who].n})`; return; }
  const t = ((d.at - started) / 1000).toFixed(3).padStart(8);
  const base = `${t} s  ${who.padEnd(16)} id ${d.reportId}  ${String(d.length).padStart(2)} B  ${d.hex}${d.verdict === 'ok' || d.verdict === 'repeat' ? '' : `  <- ${d.verdict}`}`;
  const line = { base, text: base };
  rawLog.push(line); rawLast[who] = { key, n: 1, line };
  if (rawLog.length > RAW_MAX) rawLog.shift();
}
const rawText = (n = RAW_MAX) => rawLog.slice(-n).map((l) => l.text).join('\n');

// ---------------------------------------------------------------- parts
const realParts = () => hotas.parts.filter((p) => !p.closed);
const active = () => ({ stick: hotas.stick || pretend.stick, throttle: hotas.throttle || pretend.throttle });
const allParts = () => [pretend.stick, pretend.throttle, ...realParts()].filter(Boolean);
const mockFor = (p) => p?.hidDevice && [...pretendBus.devices, ...(bus?.devices || [])].find((m) => m.hidDevice === p.hidDevice);
const nameOf = (p) => (p === pretend.stick || p === pretend.throttle ? `pretend ${p.part}` : p.id);

function wire(p) {
  p.significantPercent = settings.significantPercent;
  if (p.part === 'throttle') {
    p.linkLevers = settings.linkLevers;
    p.setDial('Z', { springs: $('springF').checked }); p.setDial('Rz', { springs: $('springG').checked });
  }
  p.addEventListener('mode', (e) => log(`${nameOf(p)}: MODE knob ${e.detail.position ?? 'between positions'}`));
  p.addEventListener('slide', (e) => log(`${nameOf(p)}: SLD switch ${e.detail.side}`));
  p.addEventListener('button', (e) => {
    const d = e.detail;
    log(`${nameOf(p)}: ${p.buttonName(d.number)} ${d.pressed ? 'pressed ' : 'released'} (${d.bits})`);
    if (p === active()[p.part]) for (const line of controls.button(p.part, d.number, d.pressed, performance.now())) log(`  -> ${line}`);
    if (d.pressed && labeling) startLabel(p, d.number);
  });
  p.addEventListener('hat', (e) => {
    log(`${nameOf(p)}: ${e.detail.hat.toLowerCase()} ${e.detail.direction}`);
    if (p === active()[p.part]) controls.hat(p.part, e.detail.hat, e.detail.direction);
  });
  p.addEventListener('axis', (e) => { if ($('logAxes').checked) log(`${nameOf(p)}: ${e.detail.name || e.detail.axis} ${e.detail.value.toFixed(3)} (raw ${e.detail.axis} ${e.detail.raw})`); });
  p.addEventListener('log', (e) => log(`${nameOf(p)}: ${e.detail.message}`));
  p.addEventListener('report', (e) => rawReport(p, e.detail));
}

hotas.addEventListener('connect', (e) => {
  const p = e.detail.part;
  wire(p);
  log(`${p.id} connected (${p.source === 'hid' ? `WebHID, ${p.hidDevice.productName || 'no name'}` : 'game controller'})`);
  if (p.layoutCheck) log(`${p.id}: ${p.layoutCheck.message}`);
  if (p.missingButtons?.length) log(`${p.id}: this path can't see buttons ${p.missingButtons.join(', ')}`);
  partsChanged();
});
hotas.addEventListener('disconnect', (e) => { log(`${e.detail.part.id} disconnected`); partsChanged(); });
hotas.addEventListener('error', (e) => log(`⚠ ${e.detail.message}`));
hotas.addEventListener('wrongdevice', (e) => { if (e.detail.remembered) log(`ignored ${e.detail.hidDevice?.productName || 'a device'}: not the stick or throttle controls; left alone for the page that uses it`); });

let chips = { stick: {}, throttle: {} }, chipParts = { stick: null, throttle: null };
function partsChanged() {
  const a = active();
  for (const k of ['stick', 'throttle']) {
    if (chipParts[k] !== a[k]) { chipParts[k] = a[k]; chips[k] = makeChips($(k === 'stick' ? 'chipsStick' : 'chipsThrottle'), a[k]); }
  }
  const box = $('partList'); box.textContent = '';
  for (const p of realParts()) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = `Forget ${p.id}`;
    b.onclick = () => p.forget().catch((err) => log(`⚠ ${err.message}`));
    box.append(b, ' ');
  }
  const word = (p) => (p === pretend[p.part] ? 'pretend' : p.source === 'hid' ? 'connected' : 'game controller');
  $('status').textContent = `Stick: ${word(a.stick)} · Throttle: ${word(a.throttle)}`;
  $('title').textContent = `${a.throttle === pretend.throttle ? 'Pretend throttle' : 'Throttle'} and ${a.stick === pretend.stick ? 'pretend stick' : 'stick'}`;
  $('subtitle').title = '';
  $('subtitle').textContent = mockFor(a.stick) || mockFor(a.throttle)
    ? 'drag the lever grips, the stick, the dials and thumb sticks; click buttons, hats, switches and the mode knob'
    : 'live from the devices: move anything and it lights up here';
  renderButtonTable($('buttonRows'), [a.stick, a.throttle], setLabel);
  drawSays();
}

function showWrong(err) { $('wrongDevice').hidden = !err; $('wrongText').textContent = err ? err.message : ''; }
$('connect').onclick = async () => {
  showWrong(null);
  try { await hotas.connect(); } catch (err) {
    if (err.name === 'WrongDeviceError') { showWrong(err); log(`⚠ ${err.message}`); if (bus) bus.pickOnly = null; }
    else if (err.name === 'NotFoundError') log('nothing picked'); else log(`⚠ ${err.message}`);
  }
};
$('pickAgain').onclick = () => $('connect').click();
$('useGamepad').onclick = () => {
  try { hotas.useGamepad(); log('watching game controllers: move the stick or press a button so the browser shows it'); } catch (err) { log(`⚠ ${err.message}`); }
};
$('forgetAll').onclick = async () => { await hotas.forgetAll(); hotas.stopGamepad(); log('forgot the stick and throttle (other devices are left alone)'); partsChanged(); };
if (!bus && !(support.hid && support.secure)) { $('connect').hidden = true; $('noHid').hidden = false; }

// ---------------------------------------------------------------- settings
$('threshold').onchange = (e) => { settings.significantPercent = Number(e.target.value); for (const p of allParts()) p.significantPercent = settings.significantPercent; log(`an axis now counts as moved at ${settings.significantPercent}% of its range`); };
for (const [id, axis] of [['springF', 'Z'], ['springG', 'Rz']]) $(id).onchange = (e) => {
  for (const p of allParts()) if (p.part === 'throttle') p.setDial(axis, { springs: e.target.checked });
  log(`dial ${axis === 'Z' ? 'F' : 'G'}: ${e.target.checked ? 'springs to center (shown as an offset from rest)' : 'stays where it is left (shown 0-100%)'}`);
};
$('linkLevers').onchange = (e) => { settings.linkLevers = e.target.checked; for (const p of allParts()) if (p.part === 'throttle') p.linkLevers = settings.linkLevers; log(settings.linkLevers ? 'levers linked: the left lever drives both' : 'levers separate'); };
$('camera').onchange = (e) => view3d?.setView(e.target.value);
$('teaching').onchange = (e) => view3d?.setTeaching(e.target.checked);
$('requireArm').onchange = (e) => { controls.requireArm = e.target.checked; log(`trigger: ${e.target.checked ? 'needs the pinky switch held (armed)' : 'always armed'}`); };
// the Legend's Controls table, from the bindings table
$('controlsTable').innerHTML = BINDINGS.map((b) => `<tr><td>${b.part}</td><td>${b.input}</td><td>${b.does}</td></tr>`).join('') + '<tr><td>stick</td><td>Witch hat (H1)</td><td>left free</td></tr>';
$('clearLog').onclick = () => { logLines.length = 0; $('log').textContent = ''; };
for (const t of document.querySelectorAll('.tab')) t.onclick = () => {
  for (const x of document.querySelectorAll('.tab')) x.classList.toggle('on', x === t);
  for (const p of document.querySelectorAll('.tabpanel')) p.hidden = p.id !== t.dataset.tab;
};

// ---------------------------------------------------------------- Label buttons
let labeling = false, labelTarget = null;
function setLabel(part, n, text) {
  for (const p of allParts()) if (p.part === part) p.setLabel(n, text);
  const t = String(text || '').trim();
  if (t) labels[part][n] = t; else delete labels[part][n];
  saveLabels(part, labels[part]);
  log(t ? `${part} button ${n} is now called "${t}"` : `${part} button ${n}: name removed`);
  renderButtonTable($('buttonRows'), [active().stick, active().throttle], setLabel);
}
function startLabel(p, n) {
  labelTarget = { part: p.part, n };
  $('labelText').textContent = `${p.buttonName(n).replace('button', `${p.part} button`)} (${p.buttonBits(n)}). Name it:`;
  const input = $('labelInput');
  input.hidden = false; $('labelSave').hidden = false;
  input.value = p.labels[n] || ''; input.placeholder = p.mapEntry(n) ? `known as: ${p.mapEntry(n).label}${p.hint(n) ? ` (${p.hint(n)})` : ''}` : 'your own name';
  input.focus();
}
function stopLabel() { labeling = false; labelTarget = null; $('labelBar').hidden = true; $('toolsRow').hidden = false; }
$('labelButtons').onclick = () => {
  labeling = true; labelTarget = null;
  $('toolsRow').hidden = true; $('labelBar').hidden = false;
  $('labelText').textContent = 'Press any button on the stick or the throttle.';
  $('labelInput').hidden = true; $('labelSave').hidden = true;
};
const saveLabel = () => { if (!labelTarget) return; setLabel(labelTarget.part, labelTarget.n, $('labelInput').value); $('labelText').textContent = 'Saved. Press the next button, or Done.'; $('labelInput').hidden = true; $('labelSave').hidden = true; labelTarget = null; };
$('labelSave').onclick = saveLabel;
$('labelInput').onkeydown = (e) => { if (e.key === 'Enter') saveLabel(); };
$('labelDone').onclick = stopLabel;

// ---------------------------------------------------------------- calibration (auto-advancing, src/calibration.js)
let cal = null, calPart = null;
function stopCal() { cal = null; calPart = null; $('calBar').hidden = true; $('toolsRow').hidden = false; }
function startCal(part) {
  calPart = active()[part];
  const ranges = Object.fromEntries(calPart.axisFields.map((f) => [f.name, [f.min, f.max]]));
  cal = part === 'stick' ? createCalibration({ ranges }) : createCalibration({ ranges, steps: THROTTLE_CAL_STEPS, centered: THROTTLE_CENTERED });
  $('toolsRow').hidden = true; $('calBar').hidden = false;
  log(`calibrating the ${nameOf(calPart)}: follow the steps; each moves on by itself`);
}
$('calibrate').onclick = () => startCal('stick');
$('calibrateThrottle').onclick = () => startCal('throttle');
$('calBack').onclick = () => cal?.back();
$('calSkip').onclick = () => cal?.skip();
$('calCancel').onclick = () => { cal?.cancel(); log('calibration cancelled: nothing changed'); stopCal(); };
function calFrame(now) {
  if (!cal) return;
  if (calPart.closed) { log(`calibration stopped: the ${calPart.part} went away`); stopCal(); return; }
  const st = cal.update(calPart.state.raw, now);
  if (st.done) {
    try {
      for (const [axis, c] of Object.entries(st.result)) calPart.setCalibration(axis, c);
      for (const [axis, d] of Object.entries(st.dials || {})) {
        if (!calPart.dialSettings?.[axis]) continue;
        calPart.setDial(axis, d);
        const box = $(axis === 'Z' ? 'springF' : 'springG'); if (box && d.springs != null) box.checked = d.springs;
        log(`dial ${axis === 'Z' ? 'F' : 'G'}: rests at ${d.rest ?? '?'}${d.springs == null ? '' : d.springs ? ', springs back to it' : ', stays where it is left'}`);
      }
      log(`calibrated: ${Object.entries(st.result).map(([a]) => { const c = calPart.calibration[a]; return `${a} ${c.min}..${c.center}..${c.max}${c.invert ? ' flipped' : ''}`; }).join(', ') || 'everything skipped'}`);
    } catch (err) { log(`⚠ calibration not applied (${err.message})`); }
    stopCal(); return;
  }
  $('calStep').textContent = `Step ${st.index + 1} of ${st.count}:`;
  $('calText').textContent = st.text;
  $('calHold').style.width = `${Math.round(st.holding * 100)}%`;
  $('calHint').textContent = st.hint;
  $('calBack').disabled = st.index === 0;
}

// ---------------------------------------------------------------- pictures: live, and clickable for pretend devices
const stickPic = $('stickPic'), stickCtx = stickPic.getContext('2d');
const throttlePic = $('throttlePic'), throttleCtx = throttlePic.getContext('2d');
function stickView(p) {
  const s = p.state, pos = (axis) => axisPosition(s.raw[axis], p.calibration[axis]);
  return { roll: pos(p.axisMap.roll), pitch: pos(p.axisMap.pitch), twist: pos(p.axisMap.twist), thumbX: pos(p.axisMap.thumbX), thumbY: pos(p.axisMap.thumbY),
    hat: s.hat, pressed: s.buttons, labels: p.labels, live: s.live };
}
function throttleView(p) {
  const s = p.state, values = {};
  for (const f of p.axisFields) values[f.name] = axisPosition(s.raw[f.name], p.calibration[f.name]);
  return { left: s.named.left, right: s.named.right, power: s.named.power, values, raw: s.raw, dials: s.dials, levers: s.levers, time: performance.now(), pressed: s.buttons, controls: s.controls, labels: p.labels,
    live: s.live, linked: p.linkLevers, missing: p.missingButtons };
}
const point = (canvas, e, W, H) => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
let gesture = null;
stickPic.addEventListener('pointerdown', (e) => {
  const p = active().stick, m = mockFor(p);
  if (!m) { log('this is a real stick: move the stick itself (the picture follows it)'); return; }
  const [x, y] = point(stickPic, e, STICK_W, STICK_H), hit = hitStick(x, y, stickView(p));
  stickPic.setPointerCapture(e.pointerId);
  if (!hit || hit.kind === 'grip') gesture = { kind: 'grip', m, x0: x, y0: y };
  else if (hit.kind === 'twist') gesture = { kind: 'twist', m, x0: x };
  else if (hit.kind === 'thumb') gesture = { kind: 'thumb', m, x0: x, y0: y, n: hit.n, moved: false };
  else if (hit.kind === 'button') { m.press(hit.n); gesture = { kind: 'button', m, n: hit.n }; }
  else if (hit.kind === 'hat') { m.hat(hit.direction); gesture = { kind: 'hat', m }; }
});
stickPic.addEventListener('pointermove', (e) => {
  if (!gesture || gesture.m.kind !== 'stick') return;
  const [x, y] = point(stickPic, e, STICK_W, STICK_H), g = gesture;
  if (g.kind === 'grip') { g.m.setUnit('X', (x - g.x0) / 130); g.m.setUnit('Y', (y - g.y0) / 110); }   // drag down = pull back
  else if (g.kind === 'twist') g.m.setUnit('Rz', (x - g.x0) / 70);
  else if (g.kind === 'thumb') { g.moved = g.moved || Math.hypot(x - g.x0, y - g.y0) > 4; g.m.setUnit('Rx', (x - g.x0) / 30); g.m.setUnit('Ry', (y - g.y0) / 30); }
});
throttlePic.addEventListener('pointerdown', (e) => {
  const p = active().throttle, m = mockFor(p);
  if (!m) { log('this is a real throttle: move the throttle itself (the picture follows it)'); return; }
  const [x, y] = point(throttlePic, e, THROTTLE_W, THROTTLE_H), v = throttleView(p), hit = hitThrottle(x, y, v);
  if (!hit) return;
  if (hit.kind === 'lock') { log('the lever lock is a mechanical part the computer can\'t read; "link levers" does the same in software'); return; }
  throttlePic.setPointerCapture(e.pointerId);
  if (hit.kind === 'grip') gesture = { kind: 'lever', m, lever: hit.lever, y0: y, pos0: v.levers[hit.lever].pos };
  else if (hit.kind === 'button' && hit.latch) {           // a toggle stays where it is flipped
    const pair = hit.n % 2 === 0 ? [hit.n, hit.n + 1] : [hit.n - 1, hit.n];
    for (const n of pair) if (n !== hit.n) m.release(n);
    m.press(hit.n);
  } else if (hit.kind === 'button') { m.press(hit.n); gesture = { kind: 'button', m, n: hit.n }; }
  else if (hit.kind === 'slide') m.slide(p.state.controls.slide === 'right' ? 'left' : 'right');
  else if (hit.kind === 'mode') { if (hit.position) m.mode(hit.position); }
  else if (hit.kind === 'dial') gesture = { kind: 'dial', m, part: p, axis: hit.axis, n: hit.n, x0: x, v0: v.values[hit.axis], moved: false };   // drag right = clockwise
  else if (hit.kind === 'thumb') gesture = { kind: 'tthumb', m, n: hit.n, x0: x, y0: y, moved: false };
});
throttlePic.addEventListener('pointermove', (e) => {
  const g = gesture;
  if (!g || g.m.kind !== 'throttle') return;
  const [x, y] = point(throttlePic, e, THROTTLE_W, THROTTLE_H);
  if (g.kind === 'lever') {
    const raw = rawForPosition(leverFromDrag(g.pos0, g.y0, y)), axis = g.lever === 'left' ? 'X' : 'Y';   // along the printed scale
    g.m.set(settings.linkLevers ? { X: raw, Y: raw } : { [axis]: raw });
  } else if (g.kind === 'dial') { g.moved = g.moved || Math.abs(x - g.x0) > 3; g.m.setUnit(g.axis, g.v0 + (x - g.x0) / 80, true); }
  else if (g.kind === 'tthumb') { g.moved = g.moved || Math.hypot(x - g.x0, y - g.y0) > 4; g.m.setUnit('Rx', (x - g.x0) / 30); g.m.setUnit('Ry', (y - g.y0) / 30); }
});
const endGesture = () => {
  const g = gesture; gesture = null;
  if (!g) return;
  if (g.kind === 'grip') g.m.set({ X: 32768, Y: 32768 });         // the stick centers itself when let go
  if (g.kind === 'twist') g.m.set({ Rz: 2048 });
  if (g.kind === 'thumb') { if (!g.moved && g.n) g.m.click(g.n); g.m.set({ Rx: 128, Ry: 128 }); }   // a click without dragging presses it in
  if (g.kind === 'tthumb') { if (!g.moved) g.m.click(g.n); g.m.set({ Rx: 127, Ry: 127 }); }
  if (g.kind === 'dial' && !g.moved && g.n) g.m.click(g.n);       // a click on dial F or G presses it
  const spring = g.kind === 'dial' && g.part.dialSettings?.[g.axis];
  if (spring && g.moved && spring.springs) g.m.set({ [g.axis]: spring.rest ?? 128 });   // a spring-back dial returns to rest
  if (g.kind === 'button') g.m.release(g.n);
  if (g.kind === 'hat') g.m.hat('center');
};
for (const c of [stickPic, throttlePic]) { c.addEventListener('pointerup', endGesture); c.addEventListener('pointercancel', endGesture); }

// ---------------------------------------------------------------- What the device says, Copy report
function saysText() {
  const p = active()[$('saysPart').value];
  const head = p === pretend[p.part] ? `(pretend ${p.part}: the real ${p.part}'s description)\n` : '';
  return head + (p.descriptorText || 'A game controller has no description (the Gamepad API path).');
}
function drawSays() { $('says').textContent = saysText(); }
$('saysPart').onchange = drawSays;
async function copy(text, btn, label) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  btn.textContent = ok ? 'Copied' : 'Copy failed (see console)';
  if (!ok) console.log(text);
  setTimeout(() => { btn.textContent = label; }, 1500);
}
function reportText() {
  const a = active();
  return buildReportText({ library: `AvioWeave HOTAS ${VERSION}`, support, page: `${location.origin}${location.pathname}`, log: logLines,
    parts: [{ part: a.stick, pretend: a.stick === pretend.stick }, { part: a.throttle, pretend: a.throttle === pretend.throttle }] })
    + `\n\nRaw reports, last 80 lines (time, part, report id, length, hex; "<-" = what the glitch filter did):\n${rawText(80)}\n`;
}
$('copyReport').onclick = () => { demo.lastReport = reportText(); copy(demo.lastReport, $('copyReport'), 'Copy report'); };
$('copySays').onclick = () => { demo.lastSays = saysText(); copy(demo.lastSays, $('copySays'), 'Copy'); };
$('copyRaw').onclick = () => {
  demo.lastRaw = `AvioWeave HOTAS ${VERSION} raw log: every report as it arrived (time, part, report id, length, hex bytes after the id).\n`
    + `"<- held back" = waiting 20 ms, "<- impossible" = both ends of a switch at once (ignored), "<- repeat" lines are counted (xN).\n${rawText()}\n`;
  copy(demo.lastRaw, $('copyRaw'), 'Copy raw log');
};

// ---------------------------------------------------------------- 3D, frame loop
const view3d = params.has('flat') ? null : createView3d($('plane3d'));
if (!view3d) { $('view3d').classList.add('flat'); $('plane3d').hidden = true; document.querySelector('.view3d .nogl').hidden = false; }
else { view3d.sync(plane); view3d.start(); }

let partsAt = 0;
function tick(dt, now = performance.now()) {
  const a = active();
  const s = a.stick.tick(now), t = a.throttle.tick(now);
  fromHotas(plane, s, t);
  controls.frame(dt);
  plane.trim = controls.trim;
  view3d?.setLook(controls.look);
  const radio = $('radio'); radio.textContent = controls.radio === 'TX' ? 'TX' : controls.radio === 'safe' ? 'safe' : controls.armed && controls.requireArm ? 'armed' : '';
  radio.className = `radio ${controls.radio}${controls.armed && controls.requireArm ? ' armed' : ''}`;
  plane.throttleKnown = a.throttle !== pretend.throttle;
  step(plane, dt);
  drawStick(stickCtx, stickView(a.stick));
  const tv = throttleView(a.throttle);
  drawThrottle(throttleCtx, tv);
  const ro = a.throttle ? throttleReadout(tv) : 'Levers: no throttle';
  if ($('leverReadout').textContent !== ro) $('leverReadout').textContent = ro;
  $('rawStick').innerHTML = bytesHtml(a.stick);
  $('changeStick').textContent = changeLine(a.stick);
  $('rawThrottle').innerHTML = bytesHtml(a.throttle);
  updateChips(chips.stick, a.stick); updateChips(chips.throttle, a.throttle);
  $('planeStatus').textContent = statusText(plane);
  if (now - partsAt > 250) { partsAt = now; $('partsList').innerHTML = partItems(plane).map(([n, st, w]) => `<li title="${w}"><b>${n}</b>: ${st}</li>`).join(''); }
}
let lastT = performance.now();
function frame() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  tick(dt, now); calFrame(now);
  requestAnimationFrame(frame);
}

const demo = {
  hotas, bus, pretendBus, pretend, plane, view3d, controls, log: logLines, rawLog, rawText, active, reportText, saysText, labels, lastReport: '', lastSays: '', version: VERSION,
  /** advance the pretend airplane and redraw (tests) */
  tick(dt = 0.1) { tick(dt); return plane; },
  get calibration() { return cal; },
  get labeling() { return labeling; },
};
window.demo = demo;

pretend.stick = await pretendHotas.connect();
pretend.throttle = await pretendHotas.connect();
wire(pretend.stick); wire(pretend.throttle);
pretendBus.stick.send(); pretendBus.throttle.send();      // a first report, so the pictures start live
partsChanged();
log(`AvioWeave HOTAS ${VERSION}: pretend stick and throttle ready${bus ? '; ?mock=1: Connect hands out pretend devices' : ''}`);
hotas.reconnect();
requestAnimationFrame(frame);
