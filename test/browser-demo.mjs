// Browser test for the demo page (headless Chromium via Playwright), against the pretend devices.
//   python3 -m http.server 8765   (in another terminal)   then
//   NODE_PATH=<a node_modules with playwright> node test/browser-demo.mjs http://127.0.0.1:8765/ [shots-dir]
// Everything goes through the library like a real report would (mock HID device with a description -> bytes ->
// descriptor-driven decoding -> events -> pictures and 3D). Checks the pictures (drag and click), the 3D airplane's
// ailerons / elevator / rudder / propeller, jitter handling, raw bytes and changed bits, What the device says, Copy
// report, Label buttons, calibration, Teach, the shared-origin device rules, the Gamepad fallback, reconnecting, and
// that the page fits with no scrolling at 1440x760 and 1280x700 with nothing laid over the 3D view.
// require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = (process.argv[2] || 'http://127.0.0.1:8765/').replace(/\/?$/, '/');
const out = process.argv[3] || '.';
mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 760 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
const page = await ctx.newPage();
page.setDefaultTimeout(120000);
// stop the 3D view's own render loop (SwiftShader on a busy host starves the test); checks draw frames on demand
await page.addInitScript(() => {
  const t = setInterval(() => { if (window.demo?.view3d) { clearInterval(t); window.demo.view3d.stop(); window.demo.view3d.start = () => {}; } }, 10);
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const ready = () => page.waitForFunction(() => window.demo && window.demo.pretend.throttle && window.demo.log.length > 0);
const render = (n = 10) => page.evaluate((n) => { let s; for (let i = 0; i < n; i++) s = window.demo.view3d.render(0.12); return JSON.parse(JSON.stringify(s)); }, n);
const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
// redraw the 3D view first (a layout change clears its canvas, and its own loop is stopped in this test)
const shot = async (o) => { await page.evaluate(() => window.demo?.view3d?.render(0)).catch(() => {}); await page.screenshot(o); };
const named = () => page.evaluate(() => ({ ...window.demo.active().stick.state.named }));
const logText = () => page.evaluate(() => window.demo.log.join('\n'));
async function layoutCheck(label) {
  const r = await page.evaluate(() => {
    const doc = document.documentElement, box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const v3 = box('#plane3d'), over = [];
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) {
      const el = document.elementFromPoint(v3.left + v3.width * fx, v3.top + v3.height * fy);
      if (el && el.id !== 'plane3d') over.push(el.tagName + '#' + el.id);
    }
    return { sh: doc.scrollHeight, h: innerHeight, sw: doc.scrollWidth, w: innerWidth, dock: box('.dock').bottom, card: box('#devicesCard').bottom, v3w: v3.width, v3h: v3.height, stick: box('#stickPic').height, thr: box('#throttlePic').height, over };
  });
  check(`${label}: no page scrolling`, r.sh <= r.h && r.sw <= r.w, JSON.stringify({ sh: r.sh, h: r.h, sw: r.sw, w: r.w }));
  check(`${label}: dock and devices card end inside the window`, r.dock <= r.h && r.card <= r.h, `${Math.round(r.dock)} ${Math.round(r.card)}`);
  check(`${label}: 3D view and pictures are a useful size`, r.v3h >= 220 && r.v3w >= 400 && r.stick >= 200 && r.thr >= 200, `3D ${Math.round(r.v3w)}x${Math.round(r.v3h)}, stick ${Math.round(r.stick)}, throttle ${Math.round(r.thr)}`);
  check(`${label}: nothing laid over the 3D view`, r.over.length === 0, r.over.join(','));
}
// canvas point (logical) -> page point
async function canvasPoint(id, x, y) {
  const b = await page.locator('#' + id).boundingBox();
  const [W, H] = id === 'stickPic' ? [400, 400] : [440, 400];
  return [b.x + (x * b.width) / W, b.y + (y * b.height) / H];
}
async function gripSpot(gx, gy) {
  const p = await page.evaluate(async ([gx, gy]) => { const m = await import('./demo/stick-picture.js'); return m.gripPoint({ roll: 0, pitch: 0 }, gx, gy); }, [gx, gy]);
  return canvasPoint('stickPic', p.x, p.y);
}

// ---------------- pretend devices on load
await page.goto(base);
await ready();
check('3D view built (WebGL)', await page.evaluate(() => !!window.demo.view3d));
let s = await render();
check('realistic by default (sim mode)', s.mode === 'sim', s.mode);
check('pretend stick and throttle ready, read through the library', await page.evaluate(() => window.demo.active().stick.hidDevice.productName === 'Pretend stick' && window.demo.active().throttle.layoutCheck.message.includes('matches the known throttle layout')));
check('a newcomer sees what a HOTAS is', (await page.textContent('.intro')).includes('Mostly used for jets and spaceships'));
check('status names both parts', (await page.textContent('#status')) === 'Stick: pretend · Throttle: pretend');
await layoutCheck('1440x760');
await shot({ path: `${out}/1440-rest.png` });

// drag the grip on the picture: left and pushed forward
const [gx, gy] = await gripSpot(0, 60);
await page.mouse.move(gx, gy); await page.mouse.down();
await page.mouse.move(gx - 200, gy - 200, { steps: 6 });
await frame();
let n = await named();
check('drag the grip left and up: roll -1, pitch -1 (pushed forward)', n.roll === -1 && n.pitch === -1, JSON.stringify(n));
await page.evaluate(() => window.demo.tick(0.5));
s = await render(14);
check('3D ailerons follow the stick (roll left)', s.surfaceDeg.aileron < -15, JSON.stringify(s.surfaceDeg));
check('3D elevator follows (pushed = nose down)', s.surfaceDeg.elevator < -15, JSON.stringify(s.surfaceDeg));
await page.mouse.up(); await frame();
n = await named();
check('let go: the stick centers itself', n.roll === 0 && n.pitch === 0, JSON.stringify(n));
// the same position again through the pretend device, for the screenshot (holding the mouse can blank the capture)
await page.evaluate(() => window.demo.pretendBus.stick.set({ X: 0, Y: 0 }));
await page.evaluate(() => window.demo.tick(0.5));
await render(14);
await shot({ path: `${out}/1440-stick-dragged.png` });
await page.evaluate(() => window.demo.pretendBus.stick.set({ X: 32768, Y: 32768 }));

// twist and throttle through the pretend devices (throttle: forward = small raw number = full power)
await page.evaluate(() => window.demo.pretendBus.stick.set({ Rz: 4095 }));
await page.evaluate(() => window.demo.pretendBus.throttle.set({ X: 11, Y: 7 }));
for (let i = 0; i < 8; i++) await page.evaluate(() => window.demo.tick(0.25));
s = await render(14);
check('twist right -> rudder right', s.surfaceDeg.rudder > 20, JSON.stringify(s.surfaceDeg));
check('both levers at the forward stop (raw 11 / 7) -> full power, engine near full rpm', s.rpm > 2400 && await page.evaluate(() => window.demo.active().throttle.state.named.power === 1), s.rpm);
check('status line under the 3D view', (await page.textContent('#planeStatus')).includes('rudder +100%'));
await shot({ path: `${out}/1440-full-power.png` });
// drag the left grip down on the picture: left lever back to idle, the right one stays
{
  const [lx, ly] = await canvasPoint('throttlePic', 36, 182);
  await page.mouse.move(lx, ly); await page.mouse.down();
  await page.mouse.move(lx, ly + 160, { steps: 6 }); await page.mouse.up();
  const n2 = await page.evaluate(() => ({ ...window.demo.active().throttle.state.named }));
  check('drag the left grip back: left 0%, right still 100%, power 50%', n2.left === 0 && n2.right === 1 && n2.power === 0.5, JSON.stringify({ left: n2.left, right: n2.right, power: n2.power }));
}
await page.check('#linkLevers');
check('link levers: the left lever drives both', await page.evaluate(() => window.demo.active().throttle.state.named.power === 0));
await page.uncheck('#linkLevers');
await page.evaluate(() => window.demo.pretendBus.stick.set({ Rz: 2048 }));
// the throttle's controls on the picture: MODE knob, SLD switch, a toggle, the thumb-stick press, hat H3
{
  const spots = await page.evaluate(async () => { const m = await import('./demo/throttle-picture.js'); const v = { left: 0, right: 1 }; return m.throttleSpots(v); });
  const mode = spots.find((x) => x.kind === 'mode'), sld = spots.find((x) => x.kind === 'slide'), tgl = spots.find((x) => x.label === 'TGL2');
  const thumb = spots.find((x) => x.kind === 'thumb'), h3 = spots.find((x) => x.hat === 'H3');
  let [x, y] = await canvasPoint('throttlePic', mode.x + Math.cos((50 - 90) * Math.PI / 180) * (mode.r + 14), mode.y + Math.sin((50 - 90) * Math.PI / 180) * (mode.r + 14));
  await page.mouse.click(x, y);
  check('click S1 on the MODE knob: mode S1 (button 36 only)', await page.evaluate(() => { const t = window.demo.active().throttle.state; return t.controls.mode === 'S1' && t.buttons.has(36) && !t.buttons.has(34); }));
  [x, y] = await canvasPoint('throttlePic', sld.x + sld.w / 2, sld.y + sld.h / 2);
  await page.mouse.click(x, y);
  check('click SLD: the slide switch goes right (button 33 latched)', await page.evaluate(() => window.demo.active().throttle.state.controls.slide === 'right'));
  [x, y] = await canvasPoint('throttlePic', tgl.x + tgl.w / 2, tgl.y + tgl.h * 0.8);
  await page.mouse.click(x, y);
  check('click TGL2 down: it stays down (button 15)', await page.evaluate(() => window.demo.active().throttle.state.controls.toggles.TGL2 === 'down'));
  [x, y] = await canvasPoint('throttlePic', thumb.x, thumb.y);
  await page.mouse.click(x, y);
  [x, y] = await canvasPoint('throttlePic', h3.x, h3.y - 13);
  await page.mouse.move(x, y); await page.mouse.down(); await frame();
  check('hold hat H3 up: button 20, shown as H3 up', await page.evaluate(() => window.demo.active().throttle.state.controls.hats.H3 === 'up'));
  await shot({ path: `${out}/1440-throttle-controls.png` });
  await page.mouse.up();
  const tl = await logText();
  check('log names throttle buttons from the map', tl.includes('button 32 (thumb stick pressed down) pressed') && tl.includes('MODE knob S1') && tl.includes('SLD switch right') && tl.includes('button 20 (hat H3 up) pressed'), tl.split('\n').slice(-4).join(' | '));
}

// click buttons and the hat on the picture
await page.check('#logAxes');
const [bx, by] = await gripSpot(0, 220);
await page.mouse.click(bx, by);
await frame();
let log = await logText();
check('click button 2 on the picture: logged with its byte and bit', log.includes('pretend stick: button 2 pressed  (byte 6 bit 1)') && log.includes('button 2 released (byte 6 bit 1)'), log.split('\n').slice(-3).join(' | '));
check('the last change names the bit', (await page.textContent('#changeStick')).includes('button 2: byte 6 bit 1'));
check('the changed byte is highlighted', (await page.innerHTML('#rawStick')).includes('<span title="byte 6" class="hot">'));
const [hx, hy] = await gripSpot(0, 186 + 12);
await page.mouse.move(hx, hy); await page.mouse.down(); await frame();
check('press the hat up', await page.evaluate(() => window.demo.active().stick.state.hat === 'up'));
check('the hat is not a numbered button: no chip lights', await page.evaluate(() => document.querySelectorAll('#chipsStick .chip.on').length === 0));
await page.mouse.up();
await page.evaluate(() => window.demo.pretendBus.stick.press(17)); await frame();
check('chip 17 lit while held', await page.evaluate(() => document.querySelector('#chipsStick .chip:nth-child(17)').classList.contains('on')));
await page.evaluate(() => window.demo.pretendBus.stick.release(17));

// jitter: 300 noisy reports around center make no axis log lines; a button inside the noise still counts
const before = (await logText()).split('\n').length;
const jitter = await page.evaluate(() => {
  const m = window.demo.pretendBus.stick, p = window.demo.active().stick, sig0 = p.stats.significant;
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 300; i++) m.set({ X: 32768 + Math.round((rnd() * 2 - 1) * 30), Y: 32768 + Math.round((rnd() * 2 - 1) * 30), Rz: 2048 + Math.round((rnd() * 2 - 1) * 3) });
  return { significant: p.stats.significant - sig0, roll: p.state.named.roll };
});
await frame();
let after = (await logText()).split('\n');
check('jitter: no axis log lines, no real changes counted', after.length - before <= 2 && jitter.significant <= 1, JSON.stringify({ lines: after.length - before, ...jitter }));
await page.evaluate(() => { window.demo.pretendBus.stick.click(3); window.demo.pretendBus.stick.set({ X: 50000 }); });
log = await logText();
check('a button press and a real move still log', log.includes('button 3 pressed') && /roll 0\.\d+ \(raw X 50000\)/.test(log));
await page.evaluate(() => window.demo.pretendBus.stick.set({ X: 32768 }));
await page.uncheck('#logAxes');

