# AvioWeave HOTAS

AvioWeave HOTAS. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software.

This library reads a two-part hands-on-throttle-and-stick set, a flight stick and a twin throttle, straight from a web
page. From the **stick**: how far it is tilted left/right and pushed/pulled, how far it is twisted, its small thumb
stick, its hat switch and 17 buttons. From the **throttle**: its two levers, two dials on the right lever, a thumb
stick, two base dials, and 36 buttons that make up switches, toggles, hats, a slide switch and a 3-position mode knob.
It turns the raw reports into plain values and events (`roll`, `pitch`, `twist` from -1 to +1, `power` from 0 to 1,
`mode` as `'M1'`, `'M2'` or `'S1'`, and so on). Plain JavaScript modules (WebHID, with a Gamepad API fallback), no
dependencies, no build step. **Read-only:** the library never sends anything to either part.

**Live demo:** https://lewismoten.github.io/avioweave-hotas/ (Chrome or Edge; works without the hardware too)

> Status: 0.1.0, early. Both parts are supported. The report layouts were read from the real units' own HID
> descriptions, and the throttle's whole control map was checked on a real throttle (see "Seen on real hardware").
> The stick's button map is not confirmed yet: its buttons are named by number, and you can label them yourself.
> Only macOS + Chrome has been tried.

## What a HOTAS is

HOTAS stands for **"hands on throttle and stick"**. Fighter pilots fly with the right hand on a control stick and the
left hand on the engine throttle, and every switch they need in a hurry is on those two grips, so they never have to
let go. A simulator HOTAS copies that: a stick for your right hand and a throttle for your left. In games it is mostly
used for **jets and spaceships**, but it flies anything.

- **The stick** (right hand) steers:
  - **Tilt it left or right** and the aircraft **rolls**: one wing dips, and it starts to turn. In an airplane this
    moves the **ailerons**, hinged panels at the back of each wingtip that move opposite ways.
  - **Push it forward or pull it back** and the nose goes **down or up** (pitch). This moves the **elevator**, the
    hinged panel on the tail. Pull back = nose up.
  - **Twist it** and the nose swings **left or right** (yaw). This moves the **rudder**, the hinged panel on the tail
    fin. Real airplanes use foot pedals for this; a twisting stick lets you do it by hand.
- **The throttle** (left hand) sets the **engine power**: push the levers forward for more, pull them back for idle.
  Two levers can run two engines, or move together. The rest of its controls are free for anything: radar range,
  trim, landing gear, lights, weapon modes.

The devices know nothing about aircraft. They report numbers; your page decides what they mean. The demo's pretend
airplane is one example.

## The stick, control by control

| Control | What you do | What the library reports |
| --- | --- | --- |
| Tilt left / right | roll (ailerons) | `roll`, -1 (fully left) to +1 (fully right), raw axis X |
| Push / pull | pitch (elevator) | `pitch`, -1 (pushed forward) to +1 (pulled back = nose up), raw axis Y |
| Twist | yaw (rudder) | `twist`, -1 (left) to +1 (right), raw axis Rz |
| Thumb stick | often looks around | `thumbX`, `thumbY` (-1 = up), raw axes Rx and Ry (probably; not confirmed) |
| Hat switch | an 8-way "little joystick" for the thumb, often looks around | `hat`: `'up'`, `'up-right'`, ... `'up-left'`, `'center'` |
| Buttons 1-17 | free for anything | button numbers; name them yourself (see "Label buttons") |

The stick's **buttons are known by number only**. Public button charts for this kind of stick (see Sources) agree on
an order: 1 trigger, 2 top button, 3 side button, 4 thumb stick pressed in, 5 pinkie button, 6 pinkie lever, 7-10 and
11-14 the two thumb hats (up, right, down, left), 15-17 a mode indication. The library shows those only as "maybe"
hints next to the number, never as names, until you label the buttons yourself.

## The throttle, control by control

Everything here was seen on a real throttle. "Forward" means pushed away from you.

