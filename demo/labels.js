// labels.js - "label it yourself": the button map isn't known, so the owner names the buttons. Names are kept in this
// browser (localStorage), one list per part, and given to every stick / throttle that connects.
//   Label buttons (tools row): press a button on the device, type what it is, Save. Done ends it.
//   Buttons tab: every button with its number, where it is in the report, your name (editable) and what it is known
//   as (the library's map), with what is still not confirmed.
const KEY = (part) => `avioweave-hotas:labels:${part}`;

export function loadLabels(part, store = globalThis.localStorage) {
  try { return JSON.parse(store?.getItem(KEY(part)) || '{}') || {}; } catch { return {}; }
}
export function saveLabels(part, labels, store = globalThis.localStorage) {
  try { store?.setItem(KEY(part), JSON.stringify(labels)); } catch { /* private mode: names last until reload */ }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Fill the Buttons tab table for the given parts; onChange(part, number, text) when a name is edited. */
export function renderButtonTable(tbody, parts, onChange) {
  tbody.innerHTML = parts.flatMap((p) => p.buttonNumbers.map((n) => `<tr><td>${p.part}</td><td>${n}</td><td>${esc(p.buttonBits(n))}</td>`
    + `<td><input type="text" maxlength="40" data-part="${p.part}" data-n="${n}" value="${esc(p.labels[n] || '')}" placeholder="name it"></td>`
    + `<td class="maybe">${esc((p.mapEntry(n)?.label || '') + (p.hint(n) ? ` (${p.hint(n)})` : ''))}</td></tr>`)).join('');
  for (const input of tbody.querySelectorAll('input')) {
    input.onchange = () => onChange(input.dataset.part, Number(input.dataset.n), input.value);
  }
}