// What the device says
await page.click('.tab[data-tab="saysTab"]');
let says = await page.textContent('#says');
check('What the device says: the stick in plain words', says.includes('byte 5 bits 4-7: 1 x 4 bits, Hat switch, values 1..8') && says.includes('bits 48-64: 17 x 1 bit, Button 1 to Button 17'));
await page.click('#copySays');
check('Copy (device says) copies that text', (await page.evaluate(() => window.demo.lastSays)).includes('Rz axis (rotation about Z; twist), values 0..4095'));
await page.selectOption('#saysPart', 'throttle');
says = await page.textContent('#says');
check('the throttle in plain words: Z Rx Rz Ry Slider Dial in that order', says.includes("(pretend throttle: the real throttle's description)") && says.includes('bytes 7-12: 6 x 8 bits, Z axis, Rx axis (rotation about X), Rz axis (rotation about Z; twist), Ry axis (rotation about Y), Slider, Dial') && says.includes('bits 20-55: 36 x 1 bit, Button 1 to Button 36'));
await layoutCheck('1440x760 device-says tab');
await shot({ path: `${out}/1440-device-says.png` });

// Label buttons
await page.click('#labelButtons');
check('label mode replaces the tools row', await page.isVisible('#labelBar') && !(await page.isVisible('#toolsRow')));
await page.evaluate(() => window.demo.pretendBus.stick.click(5));
await page.waitForSelector('#labelInput:not([hidden])');
check('label step shows the button and its bits, hint only as a placeholder', (await page.textContent('#labelText')) === 'stick button 5 (byte 6 bit 4). Name it:' && (await page.getAttribute('#labelInput', 'placeholder')).startsWith('maybe: pinkie'));
await page.fill('#labelInput', 'pinkie switch');
await page.click('#labelSave');
await render(1);
await shot({ path: `${out}/1440-label.png` });
await page.click('#labelDone');
check('label saved in this browser and shown', await page.evaluate(() => JSON.parse(localStorage.getItem('avioweave-hotas:labels:stick'))[5] === 'pinkie switch' && window.demo.active().stick.buttonName(5) === 'button 5 (pinkie switch)'));
await page.click('.tab[data-tab="buttonsTab"]');
check('Buttons tab lists every button with its bits, your name and the maybe', await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#buttonRows tr')];
  const r5 = rows.find((r) => r.cells[0].textContent === 'stick' && r.cells[1].textContent === '5');
  const t33 = rows.find((r) => r.cells[0].textContent === 'throttle' && r.cells[1].textContent === '33');
  return rows.length === 17 + 36 && r5.cells[2].textContent === 'byte 6 bit 4' && r5.querySelector('input').value === 'pinkie switch' && r5.cells[4].textContent.includes('maybe: pinkie') && t33.cells[4].textContent === 'SLD slide switch right (on)' && t33.cells[2].textContent === 'byte 6 bit 4';
}));
await shot({ path: `${out}/1440-buttons-tab.png` });
await page.click('.tab[data-tab="logTab"]');