| Control | Where | What the library reports |
| --- | --- | --- |
| Left lever | left | `left`, 0 (back, idle) to 1 (forward, full power); raw X: forward is a SMALL number (about 14), back is 1023 |
| Right lever | right | `right`, same; raw Y: about 7 forward, 1023 back |
| Engine power | both levers | `power` = the average of `left` and `right`; with `linkLevers` on, the left lever drives both |
| Dial F | top of the right lever | `dialF`, 0 (counter-clockwise) to 1 (clockwise), raw Z; pressing it = button 2 |
| Dial G | lower on the right lever | `dialG`, raw Rz; pressing it = button 3 |
| Thumb stick | right lever | `thumbPush` (raw Rx: pushed forward = +1, pulled back = -1), `thumbY` (raw Ry: up = -1, down = +1); rests in the middle (127 / 127); pressing it straight down = button 32 |
| RTY3 | base dial | `rty3`, 0 to 1 (clockwise = 1), raw Dial |
| RTY4 | base dial | `rty4`, raw Slider |
| E | silver button | button 1 |
| Triggers I and H | | buttons 4 and 5 |
| SW1-SW6 | base | buttons 6-11 |
| TGL1-TGL4 | base toggles | up / down: 12 / 13, 14 / 15, 16 / 17, 18 / 19 |
| Hat H3 | silver, top of the right grip | up 20, push (forward) 21, down 22, pull (back) 23 |
| Hat H4 | silver, lower on the right grip | up 24, push 25, down 26, pull 27 |
| Rocker K1 | | up 28, down 29 |
| Silver knob | left lever | forward 30, backward 31 |
| Slide switch | labeled "SLD" (as best read: the print is hard to read) | ONE latching bit: button 33 held = right, released = left; `controls.slide` |
| MODE knob | base, 3 positions | M1 = 34, M2 = 35, S1 = 36 (exactly one held); `controls.mode` |

Why the levers need a little dead zone: held hard forward, both levers read 0, but let go at the forward stop they
spring back a little (left reads 11, right 6-7). The default calibration flips the levers (forward = small number =
full power) and ignores the last 2% at each end, so a lever resting at the forward stop reads exactly 100% power and
one at the back stop exactly 0%.

