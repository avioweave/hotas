// hotas-part.js - one part of the set (the stick or the throttle): its axes, hats and buttons, decoded by following
// the part's own description.
//
// You normally don't create these yourself: Hotas (hotas.js) finds the devices and hands you one HotasPart per
// part. A part gets input one of two ways, both turned into the same "frame" ({ raw, hats, buttons }):
//   - WebHID (the normal way): every report, decoded with the layout read from the device's description at open.
//   - Gamepad API (fallback): the browser's own view; the axis numbers are a guess (see gamepad.js).
//
// Events (every detail also has `part`):
//   'axis'    { axis: 'X' | 'Rz' | ..., name: 'roll' | 'twist' | 'power' | null, value, raw }
//             value -1..1 for centered axes (the stick), 0..1 for levers (the throttle)
//   'button'  { number, pressed, label, bits: 'byte 6 bit 4' }
//   'hat'     { hat: 'Hat', direction: 'up' | ... | 'center' }
//   'mode'    { position: 'M1' | 'M2' | 'S1' | null, previous }   throttle MODE knob
//   'slide'   { side: 'right' | 'left' }                          throttle SLD slide switch
// The throttle's named values also include `power` (0..1): the average of the two levers, or the left lever alone
// when linkLevers is on (both levers then count as the left one).
//   'input'   { state, bytes, changes, significant }   every report whose bytes differ from the last one
//   'change'  { changes: [...] }          the axis / button / hat events of one report together
//
// Jitter: a real stick's 16-bit X and Y (and 12-bit twist) wobble on their own, so reports stream in even when
// nobody touches it. Every report is decoded (state is always exact), but an 'axis' event only fires when that axis
// has moved at least `significantPercent` of its range (default 1%) from the value last sent; slow drift still
// counts once it adds up. Buttons and hats always count (see jitter.js). Smoothing (time constant in seconds, by
// raw axis; default 0.05 s on the stick's X, Y and Rz) is applied by tick(now), which the page calls every frame:
// part.smooth then holds the smoothed named values (roll, pitch, ...).
//   'disconnect', 'log' { message }
import { VENDOR_ID, PARTS, STICK_AXES, THROTTLE_AXES, STICK_BUTTON_HINTS, THROTTLE_BUTTON_BY_NUMBER, THROTTLE_DEFAULT_CALIBRATION, THROTTLE_CENTERED, toHex } from './protocol.js';
import { throttleControls } from './throttle-controls.js';
import { inputLayout, decodeReport, changedBits, changedText, fieldAt, undescribedBits, describeDevice } from './hid-layout.js';
import { stickCollections, throttleCollections, checkStickLayout, checkThrottleLayout } from './descriptors.js';
import { normCalibration, normalizeAxis } from './axes.js';
import { isSignificant, smoothToward, DEFAULT_SIGNIFICANT_PERCENT } from './jitter.js';

/** Default smoothing (seconds) by raw axis name: a little on the stick's jittery X, Y and twist. */
export const DEFAULT_SMOOTHING = { stick: { X: 0.05, Y: 0.05, Rz: 0.05 }, throttle: {} };

const HISTORY = 20;                        // raw reports kept for Copy report