// Copy report
await page.click('#copyReport');
const report = await page.evaluate(() => window.demo.lastReport);
for (const want of [`AvioWeave HOTAS ${await page.evaluate(() => window.demo.version)} report`, 'pretend stick (no real stick connected)', 'Ids: vendor 0738 product 2221', 'matches the known stick layout', 'Your button labels: 5 = pinkie switch', 'matches the known throttle layout', 'Levers: left ', 'Controls: mode S1, SLD right', 'Movement threshold: 1%', '[button 5: byte 6 bit 4 -> 1]']) check(`Copy report has "${want}"`, report.includes(want));
check('Copy report never mentions a serial number', !/serial/i.test(report));

// Calibration: eleven steps, each held 0.6 s, with the pretend stick; this one's push is the HIGH end
await page.click('#calibrate');
check('calibration replaces the tools row', await page.isVisible('#calBar'));
const steps = [{}, { X: 300 }, { X: 65300 }, { Y: 65400 }, { Y: 200 }, { Rz: 5 }, { Rz: 4090 }, { Rx: 3 }, { Rx: 250 }, { Ry: 2 }, { Ry: 253 }];
for (const [i, st] of steps.entries()) {
  if (i === 1) { await render(1); await shot({ path: `${out}/1440-calibration.png` }); }
  await page.evaluate((st) => window.demo.pretendBus.stick.set({ X: 32768, Y: 32768, Rz: 2048, Rx: 128, Ry: 128, ...st }), st);
  await page.waitForFunction((i) => !window.demo.calibration || window.demo.calibration.state.index > i, i, { timeout: 8000, polling: 50 }).catch(() => {});
}
await page.waitForFunction(() => !window.demo.calibration, null, { timeout: 5000 }).catch(() => {});
const calOut = await page.evaluate(() => JSON.parse(JSON.stringify(window.demo.active().stick.calibration)));
check('calibration finished by itself and applied ranges', calOut.X.min === 300 && calOut.X.max === 65300 && calOut.Rz.max === 4090, JSON.stringify(calOut.X));
check('direction learned: push was the high end -> Y flipped', calOut.Y.invert === true && calOut.X.invert === false);
await page.evaluate(() => { window.demo.pretendBus.stick.set({ Y: 200, X: 32768, Rz: 2048, Rx: 128, Ry: 128 }); });
check('after calibration, pulling (raw low on this stick) reads nose up', (await named()).pitch === 1);
await page.click('#calibrate');
await page.waitForFunction(() => window.demo.calibration?.state.hint, null, { timeout: 15000, polling: 200 });
check('10 s with no real movement: hint', (await page.textContent('#calHint')).includes('Nothing has moved for 10 seconds'));
await page.click('#calCancel');