The named throttle controls come from `throttleControls(buttons)`: `mode`, `slide`, `hats` (H3 / H4: `'up'`,
`'push'`, `'down'`, `'pull'`, `'center'`), `toggles` (TGL1-4: `'up'`, `'down'` or `null` in between), `rocker`,
`knob`, `thumbPressed` and `switches` (SW1-6). Each button also has a name in `THROTTLE_BUTTONS` (exported, like the
yoke library's button map).

## Seen on real hardware

Read on macOS + Chrome with the AvioWeave USB tester, by the owner of the units:

| Part | Seen |
| --- | --- |
| Stick description | one interface, Generic Desktop / Joystick; input report id 0, 11 bytes (layout below); the Physical "Pointer" collection repeats the same fields; no output or feature report |
| Stick reports | the 16-bit X / Y (and the 12-bit twist) jitter on their own, so reports stream in even when nobody touches the stick (see "Jitter") |
| Throttle description | two interfaces. The joystick interface: input report id 0, 13 bytes (layout below), Pointer collection repeating the fields, no hat, no padding. A separate vendor-defined interface (page 0xFF00): input report 255 (63 bytes), feature reports 1, 9 and 11 (63 bytes) and 8 (16 bytes), no controls: probably lights and settings. This library never picks, opens, reads or writes it. |
| Throttle controls | every control in the table above, moved one by one: lever ends, dial directions, thumb stick directions and rest, all 36 buttons, the slide switch and the mode knob |

### Not confirmed yet

- **The stick's button map.** Numbers only, with public-chart hints. Use **Label buttons** in the demo and send a
  **Copy report**: it lists your labels.
- **Which stick axes the thumb stick uses** (Rx / Ry is the likely answer).
- **The Gamepad API path** for both parts: which `axes[]` hold which axis. Chrome shows at most 32 buttons, so the
  throttle's slide switch and mode knob (33-36) are missing there.
- **Windows and Linux.** Only macOS + Chrome was tried.

## Jitter: why a still stick keeps sending

A 16-bit axis is very fine, so a real stick's X and Y (and its 12-bit twist) wobble by a few dozen counts on their
own, and the stick sends a stream of reports that all differ. The library decodes every report (the values are always
exact), but:

- an axis only **counts as moved** (an `axis` event, a log line, a "real change" in the counts) when it has gone at
  least **1% of its range** away from the value last counted. Slow drift still counts once it adds up. The number is
  adjustable: `significantPercent` (demo: **Moved =**);
- **buttons and hats always count**;
- X, Y and twist get a small **dead zone** (3%) and **smoothing** (0.05 s; call `part.tick(now)` every animation frame
  and read `part.smooth`);
- calibration's "hold steady" allows a band of 1.5% of the range, and its "nothing has moved" hint ignores moves
  smaller than that band.

## Using the library

```js
import { Hotas } from './src/index.js';

const hotas = new Hotas();
connectButton.onclick = () => hotas.connect();       // the browser's chooser; pick the stick, then again for the throttle
hotas.reconnect();                                   // reopens parts this site may already use, no click
hotas.addEventListener('connect', (e) => {
  const part = e.detail.part;                        // part.part is 'stick' or 'throttle'
  part.addEventListener('button', (b) => console.log(part.part, part.buttonName(b.detail.number), b.detail.pressed, b.detail.bits));
  part.addEventListener('mode', (m) => console.log('mode knob', m.detail.position));
});
function frame(now) {
  const stick = hotas.stick?.tick(now);              // smoothed { roll, pitch, twist, thumbX, thumbY }
  const throttle = hotas.throttle?.tick(now);        // smoothed { left, right, power, dialF, ... }
  // fly something with stick.roll, stick.pitch, stick.twist, throttle.power
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Each part (`HotasPart`) has `state` (`raw`, `values`, `named`, `buttons`, `hat`, `controls` on the throttle, and the
last bytes and which bits changed), `calibration` per raw axis, `setCalibration()`, `setAxes()`, `setLabel()`,
`buttonName()`, `buttonBits()` ("byte 6 bit 4"), `history` (the last 20 reports) and `forget()`. Events: `axis`,
`button`, `hat`, `mode`, `slide`, `input`, `change`, `log`, `disconnect`.

Decoding follows each part's own description, read when it opens (`inputLayout()` in `src/hid-layout.js`). Controls
are found by their usage names (X, Y, Rz, Slider ...), never by assumed positions: the throttle's six small axes come
in the order Z, Rx, Rz, Ry, Slider, Dial. `checkStickLayout()` and `checkThrottleLayout()` say in plain words whether
a description matches the layout seen on the real units.

### Only these devices, only their controls

Every AvioWeave demo lives on the same web site, and a browser remembers device permissions per site, so a yoke or
pedals allowed on another AvioWeave page come back here too. This library:

- lists only the stick and the throttle in the chooser, and only their **Joystick** collection (usage page 1, usage
  4), so the throttle's vendor-defined settings interface can't be picked;
- opens a device only if it is one of those two **and** has a Joystick collection; the same rule filters
  `getDevices()` and plug-in events. Anything else is never opened, decoded or forgotten (a `wrongdevice` event
  explains it);
- refuses a wrong device handed over by the chooser with: "This is <name>, not the stick or throttle. Pick the stick
  or throttle.";
- forgets only the stick and throttle (`forget()`, `forgetAll()`), so other pages keep their permissions;
- never calls `sendReport`, `sendFeatureReport` or `receiveFeatureReport` (a unit test checks the source).

### Calibration

`createCalibration()` runs short steps that move on by themselves: no Next button. Each step waits until the control
is in place and held still for about half a second, records it, and moves on. **Back**, **Skip** and **Cancel** are
the only controls, and a hint appears after 10 seconds with no real movement.

- Stick (11 steps): let go (center), tilt left, right, push, pull, twist left, right, thumb stick left, right, up,
  down. The stick self-centers, so each pair's first step accepts either end and **learns the direction** (if left
  turns out to be the high end, that axis is flipped).
- Throttle (17 steps, `THROTTLE_CAL_STEPS`): let go of the thumb stick, then each lever forward and back, dial F and
  dial G clockwise and counter-clockwise, the thumb stick pushed, pulled, up and down, RTY3 and RTY4 both ways. Here
  the directions are known, so each step waits for its own end: levers and dials rest at an end, and an "either end"
  step would take the idle stop for "forward".

### Label buttons

The stick's button map isn't known, so you can name the buttons: in the demo press **Label buttons**, press a button
on the device, type what it is, **Save**. The names are kept in this browser, shown on the chips and in the log, and
listed in **Copy report**. The **Buttons** tab lists every button of both parts with where it sits in the report, your
name, and what it is known as (the throttle's map) or "maybe" (the stick's public-chart hint).

### Gamepad API fallback

`hotas.useGamepad()` reads both parts as ordinary game controllers (Firefox, Safari, or without WebHID permission).
Read-only like everything else. The axis numbers are what Chromium does for joysticks in general (X = `axes[0]`,
Y = `axes[1]`, Z = 2, Rx = 3, Ry = 4, Rz = 5, Slider = 6, Dial = 7, hat at `axes[9]`), not confirmed on these units.
Chrome shows at most 32 buttons, so the throttle's 33-36 are missing (the demo says so).

## Try the demo

Open the [live demo](https://lewismoten.github.io/avioweave-hotas/), or serve the folder through any web server:

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page fits one screen on a laptop (no page scrolling at 1440x760 or 1280x700). On the left: the **throttle** and
the **stick**, drawn live. Without hardware they are **pretend devices**: drag a lever grip up (forward) for power,
drag the stick to tilt it, the twist dial to twist it, the dials and thumb sticks; click buttons, hats, toggles, the
slide switch and the mode knob. The pretend devices are mock HID devices carrying the real units' descriptions, so
everything goes through the same code as real hardware. Under the pictures: the **raw bytes** of each part's last
report (the bytes of the last real change are highlighted), **which byte and bit changed last**, **numbered chips**
for every button, and the tools: **Copy report**, **Calibrate stick**, **Label buttons**, **Moved =** (the jitter
threshold), **Calibrate throttle** and **link levers**.

On the right: the **3D airplane** (the AvioWeave Hangar's Needle trainer; realistic by default, "teaching aids" makes
the surfaces swing further): stick X = ailerons, Y = elevator, twist = rudder, the throttle's levers = engine power
(the propeller speeds up). Below it, tabs: the **Log**, **What the device says** (each part's description in plain
words, with a **Copy** button), **Buttons**, and **What is a HOTAS?**. Nothing is drawn over the 3D view.

Address options: `?mock=1` puts pretend devices behind **Connect** (the real-device code path), `&yoke=1` adds a yoke
"remembered from another AvioWeave page" plus the throttle's settings interface (both must be left alone), `&wrong=1`
makes the first Connect hand over the yoke (the wrong-device message), `?flat=1` acts as if there were no WebGL.

### Hands-on test

1. Open the [live demo](https://lewismoten.github.io/avioweave-hotas/) in Chrome. Click **Connect stick or throttle**
   and pick the stick; click it again and pick the throttle. Only those two should be listed (one entry each). The
   status line should read "Stick: connected · Throttle: connected", and the log should say each layout matches.
2. Leave the stick alone for a few seconds. The "reports" count rises (jitter) but "real changes" should not, and the
   log stays quiet. Tick **log axis moves**, tilt the stick slowly: lines appear about every 1% of travel.
3. Stick: tilt, push/pull and twist. The picture follows, and the 3D ailerons, elevator and rudder move the right way
   (tilt left = left aileron up; pull back = elevator up; twist right = rudder right). Move the thumb stick: which way
   does the dot move? (That answers Rx / Ry.)
4. Throttle: push both levers fully forward: "power 100%", the propeller speeds up; pull them back: 0%. Let go at the
   forward stop: still 100%. Tick **link levers** and move only the left lever. Turn the dials, flip the toggles, the
   SLD switch and the mode knob: each lights in the picture and logs its name.
5. Click **Label buttons** and press each stick button in turn; type what it is (trigger, pinkie, ...) and **Save**.
6. Click **Calibrate stick** and follow the 11 steps, then **Calibrate throttle** (17 steps). Each moves on by itself.
7. Click **Copy report** and paste it into a message (it carries both descriptions, the last reports, your labels and
   the log).
8. Reload: both parts should come back without a click. Click **Forget all**, reload, click **Use as game
   controller** and move the stick: a "(game controller)" stick should appear and fly the airplane. Move a throttle
   lever too. Click **Copy report** again.
9. Optional: on Windows or Linux, repeat steps 1-4.

## The reports, byte by byte

HID packs fields least significant bit first. WebHID strips the report id, so byte 0 is the first data byte.

**Stick**, input report id 0, 11 bytes:

| Bits | Field | Values |
| --- | --- | --- |
| 0-15 (bytes 0-1) | X | 0..65535 |
| 16-31 (bytes 2-3) | Y | 0..65535 |
| 32-43 (byte 4, low half of byte 5) | Rz (twist) | 0..4095 |
| 44-47 (high half of byte 5) | hat | 1..8 clockwise from up; anything else = centered |
| 48-64 (bytes 6-7, bit 0 of byte 8) | buttons 1-17 | button n at bit 47 + n |
| 65-71 (rest of byte 8) | padding | always 0 |
| 72-79 (byte 9) | Rx | 0..255 |
| 80-87 (byte 10) | Ry | 0..255 |

Every bit is described. The demo's raw view underlines any bits a description leaves out, so a unit that differs
would show it.

**Throttle**, input report id 0, 13 bytes:

| Bits | Field | Values |
| --- | --- | --- |
| 0-9 | X (left lever) | 0..1023, forward = small |
| 10-19 | Y (right lever) | 0..1023, forward = small |
| 20-55 | buttons 1-36 | button n at bit 19 + n |
| byte 7 | Z (dial F) | 0..255 |
| byte 8 | Rx (thumb push / pull) | 0..255 |
| byte 9 | Rz (dial G) | 0..255 |
| byte 10 | Ry (thumb up / down) | 0..255 |
| byte 11 | Slider (RTY4) | 0..255 |
| byte 12 | Dial (RTY3) | 0..255 |

## Files

| File | What it does |
| --- | --- |
| `src/index.js` | `VERSION` and every export |
| `src/protocol.js` | the facts: USB ids, both layouts, the stick's hints, the throttle's button map |
| `src/hid-layout.js` | reads any HID description into a layout; decodes, encodes, names changed bits; "What the device says" text |
| `src/descriptors.js` | both parts' descriptions as objects; layout checks |
| `src/hotas.js` | `Hotas`: chooser, reconnect, plug-in events, shared-origin rules, Gamepad fallback, forget |
| `src/hotas-part.js` | `HotasPart`: one part's values, events, calibration, labels, smoothing |
| `src/jitter.js` | when an axis really moved; smoothing |
| `src/axes.js` | raw number -> value, with dead zones |
| `src/throttle-controls.js` | the throttle's buttons -> mode knob, slide switch, hats, toggles ... |
| `src/calibration.js` | the auto-advancing calibration steps |
| `src/gamepad.js` | Gamepad API helpers |
| `src/report-text.js` | the Copy report text |
| `src/mock.js` | pretend devices for tests and the demo |
| `demo/` | the demo page: `main.js`, `stick-picture.js`, `throttle-picture.js`, `raw-view.js`, `labels.js`, `airplane.js`, `scene3d.js`, `style.css`, `vendor/` |
| `scripts/sync-hangar.mjs` | copies the installed AvioWeave Hangar into `demo/vendor/avioweave-hangar/` |

## Tests

```sh
npm test                                                     # unit tests (node --test test/*.test.mjs)
python3 -m http.server 8765 &                                # then, with Playwright installed somewhere:
NODE_PATH=<node_modules with playwright> node test/browser-demo.mjs http://127.0.0.1:8765/ shots/
```

The unit tests cover both layouts (including a hand-made 13-byte throttle report), jitter (a ±30-count noisy 16-bit
stream stays quiet, a slow drift still registers), both calibrations, the throttle's lever normalization, mode knob,
slide switch and hats, the shared-origin device rules, the Gamepad fallback, Copy report and the read-only rule. The
browser test drives the demo page: pictures, 3D surfaces and propeller, raw bytes and changed bits, labels,
calibration, wrong devices, and the no-scroll layout at 1440x760 and 1280x700.

The 3D airplane comes from the AvioWeave Hangar (a dev dependency, pinned to a tag). To update it: change the tag in
`package.json`, then `npm install && npm run sync-hangar`; `test/hangar-sync.test.mjs` fails if the copy drifts.

## Where the facts come from

This is what the real units reported, plus publicly available information. Written from facts only ("white room"):
no code was copied from anywhere, and we did not and will not reverse engineer the maker's software.

- **The real units** (stick and throttle), read with the AvioWeave USB tester on macOS + Chrome: both descriptions,
  the throttle's control map, the lever and dial directions, the jitter. These are the only sources treated as fact.
- **USB-IF, "Device Class Definition for HID 1.11" and "HID Usage Tables"**: how descriptors, usages, hats and bit
  packing work.
- **Hints only, not confirmed** (the stick's button order, and that Rx / Ry is the thumb stick):
  - the maker's user manual (stick overview and controller test screen): https://www.logitech.com/assets/65324/2/x56-hotas.pdf
  - a retailer's default button chart: https://www.sportys.com/media/pdf/buttonconfig.pdf
  - a public bindings list by Eearslya: https://gist.github.com/Eearslya/0af768ee30f42f7696790f4183e7280e
  - a key map blog post (Korean): https://minimonk.net/523788
- **The 3D airplane**: AvioWeave Hangar (MIT), vendored; **three.js** (MIT), vendored with its license.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## License

MIT. See [LICENSE](LICENSE). Not made, endorsed or supported by the hardware's maker.
