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
  const [W, H] = id === 'stickPic' ? [400, 400] : [500, 480];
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
check('the Legend is closed by default and explains the picture when opened', await page.evaluate(() => !document.getElementById('legend').open));
await page.click('#legend summary');
check('Legend: G turns the other way, I and K1 dashed, the lock is not read, pinky switch, unconfirmed stick items', await page.evaluate(() => {
  const t = document.querySelector('#legend .legendBox').innerText;
  return document.getElementById('legend').open && /both scroll the same way/.test(t) && /Dashed = behind/.test(t) && /lever lock\. The computer can't read it/.test(t) && /Pinky switch \(6\)/.test(t) && /Not yet confirmed/.test(t);
}));
await shot({ path: `${out}/1440-legend.png` });
await page.click('#legend summary');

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
  const [lx, ly] = await canvasPoint('throttlePic', 40, 180);
  await page.mouse.move(lx, ly); await page.mouse.down();
  await page.mouse.move(lx, ly + 160, { steps: 6 }); await page.mouse.up();
  const n2 = await page.evaluate(() => ({ ...window.demo.active().throttle.state.named }));
  check('drag the left grip back: left 0%, right still 100%, power 50%', n2.left === 0 && n2.right === 1 && n2.power === 0.5, JSON.stringify({ left: n2.left, right: n2.right, power: n2.power }));
}
await page.check('#linkLevers');
check('link levers: the left lever drives both', await page.evaluate(() => window.demo.active().throttle.state.named.power === 0));
await page.uncheck('#linkLevers');
await page.evaluate(() => window.demo.pretendBus.stick.set({ Rz: 2048 }));
// the throttle's controls on the picture, by their hit boxes: MODE knob, SLD, a toggle, the rockers, the thumb-stick
// press, hat H3, dial F (drag right = clockwise), the lock
{
  const boxes = await page.evaluate(async () => { const m = await import('./demo/throttle-picture.js'); return m.hitBoxes(window.demo.active().throttle ? { left: window.demo.active().throttle.state.named.left, right: window.demo.active().throttle.state.named.right } : {}).map(({ spot, ...b }) => b); });
  const box = (id) => boxes.find((b) => b.id === id);
  const at = async (id, fx = 0.5, fy = 0.5) => { const b = box(id); return canvasPoint('throttlePic', b.x + b.w * fx, b.y + b.h * fy); };
  let [x, y] = await at('MODE S1');
  await page.mouse.click(x, y);
  check('click S1 on the MODE knob: mode S1 (button 36 only)', await page.evaluate(() => { const t = window.demo.active().throttle.state; return t.controls.mode === 'S1' && t.buttons.has(36) && !t.buttons.has(34); }));
  [x, y] = await at('SLD');
  await page.mouse.click(x, y);
  check('click SLD: the slide switch goes right (button 33 latched)', await page.evaluate(() => window.demo.active().throttle.state.controls.slide === 'right'));
  [x, y] = await at('TGL2', 0.5, 0.8);
  await page.mouse.click(x, y);
  check('click TGL2 down: it stays down (button 15)', await page.evaluate(() => window.demo.active().throttle.state.controls.toggles.TGL2 === 'down'));
  for (const [id, up, down] of [['SW1/SW2', 6, 7], ['SW3/SW4', 8, 9], ['SW5/SW6', 10, 11]]) {
    for (const [fy, n] of [[0.25, up], [0.75, down]]) {
      [x, y] = await at(id, 0.5, fy);
      await page.mouse.move(x, y); await page.mouse.down(); await frame();
      const held = await page.evaluate(() => [...window.demo.active().throttle.state.buttons]);
      await page.mouse.up(); await frame();
      check(`rocker ${id} ${fy < 0.5 ? 'up' : 'down'}: button ${n} while held, released after`, held.includes(n) && !(await page.evaluate((n) => window.demo.active().throttle.state.buttons.has(n), n)));
    }
  }
  [x, y] = await at('thumb');
  await page.mouse.click(x, y);
  [x, y] = await at('H3', 0.5, 0.2);
  await page.mouse.move(x, y); await page.mouse.down(); await frame();
  check('hold hat H3 up: button 20, shown as H3 up', await page.evaluate(() => window.demo.active().throttle.state.controls.hats.H3 === 'up'));
  await page.mouse.up();
  [x, y] = await at('F');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y, { steps: 4 }); await page.mouse.up();
  check('drag dial F to the right: it turns clockwise (Z rises)', await page.evaluate(() => window.demo.active().throttle.state.raw.Z > 100));
  [x, y] = await at('lock');
  await page.mouse.click(x, y);
  const tl = await logText();
  check('log names throttle buttons from the map', tl.includes('button 32 (thumb stick pressed down) pressed') && tl.includes('MODE knob S1') && tl.includes('SLD switch right') && tl.includes('button 20 (hat H3 up) pressed') && tl.includes('button 7 (SW2) pressed'), tl.split('\n').slice(-4).join(' | '));
  check('clicking the lock explains it is not read by the computer', tl.includes("lever lock is a mechanical part the computer can't read"));
  check('link levers tooltip names the lock', (await page.getAttribute('label:has(#linkLevers)', 'title')).includes('lever lock'));
  await shot({ path: `${out}/1440-throttle-controls.png` });
}
// the printed scale: drive the pretend throttle to the back stop, mark 50 and the forward stop; the readout (state) and
// the drawn notch (canvas pixels) must sit beside the matching drawn mark, for both levers and with link levers on
{
  for (const [raw, pos, mark, power] of [[1023, 13, 13, 0], [679, 50, 50, 0.425], [11, 111, 100, 1]]) {
    for (const linked of [false, true]) {
      const r = await page.evaluate(async ({ raw, linked }) => {
        const t = window.demo.pretendBus.throttle, part = window.demo.active().throttle;
        document.getElementById('linkLevers').checked = linked; document.getElementById('linkLevers').dispatchEvent(new Event('change'));
        t.set(linked ? { X: raw, Y: 1023 } : { X: raw, Y: raw });
        window.demo.tick(0.05);
        await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        const m = await import('./demo/throttle-picture.js');
        const g = document.getElementById('throttlePic').getContext('2d');
        const yellow = (x, y) => { const d = g.getImageData(Math.round(x), Math.round(y), 1, 1).data; return d[0] > 200 && d[1] > 160 && d[2] < 140; };
        const grips = m.throttleSpots({ levers: part.state.levers }).filter((s) => s.kind === 'grip');
        const ys = Object.fromEntries(grips.map((s) => [s.lever, s.y + s.notch]));
        return { levers: part.state.levers, ys, want: m.scaleY(part.state.levers.left.pos),
          leftNotch: yellow(118.5, ys.left), rightNotch: yellow(137.5, ys.right), off: yellow(118.5, ys.left + 7) };
      }, { raw, linked });
      const L = r.levers.left, R = r.levers.right;
      check(`raw ${raw}${linked ? ' (link levers)' : ''}: mark ${mark}, power ${Math.round(power * 100)}%, both notches drawn at that mark`,
        Math.abs(L.mark - mark) <= 2 && Math.abs(L.power - power) < 0.02 && R.pos === L.pos && Math.abs(r.ys.left - r.want) < 1.5 && Math.abs(r.ys.right - r.want) < 1.5 && r.leftNotch && r.rightNotch && !r.off,
        JSON.stringify({ mark: L.mark, power: L.power, right: R.pos, ys: r.ys, want: r.want, px: [r.leftNotch, r.rightNotch, r.off] }));
    }
  }
  await page.evaluate(() => { const b = document.getElementById('linkLevers'); b.checked = false; b.dispatchEvent(new Event('change')); });
}
// the lever marks and engine power show beside the drawing (not on it)
await page.evaluate(() => window.demo.pretendBus.throttle.set({ X: 1023, Y: 1023 })); await frame();
check('lever readout beside the drawing: "Left: mark 13, 0% · Right: mark 13, 0% · Engine power 0%"', /^Left: mark 1[1-5], 0% · Right: mark 1[1-5], 0% · Engine power 0%$/.test(await page.textContent('#leverReadout')), await page.textContent('#leverReadout'));
// the left lever's wheel rolls while 30 / 31 is held (canvas pixels change between frames), and is still otherwise
{
  const sample = () => page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const m = await import('./demo/throttle-picture.js'), part = window.demo.active().throttle;
    const k = m.throttleSpots({ levers: part.state.levers }).find((x) => x.id === 'knob');
    return Array.from(document.getElementById('throttlePic').getContext('2d').getImageData(k.x, k.y - 4, k.w, k.h + 8).data).join(',');
  });
  await page.evaluate(() => window.demo.pretendBus.throttle.press(30));
  const a1 = await sample(); await page.waitForTimeout(60); const a2 = await sample();
  await page.evaluate(() => { window.demo.pretendBus.throttle.release(30); window.demo.pretendBus.throttle.press(31); });
  const b1 = await sample(); await page.waitForTimeout(60); const b2 = await sample();
  await page.evaluate(() => window.demo.pretendBus.throttle.release(31));
  const c1 = await sample(); await page.waitForTimeout(60); const c2 = await sample();
  check('the silver wheel rolls while 30 or 31 is held, and is still when released', a1 !== a2 && b1 !== b2 && c1 === c2);
  await page.evaluate(() => { window.demo.pretendBus.throttle.press(4); window.demo.pretendBus.throttle.press(5); });
  check('triggers I (4) and H (5) light', await page.evaluate(() => { const t = window.demo.active().throttle.state.buttons; return t.has(4) && t.has(5); }));
  await frame(); await page.locator('#throttlePic').screenshot({ path: `${out}/throttle-triggers.png` });
  await page.evaluate(() => { window.demo.pretendBus.throttle.release(4); window.demo.pretendBus.throttle.release(5); });
}
// the controls do things (demo/bindings.js): POV looks around, the pinky switch arms the trigger, switches latch
{
  await page.evaluate(() => window.demo.controls.reset());   // earlier checks clicked switches
  const st = () => page.evaluate(() => { const c = window.demo.controls; return { look: { ...c.look }, radio: c.radio, systems: { ...c.systems } }; });
  const cam0 = await page.evaluate(() => window.demo.view3d.camera.position.toArray());
  await page.evaluate(() => window.demo.pretendBus.stick.hat('right'));
  for (let i = 0; i < 5; i++) await page.evaluate(() => window.demo.tick(0.1));
  const held = await st(), cam1 = await page.evaluate(() => window.demo.view3d.camera.position.toArray());
  check('POV right: the view swings right while held (camera moves)', held.look.yaw > 30 && held.look.pitch === 0 && cam0.some((x, i) => Math.abs(x - cam1[i]) > 0.5));
  await page.evaluate(() => window.demo.view3d.render(0)); await page.locator('#plane3d').screenshot({ path: `${out}/look-right.png` });
  // in one go, so the page's own frames can't slip in between: let go, read, one frame, read
  const ease = await page.evaluate(() => { window.demo.pretendBus.stick.hat('center'); const a = window.demo.controls.look.yaw; window.demo.tick(0.1); return { a, b: window.demo.controls.look.yaw }; });
  for (let i = 0; i < 60; i++) await page.evaluate(() => window.demo.tick(0.1));
  const endLook = (await st()).look;
  check('POV centered: the view eases back to straight ahead', ease.a > 0 && ease.b > 0 && ease.b < ease.a && endLook.yaw === 0);   // the smooth ease itself is unit tested
  await page.evaluate(() => window.demo.pretendBus.stick.hat('up-left'));
  for (let i = 0; i < 5; i++) await page.evaluate(() => window.demo.tick(0.1));
  await page.evaluate(() => { window.demo.pretendBus.stick.hat('center'); window.demo.pretendBus.stick.press(4); });
  check('thumb stick press (4) recenters the view at once', JSON.stringify((await st()).look) === '{"yaw":0,"pitch":0}' && (await logText()).includes('view: straight ahead'));
  await page.evaluate(() => window.demo.pretendBus.stick.release(4));
  check('require pinky to arm: ticked by default', await page.isChecked('#requireArm'));
  await page.evaluate(() => window.demo.pretendBus.stick.press(1)); await page.evaluate(() => window.demo.tick(0.05));
  check('trigger without the pinky switch: safe, no TX', (await st()).radio === 'safe' && (await page.textContent('#radio')) === 'safe');
  await page.evaluate(() => { window.demo.pretendBus.stick.release(1); window.demo.pretendBus.stick.press(6); window.demo.pretendBus.stick.press(1); }); await page.evaluate(() => window.demo.tick(0.05));
  check('pinky switch held + trigger: TX, logged', (await st()).radio === 'TX' && (await page.textContent('#radio')) === 'TX' && (await logText()).includes('radio: TX (push-to-talk)'));
  await shot({ path: `${out}/1440-tx.png` });
  await page.evaluate(() => { window.demo.pretendBus.stick.release(1); window.demo.pretendBus.stick.release(6); });
  await page.uncheck('#requireArm');
  await page.evaluate(() => window.demo.pretendBus.stick.press(1)); await page.evaluate(() => window.demo.tick(0.05));
  check('arming off: the trigger alone transmits', (await st()).radio === 'TX');
  await page.evaluate(() => window.demo.pretendBus.stick.release(1)); await page.check('#requireArm');
  // switches latch: SW1 nav, SW5 landing, TGL1 bus 1; the hangar model's own light state follows; a lamp dot appears
  const press = (n) => page.evaluate(async (n) => { const t = window.demo.pretendBus.throttle; t.press(n); await new Promise((r) => setTimeout(r, 50)); t.release(n); await new Promise((r) => setTimeout(r, 50)); }, n);
  const lampPx = () => page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const m = await import('./demo/throttle-picture.js'), b = m.hitBoxes().find((x) => x.id === 'SW1/SW2');
    const d = document.getElementById('throttlePic').getContext('2d').getImageData(b.x + b.w + 1, b.y + 4, 6, 6).data;
    let g = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 150 && d[i] < 100) g++; return g;
  });
  const before3d = await render(3);
  const px0 = await lampPx();
  await press(6); await press(10); await page.evaluate(() => { window.demo.pretendBus.throttle.release(13); window.demo.pretendBus.throttle.press(12); });
  await page.evaluate(() => window.demo.tick(0.05));
  const after3d = await render(3), px1 = await lampPx(), on = await st();
  check('SW1 / SW5 / TGL1 latch on: nav, landing, bus 1, and the hangar model shows them', !before3d.lights.nav && !before3d.lights.landing && after3d.lights.nav && after3d.lights.landing && after3d.lit.landing && on.systems.avionicsBus1);
  check('no light dot beside SW1 (the real unit has none): the picture is unchanged there', px0 === 0 && px1 === 0);
  await page.locator('#plane3d').screenshot({ path: `${out}/lights-on.png` });
  await press(6);
  const off3d = await render(3);
  check('SW1 pressed again: nav lights off (in the model too)', !off3d.lights.nav && off3d.lights.landing && !(await st()).systems.nav);
  await press(10); await page.evaluate(() => { window.demo.pretendBus.throttle.release(12); window.demo.pretendBus.throttle.press(13); });
  await page.evaluate(() => window.demo.tick(0.05));
  check('TGL1 down: bus 1 off; all lights back off', !(await st()).systems.avionicsBus1 && !(await render(2)).lights.landing);
  await page.evaluate(() => window.demo.pretendBus.throttle.release(13));
  await page.click('#legend summary');
  check('Legend lists the Controls table from the bindings', await page.evaluate(() => document.querySelectorAll('#controlsTable tr').length >= 18 && /push-to-talk/.test(document.getElementById('controlsTable').textContent) && /Witch hat \(H1\)/.test(document.getElementById('controlsTable').textContent)));
  await page.click('#legend summary');
}
// ghost presses: a report with both ends of TGL switches pressed (Lewis's hands-off pattern) is ignored and shown in the raw log
{
  const r = await page.evaluate(() => {
    const t = window.demo.active().throttle, before = [...t.state.buttons].sort().join(','), log0 = window.demo.log.length;
    const bytes = t.state.bytes.slice(); bytes[4] |= 0x66;
    window.demo.pretendBus.throttle.rawReport(bytes);
    const rest = t.state.bytes.slice(); window.demo.pretendBus.throttle.rawReport(rest);
    return { same: [...t.state.buttons].sort().join(',') === before, glitches: t.stats.glitches, newLog: window.demo.log.slice(log0).join('\n'), raw: window.demo.rawText(10) };
  });
  check('a TGL up + down report is ignored: no presses, logged with its hex, marked in the raw log', r.same && r.glitches >= 1 && /can't be real \(TGL2 up \+ down at once\)/.test(r.newLog) && !/button 14 \(/.test(r.newLog) && /id 0  13 B .*<- impossible/.test(r.raw));
  const spike = await page.evaluate(() => {
    const t = window.demo.active().throttle, log0 = window.demo.log.length, rest = t.state.bytes.slice(), bad = rest.slice(); bad[3] = 0xff;
    const y = t.state.raw.Y;
    window.demo.pretendBus.throttle.rawReport(bad); window.demo.pretendBus.throttle.rawReport(rest);
    return { y: t.state.raw.Y === y, newLog: window.demo.log.slice(log0).join('\n') };
  });
  check('an all-on byte for one report is dropped: "ignored a glitch: byte 3 briefly read all-on (known device glitch)"', spike.y && /ignored a glitch: byte 3 briefly read all-on \(known device glitch\)/.test(spike.newLog) && !/button \d+ \(.*pressed/.test(spike.newLog), spike.newLog);
  await page.click('#copyRaw');
  check('Copy raw log copies every report with id, length and hex', await page.evaluate(() => /raw log: every report/.test(window.demo.lastRaw) && /pretend throttle +id 0  13 B /.test(window.demo.lastRaw)));
}
// close crops of the throttle picture in set states (through the pretend throttle)
{
  const set = (fn) => page.evaluate(fn);
  const crop = async (name) => { await frame(); await page.locator('#throttlePic').screenshot({ path: `${out}/throttle-${name}.png` }); };
  const rest = () => { const t = window.demo.pretendBus.throttle; for (const n of t.buttons) if (n !== 34) t.release(n); t.mode('M1'); t.set({ X: 1023, Y: 1023, Z: 0, Rz: 0, Dial: 0, Slider: 0, Rx: 127, Ry: 127 }); };
  await set(rest); await crop('rest');
  await set(() => window.demo.pretendBus.throttle.set({ X: 679, Y: 40 })); await crop('levers-50-extra1');
  await set(() => window.demo.pretendBus.throttle.set({ X: 11, Y: 129 })); await crop('levers-front-100');
  await set(() => window.demo.pretendBus.throttle.set({ X: 1023, Y: 1023 }));
  await set(() => { const t = window.demo.pretendBus.throttle; t.press(2); t.press(3); t.set({ Z: 130, Rz: 130 }); }); await crop('dials-pressed-130');
  check('dials F and G pressed at 130: shown pressed, turn reads 51%', await page.evaluate(() => { const d = window.demo.active().throttle.state.dials; return d.F.pressed && d.G.pressed && d.F.line1 === 'F: 51%' && d.G.line1 === 'G: 51%'; }));
  await set(() => { const t = window.demo.pretendBus.throttle; t.release(2); t.release(3); t.set({ Z: 0, Rz: 0 }); });
  await set(() => { const t = window.demo.pretendBus.throttle; for (const n of [6, 8, 10]) t.press(n); }); await crop('rockers-up');
  check('rocker ups lit together: SW1, SW3, SW5', await page.evaluate(() => { const c = window.demo.active().throttle.state.controls.switches; return c.SW1 && c.SW3 && c.SW5 && !c.SW2; }));
  await set(() => { const t = window.demo.pretendBus.throttle; for (const n of [6, 8, 10]) t.release(n); for (const n of [7, 9, 11]) t.press(n); }); await crop('rockers-down');
  await set(() => { const t = window.demo.pretendBus.throttle; for (const n of [7, 9, 11]) t.release(n); t.set({ Z: 0, Rz: 0, Dial: 0, Slider: 0 }); }); await crop('dials-0');
  check('dial readouts at 0', await page.evaluate(() => window.demo.active().throttle.state.raw.Z === 0));
  await set(() => window.demo.pretendBus.throttle.set({ Z: 255, Rz: 255, Dial: 255, Slider: 255 })); await crop('dials-255');
  await set(() => window.demo.pretendBus.throttle.set({ Z: 182, Rz: 64 })); await crop('dials-mid');
  await set(() => window.demo.pretendBus.throttle.set({ Z: 0, Rz: 192 })); await crop('g-192');
  await set(() => { const t = window.demo.pretendBus.throttle; t.set({ Z: 0, Rz: 0, Dial: 0, Slider: 0 }); t.slide('right'); }); await crop('sld-on');
  await set(() => { window.demo.pretendBus.throttle.mode('S1'); });     // the Copy report check below expects S1 and SLD right
}

// click buttons and the hat on the picture
await page.check('#logAxes');
const [bx, by] = await gripSpot(44, 222);   // silver button A
await page.mouse.click(bx, by);
await frame();
let log = await logText();
check('click button 2 on the picture: logged with its byte and bit', log.includes('pretend stick: button 2 (A (silver button)) pressed  (byte 6 bit 1)') && log.includes('button 2 (A (silver button)) released (byte 6 bit 1)'), log.split('\n').slice(-3).join(' | '));
check('the last change names the bit', (await page.textContent('#changeStick')).includes('button 2: byte 6 bit 1'));
check('the changed byte is highlighted', (await page.innerHTML('#rawStick')).includes('<span title="byte 6" class="hot">'));
const [hx, hy] = await gripSpot(-30, 176 + 9);   // the POV hat, upper part
await page.mouse.move(hx, hy); await page.mouse.down(); await frame();
check('press the POV hat up', await page.evaluate(() => window.demo.active().stick.state.hat === 'up'));
check('the hat is not a numbered button: no chip lights', await page.evaluate(() => document.querySelectorAll('#chipsStick .chip.on').length === 0));
await page.mouse.up();
{
  const [x, y] = await gripSpot(14 + 13, 200);      // hat H1, right element
  await page.mouse.move(x, y); await page.mouse.down(); await frame();
  check('press hat H1 right on the picture: button 8, logged by name', await page.evaluate(() => window.demo.active().stick.state.buttons.has(8)) && (await logText()).includes('button 8 (witch hat H1 right) pressed'));
  await page.mouse.up();
  const [x2, y2] = await gripSpot(14, 152 + 11);    // hat H2, up element (grip y points up)
  await page.mouse.click(x2, y2);
  check('click hat H2 up: button 11', (await logText()).includes('button 11 (hat H2 up) pressed'));
}
await page.evaluate(() => { window.demo.pretendBus.stick.press(8); window.demo.pretendBus.stick.hat('down-left'); });
await frame();
await page.locator('#stickPic').screenshot({ path: `${out}/stick-h1-right-pov-down-left.png` });
await page.evaluate(() => { window.demo.pretendBus.stick.release(8); window.demo.pretendBus.stick.hat('center'); });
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
check('a button press and a real move still log', log.includes('button 3 (B (silver button, right side)) pressed') && /roll 0\.\d+ \(raw X 50000\)/.test(log));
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
check('label step shows the button, its known name and its bits', (await page.textContent('#labelText')) === 'stick button 5 (D) (byte 6 bit 4). Name it:' && (await page.getAttribute('#labelInput', 'placeholder')) === 'known as: D');
await page.fill('#labelInput', 'pinkie switch');
await page.click('#labelSave');
await render(1);
await shot({ path: `${out}/1440-label.png` });
await page.click('#labelDone');
check('label saved in this browser and shown', await page.evaluate(() => JSON.parse(localStorage.getItem('avioweave-hotas:labels:stick'))[5] === 'pinkie switch' && window.demo.active().stick.buttonName(5) === 'button 5 (pinkie switch)'));
await page.click('.tab[data-tab="buttonsTab"]');
check('Buttons tab lists every button with its bits, your name and its known name', await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#buttonRows tr')];
  const r5 = rows.find((r) => r.cells[0].textContent === 'stick' && r.cells[1].textContent === '5');
  const t33 = rows.find((r) => r.cells[0].textContent === 'throttle' && r.cells[1].textContent === '33');
  return rows.length === 17 + 36 && r5.cells[2].textContent === 'byte 6 bit 4' && r5.querySelector('input').value === 'pinkie switch' && r5.cells[4].textContent === 'D' && t33.cells[4].textContent === 'SLD slide switch right (on)' && t33.cells[2].textContent === 'byte 6 bit 4';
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

// Throttle calibration: 18 auto-advancing steps (thumb stick rest, dial rest, levers, dials, thumb stick, RTY3 / RTY4)
await page.click('#calibrateThrottle');
const tsteps = [{}, {}, { X: 11 }, { X: 1023 }, { Y: 7 }, { Y: 1023 }, { Z: 255 }, { Z: 0 }, { Rz: 255 }, { Rz: 0 }, { Rx: 255 }, { Rx: 0 }, { Ry: 0 }, { Ry: 255 }, { Dial: 255 }, { Dial: 0 }, { Slider: 255 }, { Slider: 0 }];
for (const [i, st] of tsteps.entries()) {
  if (i === 2) { await render(1); await shot({ path: `${out}/1440-throttle-calibration.png` }); }
  await page.evaluate((st) => window.demo.pretendBus.throttle.set({ X: 1023, Y: 1023, Z: 0, Rz: 0, Rx: 127, Ry: 127, Dial: 0, Slider: 0, ...st }), st);
  await page.waitForFunction((i) => !window.demo.calibration || window.demo.calibration.state.index > i, i, { timeout: 8000, polling: 50 }).catch(() => {});
}
await page.waitForFunction(() => !window.demo.calibration, null, { timeout: 5000 }).catch(() => {});
const tcal = await page.evaluate(() => JSON.parse(JSON.stringify(window.demo.active().throttle.calibration)));
check('throttle calibration leaves "springs back" off when it can\'t tell (dials rested at an end)', await page.evaluate(() => !document.getElementById('springF').checked && !document.getElementById('springG').checked && window.demo.active().throttle.state.dials.F.springs === false));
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
const [rx, ry] = await gripSpot(44, 222);
await page.mouse.click(rx, ry);
check('with ?mock=1 the picture drives the connected pretend stick through the library', (await logText()).includes('stick: button 2 (A (silver button)) pressed'));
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