// Throttle calibration: 17 auto-advancing steps (levers, dials, thumb stick, RTY3 / RTY4)
await page.click('#calibrateThrottle');
const tsteps = [{}, { X: 11 }, { X: 1023 }, { Y: 7 }, { Y: 1023 }, { Z: 255 }, { Z: 0 }, { Rz: 255 }, { Rz: 0 }, { Rx: 255 }, { Rx: 0 }, { Ry: 0 }, { Ry: 255 }, { Dial: 255 }, { Dial: 0 }, { Slider: 255 }, { Slider: 0 }];
for (const [i, st] of tsteps.entries()) {
  if (i === 1) { await render(1); await shot({ path: `${out}/1440-throttle-calibration.png` }); }
  await page.evaluate((st) => window.demo.pretendBus.throttle.set({ X: 1023, Y: 1023, Z: 0, Rz: 0, Rx: 127, Ry: 127, Dial: 0, Slider: 0, ...st }), st);
  await page.waitForFunction((i) => !window.demo.calibration || window.demo.calibration.state.index > i, i, { timeout: 8000, polling: 50 }).catch(() => {});
}
await page.waitForFunction(() => !window.demo.calibration, null, { timeout: 5000 }).catch(() => {});
const tcal = await page.evaluate(() => JSON.parse(JSON.stringify(window.demo.active().throttle.calibration)));
check('throttle calibration finished by itself: levers forward = full power', tcal.X.min === 11 && tcal.X.invert === true && tcal.Y.min === 7 && tcal.Y.invert === true && tcal.Rx.center === 127, JSON.stringify(tcal.X));