export class HotasPart extends EventTarget {
  /**
   * @param {object} o { part: 'stick' | 'throttle', hidDevice (WebHID) or layout (Gamepad API), id, number,
   *   calibration: { X: { min, center, max, deadzone, invert }, ... } (by raw axis name),
   *   axes: { roll: 'X', ... } (which raw axis each named axis reads), labels: { 1: 'trigger', ... },
   *   significantPercent: how far (percent of the range) an axis must move to count (default 1),
   *   smoothing: { X: 0.05, ... } seconds by raw axis (default DEFAULT_SMOOTHING[part]),
   *   linkLevers: throttle only, true = the left lever drives both }
   */
  constructor(o = {}) {
    super();
    if (!PARTS[o.part]) throw new Error(`unknown part ${o.part} (use 'stick' or 'throttle')`);
    this.part = o.part;
    this.hidDevice = o.hidDevice || null;
    this.source = this.hidDevice ? 'hid' : 'gamepad';
    this.id = o.id || o.part;
    this.number = o.number || 1;
    this.axisMap = { ...(this.part === 'stick' ? STICK_AXES : THROTTLE_AXES), ...(o.axes || {}) };
    this.labels = { ...(o.labels || {}) };
    this.significantPercent = o.significantPercent ?? DEFAULT_SIGNIFICANT_PERCENT;
    this.smoothing = { ...DEFAULT_SMOOTHING[this.part], ...(o.smoothing || {}) };
    this.smooth = {};                      // smoothed named values, advanced by tick(now)
    this._smoothRaw = {};
    this._tickAt = null;
    this._link = !!o.linkLevers;
    this._calOptions = this.part === 'throttle' ? mergeCal(THROTTLE_DEFAULT_CALIBRATION, o.calibration) : (o.calibration || {});
    this.stats = { reports: 0, changed: 0, significant: 0 };
    this.history = [];
    this.missingButtons = [];              // button numbers this path can't see (Gamepad API: the throttle's 33-36)
    this.userData = {};
    this._lastBytes = null;
    this._reported = {};                   // raw axis value last counted as a move, by axis name
    if (o.layout) this._useLayout(o.layout, o.layoutNote || 'game controller: axis numbers not confirmed');
    else if (!this.hidDevice) this._useLayout(inputLayout(this.part === 'stick' ? stickCollections() : throttleCollections()), 'built in');
    this._onReport = (e) => this.handleReport(e.reportId, new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
  }

  /** Throttle: true = the left lever drives both (power = left lever). Applies at once. */
  get linkLevers() { return this._link; }
  set linkLevers(on) { this._link = !!on; if (this.state) this.state.named = this._named(this.state.values); }

  get connected() { return this.source === 'gamepad' ? !this.closed : !!this.hidDevice?.opened; }
  get name() { return this.part; }

  _emit(type, detail = {}) { const e = new Event(type); e.detail = { part: this, ...detail }; this.dispatchEvent(e); }
  log(message) { this._emit('log', { message }); }

  /** Set up decoding from a layout (inputLayout()); picks the report with the most axes as the main one. */
  _useLayout(layout, note) {
    this.layout = layout;
    this.layoutNote = note;
    let best = null;
    for (const [id, r] of layout) if (!best || r.fields.filter((f) => f.kind === 'axis').length > best.r.fields.filter((f) => f.kind === 'axis').length) best = { id, r };
    this.reportId = best ? best.id : 0;
    this.report = best ? best.r : { bits: 0, fields: [] };
    this.axisFields = this.report.fields.filter((f) => f.kind === 'axis');
    this.hatFields = this.report.fields.filter((f) => f.kind === 'hat');
    this.buttonNumbers = this.report.fields.filter((f) => f.kind === 'button').map((f) => f.number).sort((a, b) => a - b);
    this.reportBytes = Math.ceil(this.report.bits / 8);
    this.unknownBits = undescribedBits(this.report, this.reportBytes);
    this.calibration = {};
    for (const f of this.axisFields) this.calibration[f.name] = normCalibration(this._calOptions[f.name], [f.min, f.max], this._centered(f.name));
    this.state = this._blank();
  }

  /** Is this raw axis centered (-1..1)? The stick's are; on the throttle only the thumb stick. */
  _centered(axis) { return this.part === 'stick' || THROTTLE_CENTERED.includes(axis); }

  /** The named values from per-axis values: the axis map, plus the throttle's power. */
  _named(values) {
    const out = {};
    for (const [k, axis] of Object.entries(this.axisMap)) out[k] = values[axis] ?? 0;
    if (this.part === 'throttle') {
      if (this.linkLevers) out.right = out.left;
      out.power = Math.round(((out.left + out.right) / 2) * 10000) / 10000;
    }
    return out;
  }

  _blank() {
    return { raw: Object.fromEntries(this.axisFields.map((f) => [f.name, null])), values: Object.fromEntries(this.axisFields.map((f) => [f.name, this.part === 'stick' ? 0 : 0])),
      named: this._named({}), controls: this.part === 'throttle' ? throttleControls(new Set()) : null, hats: Object.fromEntries(this.hatFields.map((f) => [f.name, 'center'])), hat: 'center',
      buttons: new Set(), bytes: null, live: false };
  }

  async open() {
    if (!this.hidDevice) return this;
    const d = this.hidDevice;
    if (d.vendorId !== VENDOR_ID || d.productId !== PARTS[this.part].productId) throw new Error(`This is ${d.productName || 'another device'}, not the stick or throttle. Pick the stick or throttle.`);
    try { if (!d.opened) await d.open(); } catch (e) {
      throw new Error(`Could not open the ${this.part} (${e.message}). Quit any other program that uses it, unplug it, plug it back in and try again.`);
    }
    this.descriptorText = describeDevice(d);
    const have = (d.collections || []).length > 0;
    if (this.part === 'stick') {
      this.layoutCheck = have ? checkStickLayout(d.collections) : { ok: false, message: 'the browser gave no description; using the built-in stick layout' };
      this._useLayout(inputLayout(have ? d.collections : stickCollections()), have ? 'from the device' : 'built in');
    } else {
      this.layoutCheck = have ? checkThrottleLayout(d.collections) : { ok: false, message: 'the browser gave no description; using the built-in throttle layout' };
      this._useLayout(inputLayout(have ? d.collections : throttleCollections()), have ? 'from the device' : 'built in');
    }
    d.addEventListener('inputreport', this._onReport);
    this.log(`open: ${d.productName || this.part}; ${this.layoutCheck.message}`);
    return this;
  }

  /** "byte 6 bit 4" for a button number, or '' when the layout doesn't list it. */
  buttonBits(number) {
    const f = this.report.fields.find((x) => x.kind === 'button' && x.number === number);
    return f ? `byte ${f.offset >> 3} bit ${f.offset & 7}` : '';
  }
  /** "button 5" or "button 5 (my label)". Never a guessed name: hints are separate (hint()). */
  buttonName(number) {
    const name = this.labels[number] || (this.part === 'throttle' ? THROTTLE_BUTTON_BY_NUMBER[number]?.label : '');
    return name ? `button ${number} (${name})` : `button ${number}`;
  }
  /** The public spec-sheet hint for a stick button (NOT confirmed), or ''. */
  hint(number) { return this.part === 'stick' ? STICK_BUTTON_HINTS[number] || '' : ''; }
  setLabel(number, text) { const t = String(text || '').trim(); if (t) this.labels[number] = t; else delete this.labels[number]; }

  // ---------------------------------------------------------------- input
  /** A raw WebHID input report (report id + the bytes after it). */
  handleReport(reportId, bytes) {
    this.stats.reports++;
    if ((reportId || 0) !== this.reportId) { if (this.stats.reports < 50) this.log(`report id ${reportId} (${bytes.length} bytes) is not the controls report; ignored`); return; }
    const last = this.history[this.history.length - 1];
    if (this._lastBytes && sameBytes(this._lastBytes, bytes)) { if (last) last.repeats++; return; }
    const changes = changedBits(this.report, this._lastBytes, bytes);
    this._lastBytes = bytes.slice();
    const frame = decodeReport(this.layout, reportId, bytes);
    this.history.push({ at: Date.now(), reportId: reportId || 0, hex: toHex(bytes), repeats: 0, changed: changedText(changes) });
    if (this.history.length > HISTORY) this.history.shift();
    this.handleFrame(frame, bytes, changes);
  }

  /** A decoded frame { raw: { X, ... }, hats: { Hat }, buttons: Set } (from WebHID or the Gamepad API). */
  handleFrame(frame, bytes = null, bitChanges = []) {
    this.stats.changed++;
    const old = this.state;
    const s = this._blank();
    s.live = true; s.bytes = bytes ? bytes.slice() : null;
    for (const f of this.axisFields) {
      const raw = frame.raw[f.name];
      s.raw[f.name] = raw ?? null;
      s.values[f.name] = raw == null ? 0 : normalizeAxis(raw, this.calibration[f.name]);
    }
    s.named = this._named(s.values);
    for (const f of this.hatFields) s.hats[f.name] = frame.hats[f.name] || 'center';
    s.hat = s.hats.Hat || 'center';
    for (const n of frame.buttons) s.buttons.add(n);
    if (this.part === 'throttle') s.controls = throttleControls(s.buttons);
    this.state = s;

    const changes = [];
    const add = (type, detail) => { changes.push({ type, ...detail }); this._emit(type, detail); };
    const moved = new Set();
    for (const f of this.axisFields) {
      const raw = s.raw[f.name];
      if (raw == null || !isSignificant(this._reported[f.name], raw, f, this.significantPercent)) continue;
      this._reported[f.name] = raw;
      moved.add(f.name);
      add('axis', { axis: f.name, name: Object.keys(this.axisMap).find((k) => this.axisMap[k] === f.name) || null, value: s.values[f.name], raw });
    }
    for (const f of this.hatFields) if (s.hats[f.name] !== old.hats[f.name]) add('hat', { hat: f.name, direction: s.hats[f.name] });
    for (const n of this.buttonNumbers) {
      const was = old.buttons.has(n), is = s.buttons.has(n);
      if (was !== is) add('button', { number: n, pressed: is, label: this.labels[n] || '', bits: this.buttonBits(n) });
    }
    // the bits worth showing: buttons, hats and other bits always; an axis's bits only when it really moved
    const significant = changes.length > 0;
    if (significant) this.stats.significant++;
    const shown = bitChanges.filter((c) => { const f = this.report.fields.find((x) => x.kind === 'axis' && x.name === c.field); return !f || moved.has(f.name); });
    s.lastChanges = shown.length ? shown : (old.lastChanges || []);
    if (this.history.length && bytes) this.history[this.history.length - 1].significant = significant;
    if (s.controls && old.live !== false && s.controls.mode !== old.controls?.mode) add('mode', { position: s.controls.mode, previous: old.controls?.mode ?? null });
    if (s.controls && s.controls.slide !== old.controls?.slide) add('slide', { side: s.controls.slide });
    this._emit('input', { state: s, bytes, changes: shown, significant });
    if (changes.length) this._emit('change', { changes });
  }

  /**
   * Advance smoothing to time `now` (ms) and return the smoothed named values ({ roll, pitch, ... }). Call it every
   * animation frame, so the smoothed value settles even when the device stops sending.
   */
  tick(now) {
    const dt = this._tickAt == null ? 0 : (now - this._tickAt) / 1000;
    this._tickAt = now;
    for (const f of this.axisFields) {
      const raw = this.state.raw[f.name];
      if (raw == null) continue;
      const v = smoothToward(this._smoothRaw[f.name] ?? raw, raw, dt, this.smoothing[f.name] || 0);
      this._smoothRaw[f.name] = Math.abs(v - raw) < 0.5 ? raw : v;     // land exactly, not forever 0.9999
    }
    const values = {};
    for (const f of this.axisFields) { const r = this._smoothRaw[f.name]; values[f.name] = r == null ? 0 : normalizeAxis(r, this.calibration[f.name]); }
    this.smooth = this._named(values);
    return this.smooth;
  }

  // ---------------------------------------------------------------- setup
  /** Change one raw axis's calibration ({ min, center, max, deadzone, invert }; missing keys keep their value). */
  setCalibration(axis, c) {
    const f = this.axisFields.find((x) => x.name === axis);
    if (!f) throw new Error(`the ${this.part} has no axis ${axis} (it has ${this.axisFields.map((x) => x.name).join(', ') || 'none'})`);
    this.calibration[axis] = normCalibration({ ...this.calibration[axis], ...c }, [f.min, f.max], this.calibration[axis].centered);
    this._reported[axis] = null;
  }
  /** Back to the full range, half-way center, default dead zone. */
  resetCalibration(axis) { const f = this.axisFields.find((x) => x.name === axis); if (f) { this.calibration[axis] = normCalibration(this.part === 'throttle' ? THROTTLE_DEFAULT_CALIBRATION[axis] : {}, [f.min, f.max], this._centered(axis)); this._reported[axis] = null; } }
  /** Say which raw axis each named axis reads, e.g. { power: 'Z' }. */
  setAxes(map) { this.axisMap = { ...this.axisMap, ...map }; this._reported = {}; }
  /** The raw field (from the description) that holds bit `offset` of the report. */
  fieldAt(offset) { return fieldAt(this.report, offset); }

  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.hidDevice) {
      this.hidDevice.removeEventListener('inputreport', this._onReport);
      try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch { /* already gone */ }
    }
    this._emit('disconnect');
  }

  /** Close, and make the browser forget this part's permission (only ever this part's own interface). */
  async forget() {
    await this.close();
    const d = this.hidDevice;
    if (d && d.vendorId === VENDOR_ID && d.productId === PARTS[this.part].productId) await d.forget?.();
  }
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function mergeCal(defaults, given = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(defaults), ...Object.keys(given || {})])) out[k] = { ...(defaults[k] || {}), ...((given || {})[k] || {}) };
  return out;
}
