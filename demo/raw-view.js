// raw-view.js - the raw bytes line, the "last change" line and the numbered button chips. The bytes that changed in
// the last REAL change (a button, a hat, or an axis moving past the threshold; never jitter) are highlighted, and
// bits the description doesn't explain are underlined.
import { toHex, changedText } from '../src/index.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** HTML for a part's last bytes: one span per byte, hot when it changed last, underlined if it holds unknown bits. */
export function bytesHtml(part) {
  const s = part.state;
  if (part.source !== 'hid') return esc(`game controller: ${part.axisFields.map((f) => `${f.name} ${s.raw[f.name] ?? '?'}`).join(' ')} · ${part.stats.reports} changes`);
  if (!s.bytes) return '(no report yet: move something)';
  const hot = new Set((s.lastChanges || []).map((c) => c.byte));
  const unknown = new Set(part.unknownBits.map((b) => b >> 3));
  const cells = [...s.bytes].map((b, i) => {
    const cls = [hot.has(i) ? 'hot' : '', unknown.has(i) ? 'unk' : ''].filter(Boolean).join(' ');
    return `<span title="byte ${i}"${cls ? ` class="${cls}"` : ''}>${toHex([b])}</span>`;
  }).join(' ');
  return `${cells} <span class="count">· ${part.stats.reports} reports, ${part.stats.significant} real changes</span>`;
}

/** "Last change: button 5: byte 6 bit 4 -> 1" plus the bits nothing describes. */
export function changeLine(part) {
  const t = part.state.lastChanges?.length ? changedText(part.state.lastChanges) : 'none yet';
  const unk = part.unknownBits.length ? ` · not described: bits ${part.unknownBits.join(', ')}` : ' · every bit is described';
  return `Last change: ${t}${part.source === 'hid' ? unk : ''}`;
}

/** Make (or remake) the chips for a part's buttons; returns { number: element }. */
export function makeChips(box, part) {
  box.textContent = '';
  const out = {};
  for (const n of part.buttonNumbers) {
    const el = document.createElement('span');
    el.className = 'chip'; el.textContent = n;
    box.append(el);
    out[n] = el;
  }
  return out;
}

/** Light the chips of held buttons; outline the named ones; set each chip's tooltip. */
export function updateChips(chips, part) {
  for (const [n, el] of Object.entries(chips)) {
    const num = Number(n);
    el.classList.toggle('on', part.state.buttons.has(num));
    el.classList.toggle('named', !!part.labels[num]);
    el.title = `${part.buttonName(num)} · ${part.buttonBits(num)}${part.hint(num) ? ` · maybe: ${part.hint(num)}` : ''}`;
  }
}