// 1280x700
await page.setViewportSize({ width: 1280, height: 700 });
await page.waitForTimeout(300);
await page.evaluate(() => window.demo.view3d.resize());
await render(2);
await layoutCheck('1280x700');
await shot({ path: `${out}/1280-pretend.png` });

// ---------------- ?mock=1: the real-device path
await page.setViewportSize({ width: 1440, height: 760 });
await page.goto(base + '?mock=1');
await ready();
await page.click('#connect');
await page.waitForFunction(() => window.demo.hotas.stick);
await page.click('#connect');
await page.waitForFunction(() => window.demo.hotas.throttle);
check('Connect twice: the stick, then the throttle', await page.evaluate(() => window.demo.active().stick === window.demo.hotas.stick && window.demo.active().throttle === window.demo.hotas.throttle));
check('the chooser filters: both ids, Joystick collection only', await page.evaluate(() => JSON.stringify(window.demo.bus.hid.lastFilters) === JSON.stringify([{ vendorId: 0x0738, productId: 0x2221, usagePage: 1, usage: 4 }, { vendorId: 0x0738, productId: 0xa221, usagePage: 1, usage: 4 }])));
check('status: both connected; the throttle layout matches', (await page.textContent('#status')) === 'Stick: connected · Throttle: connected' && (await logText()).includes('matches the known throttle layout'));
await page.evaluate(() => { window.demo.bus.stick.set({ X: 65535 }); window.demo.bus.throttle.set({ X: 0, Y: 0 }); });
for (let i = 0; i < 6; i++) await page.evaluate(() => window.demo.tick(0.25));
check('the connected stick flies the airplane', (await named()).roll === 1 && await page.evaluate(() => window.demo.plane.rpm > 2000));
await page.evaluate(() => window.demo.bus.stick.set({ X: 32768 })); await frame();
const [rx, ry] = await gripSpot(0, 220);
await page.mouse.click(rx, ry);
check('with ?mock=1 the picture drives the connected pretend stick through the library', (await logText()).includes('stick: button 2 pressed'));
await page.evaluate(() => window.demo.bus.stick.unplug()); await frame();
check('unplug -> back to the pretend stick', await page.evaluate(() => window.demo.active().stick === window.demo.pretend.stick));
await page.evaluate(() => window.demo.bus.stick.plugIn());
await page.waitForFunction(() => window.demo.hotas.stick);
check('plug back in -> reopened with no click', true);
await page.click('#forgetAll');
check('Forget all forgets our two devices', await page.evaluate(async () => (await window.demo.bus.hid.getDevices()).length === 0 && window.demo.bus.writes() === 0));

// ---------------- shared origin: a remembered yoke and the throttle's settings interface are left alone
await page.goto(base + '?mock=1&yoke=1');
await ready();
await page.waitForFunction(() => window.demo.log.join('\n').includes('ignored Pretend yoke'));
check('remembered yoke and settings interface ignored at load, never opened', await page.evaluate(() => window.demo.bus.others[0].counts.open === 0 && window.demo.bus.throttleSettings.counts.open === 0 && window.demo.hotas.parts.length === 0));
check('no wrong-device banner for remembered devices', !(await page.isVisible('#wrongDevice')));
await page.click('#forgetAll');
check('Forget all leaves them allowed (other pages use them)', await page.evaluate(async () => (await window.demo.bus.hid.getDevices()).map((d) => d.productName).sort().join() === 'Pretend throttle (settings interface),Pretend yoke' && window.demo.bus.others[0].counts.forget === 0));

// ---------------- a wrong device handed over by the chooser
await page.goto(base + '?mock=1&wrong=1');
await ready();
await page.click('#connect');
await page.waitForSelector('#wrongDevice:not([hidden])');
check('wrong device: plain message', (await page.textContent('#wrongText')) === 'This is Pretend yoke (294B:1900), not the stick or throttle. Pick the stick or throttle.');
check('wrong device: never opened or decoded', await page.evaluate(() => window.demo.bus.others[0].counts.open === 0 && window.demo.hotas.parts.length === 0));
await render(2);
await layoutCheck('1440x760 with the wrong-device message');
await shot({ path: `${out}/1440-wrong-device.png` });
await page.setViewportSize({ width: 1280, height: 700 });
await page.waitForTimeout(300);
await page.evaluate(() => window.demo.view3d.resize());
await render(2);
await layoutCheck('1280x700 with the wrong-device message');
await shot({ path: `${out}/1280-wrong-device.png` });
await page.click('#pickAgain');
await page.waitForFunction(() => window.demo.hotas.stick);
check('Pick again: then the stick opens', !(await page.isVisible('#wrongDevice')));
await page.setViewportSize({ width: 1440, height: 760 });

// ---------------- Gamepad fallback
await page.goto(base + '?mock=1');
await ready();
await page.evaluate(() => { const m = window.demo.bus.stick; m.set({ X: 0, Rz: 4095 }); });   // reveal it to the pretend Gamepad API
await page.click('#useGamepad');
await page.waitForFunction(() => window.demo.hotas.stick?.source === 'gamepad');
await page.waitForFunction(() => window.demo.active().stick.state.named.roll === -1);
check('Gamepad path: stick by its ids, axes by usage index', (await named()).twist === 1);
check('Gamepad path logged as not confirmed', (await logText()).includes('axis numbers not confirmed'));

// ---------------- flat mode, phone width
await page.goto(base + '?flat=1');
await page.waitForTimeout(800);
check('?flat=1: no 3D, a note instead', await page.isVisible('.nogl') && !(await page.isVisible('#plane3d')));
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base);
await page.waitForTimeout(1500);
check('phone width: no sideways scrolling', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot({ path: `${out}/phone.png`, fullPage: true });

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
