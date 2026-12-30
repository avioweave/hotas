<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave HOTAS

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave HOTAS: from browser to cockpit](docs/social-preview-640.jpg)

AvioWeave HOTAS. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a collection
of open-source libraries that connects physical flight simulator hardware to web browsers, enabling cross-platform
cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

This library reads a two-part hands-on-throttle-and-stick set, a flight stick and a twin throttle, straight from a web
page. From the **stick**: how far it is tilted left/right and pushed/pulled, how far it is twisted, its small thumb
stick, its POV hat, two 4-way hats and its buttons. From the **throttle**: its two levers (with where they sit on the
throttle's printed scale), four dials, a thumb stick, and 36 buttons that make up switches, toggles, rockers, hats, a
slide switch and a 3-position mode knob. It turns the raw reports into plain values and events (`roll`, `pitch`,
`twist` from -1 to +1, `power` from 0 to 1, `mode` as `'M1'`, `'M2'` or `'S1'`, and so on). Plain JavaScript modules
(WebHID, with a Gamepad API fallback), no dependencies, no build step. **Read-only:** the library never sends anything
to either part.

**Live demo:** https://avioweave.github.io/hotas/ (Chrome or Edge; works without the hardware too)

> Status: 0.1.5, early. Both parts are supported. The report layouts were read from the real units' own HID
> descriptions; the throttle's controls and the stick's main controls were checked on real units (see "Seen on a
> real throttle" and "Seen on a real stick"). Still open: see "Not confirmed yet". Only macOS + Chrome has been tried.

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
| POV hat | an 8-way "little joystick" for the thumb, often looks around | `hat`: `'up'`, `'up-right'`, ... `'up-left'`, `'center'` |
| Buttons 1-17 | free for anything | button numbers with names (`STICK_BUTTONS`); rename them yourself (see "Label buttons") |

Where the stick's controls are, seen on a real stick from the pilot's seat:

| Place | Control | Button / axis |
| --- | --- | --- |
| grip face, upper | Witch hat (H1): a pointy hat with concentric rings, sloping outward | 7-10 (up, right, down, left: direction order not confirmed yet) |
| grip face, below H1 | hat H2: a ringed well, up / down / left / right only (flat corners) | 11-14 (direction order not confirmed yet) |
| left of H1 / H2, halfway between them | POV hat: silver, a smooth well | the 8-way hat (report bits 44-47) |
| top, upper right of the hats | silver button A | 2 |
| right side face, level with and right of H1 (index finger) | silver button B | 3 |
| front of the grip | index-finger trigger | 1 |
| front, below the trigger | Pinky switch: a long lever pulled by the ring finger and pinky together | 6 |
| right behind the pinky switch | button D | 5 |
| out of the side of the stalk, below the hats | small thumb stick | Rx / Ry (probably); pressed in = button 4 |
| not placed yet | buttons 15-17 | not drawn; they show in the log and the button chips |

This stick's pinky switch is single-stage (pulled slowly all the way, it only ever sends 6). If another unit's has a
second stage, its row in the picture's table (`GRIP_SPOTS` in `demo/stick-picture.js`) can say `stages: [6, n]`.

## The throttle, control by control

Everything here was seen on a real throttle. "Forward" means pushed away from you; "facing side" means the side
toward the pilot.

| Place | Control | Button / axis |
| --- | --- | --- |
| left lever | the lever | raw X: forward is a SMALL number (about 14; rests at 11 after springing back), back is 1023 |
| left lever, left-side corner | silver wheel, knurled, rolling up / down (toward or away from the pilot) | up 30, down 31 |
| left lever, back of the handle | rocker K1 | up 28, down 29 |
| left lever, lower left | lever lock (holds the levers together or apart) | not reported over USB; `linkLevers` is the software stand-in |
| right lever | the lever | raw Y: about 7 forward (rests at 6-7), 1023 back |
| right lever, top left, behind the lever | trigger I | 4 |
| right lever, top right | trigger H | 5 |
| right lever, hanging off its right side, upper | dial F, seen side-on: a short straight part, then in at 45 degrees to a flat top; grooved | raw Z, clockwise = 255; pressing it = button 2 |
| right lever, hanging off its right side, below F with a gap between them | dial G, the mirror image of F (a short straight part down, in at 45 degrees, flat bottom; mounted upside down), with nothing below it | raw Rz, clockwise = 255; pressing it = button 3. Its grooves scroll the same way as F's for a rising value (confirmed by hand) |
| right lever, in the gap between F and G, lined up with their left edge | slide switch, labeled "SLD" (as best read: the print is hard to read) | ONE latching bit: button 33 held = right, released = left |
| right lever, lower right (with the thumb stick and H3 / H4) | E (a parallelogram button) | 1 |
| right lever, below E | thumb stick | raw Rx: pushed forward = 255, pulled back = 0; raw Ry: up = 0, down = 255; rests at 127 / 127; pressed straight down = button 32 |
| right lever, lower right: right of E, left of and below G | hat H3 (silver, round), then hat H4 below it | H3: up 20, push (forward) 21, down 22, pull (back) 23; H4: 24-27 |
| base, right side, 1st (right) | toggle TGL4 | up 18, down 19 |
| base, right side, 2nd (left) | toggle TGL3 | up 16, down 17 |
| base, right side, 3rd (right) | toggle TGL2 | up 14, down 15 |
| base, right side, 4th (left) | toggle TGL1 | up 12, down 13 |
| base, right side, 5th (right) | dial RTY3 | raw Dial, clockwise = 255 |
| base, right side, 6th (left) | dial RTY4 | raw Slider, clockwise = 255 |
| base, bottom row, left to right (wider than the column above, which ends over half of SW5/6) | MODE switch (3 positions stacked: M1 top, M2 middle, S1 bottom; the selected one lights green), then the toggles SW1/SW2, SW3/SW4, SW5/SW6, with a metal guard bar on each side of every SW switch | MODE: M1 = 34, M2 = 35, S1 = 36 (exactly one held); each SW is one momentary toggle labeled at both ends: up = SW1 / SW3 / SW5 (6, 8, 10), down = SW2 / SW4 / SW6 (7, 9, 11) |

The third MODE position is labeled "S1", as read from the first control map; a later note called it "M3". Not
confirmed which is printed.

What the library reports for the throttle:

- `named.left`, `named.right`: each lever's calibrated position over its whole travel, 0 (back stop) to 1 (forward
  stop). The default calibration flips the levers (forward = small number) and ignores the last 2% at each end.
- `state.levers.left` / `.right`: where the lever sits on the **printed scale** (see below): `mark` (0-100), `power`
  (0 at the back stop, 1 at mark 100), `extra` (0-1 across the zone past 100), `extraLine` (0, 1 or 2),
  `markText` ("Mark: 50 on the throttle scale") and `powerText` ("Power: 43%", or "Power: 100% + extra (1st line)").
- `named.power`: the engine power, the average of the two levers' `power` (the left lever alone with `linkLevers` on).
- `named.dialF`, `dialG`, `rty3`, `rty4`: 0 (counter-clockwise) to 1 (clockwise). Dials F and G stay where they are
  turned (seen on a real throttle). Their presses are separate: `state.dials.F.pressed` / `.G.pressed`, with the turn
  reading in `state.dials.F.text` (text such as "F: 51% (turned clockwise)", for reports and logs; the picture
  itself shows only the rotation). For a dial that springs back, `setDial('Z', {
  springs: true })` reads it as an offset from where it rests ("F: centered", "F: +40% clockwise").
- `named.thumbPush`, `thumbY`: -1 to +1.
- `throttleControls(buttons)` (also `state.controls`): `mode`, `slide`, `hats` (H3 / H4: `'up'`, `'push'`,
  `'down'`, `'pull'`, `'center'`), `toggles` (TGL1-4: `'up'`, `'down'` or `null`), `rocker` (K1), `knob`,
  `thumbPressed` and `switches` (SW1-6). Each button has a name in `THROTTLE_BUTTONS`.

### The printed scale

The throttle's base has marks printed beside the levers: 0 to 100, then an "extra" zone past 100 with two lines.
Mark 0 sits just behind the back stop: a lever pulled fully back rests at about mark 13. The second extra line is the
forward stop. `src/lever-scale.js` maps the raw lever count to the printed scale through these points, measured by
eye on a real throttle (both levers use the same table until there is per-lever data):

| Lever | Raw (about) | Printed mark | `power` |
| --- | --- | --- | --- |
| fully back (back stop) | 1023 | 13 | 0% |
| | 679 | 50 | 43% |
| | 129 | 100 | 100% |
| extra zone, 1st line | 40 | past 100 | 100% + extra (1st line) |
| extra zone, 2nd line = forward stop | 11 | past 100 | 100% + extra (2nd line) |

Between the points the map is a straight line. The meaning of the extra zone is not confirmed, and where its two
lines sit along the travel is estimated.

## Seen on real hardware

Read on macOS + Chrome with the AvioWeave USB tester and the demo, by the owner of the units.

### Seen on a real throttle

| What | Seen |
| --- | --- |
| Description | two interfaces. The joystick interface: input report id 0, 13 bytes (layout below), Pointer collection repeating the fields, no hat, no padding. A separate vendor-defined interface (page 0xFF00): input report 255 (63 bytes), feature reports 1, 9 and 11 (63 bytes) and 8 (16 bytes), no controls: probably lights and settings. This library never picks, opens, reads or writes it. |
| Switches, toggles, rockers | SW1-SW6 (three rockers), TGL1-TGL4, K1, the silver wheel, E, I, H, the SLD slide switch: all show correctly in the demo |
| Mode knob | M1 / M2 / S1 show correctly |
| Dials | F, G, RTY3 and RTY4 show correctly; F and G stay where they are turned; their presses (2, 3) log correctly |
| Thumb stick | Rx / Ry and its press (32) show correctly |
| Hats | H3 and H4 show correctly |
| Positions | dials F and G hang off the right side of the right lever, F above G with a gap between them; G hangs free (nothing below it); SLD sits in the F / G gap, lined up with their left edge; E, the thumb stick and hats H3 / H4 sit low on the right of the grip (E above the thumb stick, H3 right of E, H4 below H3), which keeps the grip thin; trigger I at the top left, behind the lever; trigger H at the top right; the SW switches in one row level with MODE (MODE, SW1/2, SW3/4, SW5/6, left to right), spread wider than the TGL / RTY column, which ends over half of SW5/6; the lever lock at the lower left of the left lever; the silver wheel rolls up / down |
| Dials F and G, side-on | F: a short straight (90 degree) part, about a quarter as tall as 0.1.3 drew it, then in at 45 degrees to a flat top, grooved; G: the mirror image (flat bottom) |
| Switch row | each SW is one toggle switch labeled at both ends (SW1 top, SW2 bottom; SW3 / SW4; SW5 / SW6), looking like the TGL switches; metal guard bars keep a hand from bumping them, with a bar on each side of every SW switch (SW5/6 has one on its right too), each switch centered between its two bars; no lights beside any switch |
| MODE switch | three positions stacked vertically, M1 at the top, M2 in the middle, S1 at the bottom; the selected one lights green |
| Ghost presses | this unit sends occasional one-report glitches whatever the hub or power (seen on two powered hubs, more often on the second, and off a wireless charging pad): exactly one of bytes 2-6 (the button bytes) jumps to 0xFF (all on) for a single report, everything else as in the reports around it (earlier logs also showed 0x66 / 0x65). The library drops these frames (see "Ghost presses") |
| Dial G direction | confirmed by hand: spun and watched on screen, G's grooves must scroll the same way as F's for a rising value (0.1.3's opposite scroll looked backwards) |
| Lever ends | raw 1023 fully back; about 14 / 7 forward (0 held hard), springing back to 11 / 6-7 |
| Printed scale | printed marks measured by eye; ± a few marks (see "The printed scale"). Not confirmed against the demo's readout yet |

### Seen on a real stick

| What | Seen |
| --- | --- |
| Description | one interface, Generic Desktop / Joystick; input report id 0, 11 bytes (layout below); the Physical "Pointer" collection repeats the same fields; no output or feature report |
| Reports | the 16-bit X / Y (and the 12-bit twist) jitter on their own, so reports stream in even when nobody touches the stick (see "Jitter") |
| Controls | trigger 1, A 2, B 3, thumb stick press 4, D 5, Pinky switch (6, single-stage), Witch hat (H1, 7-10), hat H2 (11-14), the POV hat |
| Positions | POV left of H1 / H2, halfway between them; A at the upper right of the hats, on top; B on the right side face, level with H1; the pinky switch (6) is a long lever below the trigger, pulled by the ring finger and pinky; D right behind it; the thumb stick comes out of the stalk below the hats |

### Not confirmed yet

- **The stick's hat directions:** which of 7-10 (H1) and 11-14 (H2) is up, right, down or left. The library assumes
  that order. Use **Label buttons** in the demo to fix the names, and send a **Copy report**.
- **The stick's buttons 15-17:** seen in the report but not placed (not drawn; they show in the log as
  "button 15" and in the button chips).
- **The stick's thumb stick axes:** whether they are Rx / Ry (its press is button 4).
- **The throttle's printed scale** against this release (and per lever), and the meaning of its extra zone.
- **The Gamepad API path** for both parts: which `axes[]` hold which axis. Chrome shows at most 32 buttons, so the
  throttle's slide switch and mode knob (33-36) are missing there.
- **Windows and Linux.** Only macOS + Chrome was tried.

## Ghost presses: why some reports are ignored

Seen on a real throttle, untouched, on two different powered hubs (more often on the second) and away from a
wireless charging pad: now and then ONE report arrives in which exactly one of bytes 2-6, the bytes that hold the
button bits, reads 0xFF (all on), while every other byte matches the reports before and after it. Its owner's raw
frames, against the idle report `ff ff 0f 00 00 00 30 57 7f 19 7f ff ff`:

```
ff ff 0f ff 00 00 30 57 7f 19 7f fd ff   byte 3 -> ff
ff ff 0f 00 ff 00 30 57 7f 19 7f ff ff   byte 4 -> ff
ff ff ff 00 00 00 30 57 7f 19 7f ff ff   byte 2 -> ff (its low bits are the right lever's top bits)
ff ff 0f 00 00 ff 30 57 7f 19 7f ff ff   byte 5 -> ff (seen twice)
ff ff 0f 00 00 00 ff 57 7f 19 7f ff ff   byte 6 -> ff
```

Decoded, that is a whole row of buttons at once (both ends of switches, the dial presses, hat directions) and, for
byte 2, a jump of the right lever. Earlier logs showed partial patterns (0x66 / 0x65) in the same bytes. The
description and the decoding were checked byte by byte (one input report, no report id, 13 bytes); the bytes really
arrive like that. It is the device itself, not the hub, the power or the parser.

The library filters them (on by default):

- **all-on byte:** a report in which a button byte becomes 0xFF is held until the next report. Back to normal
  there: the held report is dropped whole, logged as "ignored a glitch: byte N briefly read all-on (known device
  glitch)" (`part.stats.spikes`). A real 0xFF must hold for 2 or more reports in a row;
- **impossible pairs:** a report showing both ends of one switch, or opposite directions of one hat, is ignored
  (`IMPOSSIBLE_PAIRS`, `part.stats.glitches`, logged with its hex);
- **20 ms rule:** a button change only counts once it has lasted `settleMs` (default 20 ms); one that flips back
  sooner is dropped (`part.stats.transient`). The axes of a held-back report wait with it, so the lever doesn't jump.

`new Hotas({ settleMs: 0 })` turns the time rule off (the demo does this for its pretend devices, which answer
clicks at once). Every report, kept or not, is sent as a `report` event (`{ reportId, length, hex, at, verdict }`);
the demo keeps them in a raw log (**Copy raw log**) and puts the last lines in **Copy report**.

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
- Throttle (18 steps, `THROTTLE_CAL_STEPS`): let go of the thumb stick, let go of dials F and G (records where they
  rest), then each lever forward and back, dial F and dial G clockwise and counter-clockwise, the thumb stick pushed,
  pulled, up and down, RTY3 and RTY4 both ways. Here the directions are known, so each step waits for its own end:
  levers and dials rest at an end, and an "either end" step would take the idle stop for "forward". A step after
  each dial's turns checks whether it went back to where it rested (`state.dials`: `springs`).

### Label buttons

Some stick names are still guesses (the hat directions, 15-17), so you can rename any button: in the demo press
**Label buttons**, press a button on the device, type what it is, **Save**. Your names are kept in this browser, win
over the library's names, show on the chips and in the log, and are listed in **Copy report**. The **Buttons** tab
lists every button of both parts with where it sits in the report, your name, and what it is known as (with what is
still not confirmed).

### Making buttons do things

The library only reports what the device does; your page decides what each control means. Most buttons on a stick
or throttle are **momentary**: they say "pressed" only while you hold them. To use one as a light switch, count the
presses instead (press = on, press again = off): that is a **toggle**, or **latch**. The library has three small
helpers for that, and they debounce (ignore the few milliseconds of chatter a real contact can make):

```js
import { Hotas, latch, createToggle, createSwitchPair } from './src/index.js';

const hotas = new Hotas();
hotas.addEventListener('connect', ({ detail: { part } }) => {
  if (part.part !== 'throttle') return;
  // SW1 (button 6): each press turns the nav lights on, then off
  latch(part, 6, { onChange: (on) => console.log('nav lights', on ? 'on' : 'off') });
  // TGL1 (12 up, 13 down): up = on, down = off, whether the switch springs back or stays
  const bus1 = createSwitchPair();
  part.addEventListener('input', () => {
    const b = part.state.buttons;
    if (bus1.update(b.has(12), b.has(13), performance.now())) console.log('avionics bus 1', bus1.on ? 'on' : 'off');
  });
});
```

`createToggle()` is the plain version: call `t.update(pressed, now)` with each report; it returns true when `t.on`
flips (only on the press edge: holding the button flips it once).

The demo's bindings are one table, `BINDINGS` in `demo/bindings.js`; its Legend lists them under **Controls**:

| Control | In the demo |
| --- | --- |
| POV hat | look around: hold to keep swinging the 3D view; let go and it eases back to straight ahead |
| thumb stick press (4) | view straight ahead at once |
| Pinky switch (6), held | arms the trigger (with **require pinky to arm** ticked, the default), like a safety |
| trigger (1) | radio push-to-talk: **TX** under the 3D view while held, if armed; otherwise **safe**, and nothing happens |
| H2 up / down / left / right | elevator trim nose down / up, rudder trim left / right, while held (shown under the 3D view) |
| SW1-SW6 (6-11), each press | nav lights, beacon, strobes, taxi light, landing light, cabin lights on / off |
| TGL1-TGL4, up / down | avionics bus 1, bus 2, pitot heat (shows only with teaching aids), wing de-ice boots on / off |
| Witch hat (H1) | left free |

Each light or switch shows on the 3D airplane (through the AvioWeave Hangar model's state); the throttle picture has
no lamps, as the real unit has none. The trigger is "push-to-talk" on purpose: the AvioWeave demos are civil.

### Gamepad API fallback

`hotas.useGamepad()` reads both parts as ordinary game controllers (Firefox, Safari, or without WebHID permission).
Read-only like everything else. The axis numbers are what Chromium does for joysticks in general (X = `axes[0]`,
Y = `axes[1]`, Z = 2, Rx = 3, Ry = 4, Rz = 5, Slider = 6, Dial = 7, hat at `axes[9]`), not confirmed on these units.
Chrome shows at most 32 buttons, so the throttle's 33-36 are missing (the demo says so).

## Try the demo

Open the [live demo](https://avioweave.github.io/hotas/), or serve the folder through any web server:

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page fits one screen on a laptop (no page scrolling at 1440x760 or 1280x700; on a phone the pictures stack). On
the left: the **throttle** and the **stick**, drawn live and laid out like the real units (see the two "control by
control" tables). The throttle picture shows the printed scale between the levers (0-100, then the extra zone) with
each lever's notch beside its mark, and dials F and G side-on with grooves that scroll as they turn. Each lever's
mark and power and the engine power are shown in a line under the raw bytes, not on the drawing. The pictures are kept plain: short labels, with state shown by
highlight or rotation. The **Legend** (next to the tools) explains the rest: dashed = behind (trigger I, K1), the
rolling silver wheel, the lever lock (the computer can't read it), and what is not placed or confirmed yet.
Without hardware they are **pretend devices**: drag a lever grip up (forward), drag the stick to tilt it, the twist
dial to twist it, the dials (drag right = clockwise) and thumb sticks; click buttons, hats, toggles, rockers, the slide
switch and the mode knob. The pretend devices are mock HID devices carrying the real units' descriptions, so
everything goes through the same code as real hardware. Under the pictures: the **raw bytes** of each part's last
report (the bytes of the last real change are highlighted), **which byte and bit changed last**, **numbered chips**
for every button, and the tools: **Copy report**, **Calibrate stick**, **Label buttons**, **Moved =** (the jitter
threshold), **Calibrate throttle**, **springs back: F G** (off: F and G read 0-100%) and **link levers** (the software
stand-in for the lever lock).

On the right: the **3D airplane** (the AvioWeave Hangar's Needle trainer; realistic by default, "teaching aids" makes
the surfaces swing further): stick X = ailerons, Y = elevator, twist = rudder, the throttle's levers = engine power
(the propeller speeds up). Below it, tabs: the **Log**, **What the device says** (each part's description in plain
words, with a **Copy** button), **Buttons**, and **What is a HOTAS?**. Nothing is drawn over the 3D view.

Address options: `?mock=1` puts pretend devices behind **Connect** (the real-device code path), `&yoke=1` adds a yoke
"remembered from another AvioWeave page" plus the throttle's settings interface (both must be left alone), `&wrong=1`
makes the first Connect hand over the yoke (the wrong-device message), `?flat=1` acts as if there were no WebGL.

### Hands-on test

1. Open the [live demo](https://avioweave.github.io/hotas/) in Chrome. Click **Connect stick or throttle**
   and pick the stick; click it again and pick the throttle. Only those two should be listed (one entry each). The
   status line should read "Stick: connected · Throttle: connected", and the log should say each layout matches.
2. Leave the stick alone for a few seconds. The "reports" count rises (jitter) but "real changes" should not, and the
   log stays quiet. Tick **log axis moves**, tilt the stick slowly: lines appear about every 1% of travel.
3. Stick: tilt, push/pull and twist. The picture follows, and the 3D ailerons, elevator and rudder move the right way
   (tilt left = left aileron up; pull back = elevator up; twist right = rudder right). Press each hat direction on H1
   and H2: does the lit element match where you pushed? Move the thumb stick: which way does the dot move?
4. Throttle levers: pull a lever fully back: the picture's notch should sit at about mark 13 and read power 0%. Move it
   to printed mark 50, then 100, then each extra line: the readout's mark should match the printed mark within a few,
   and power read 100% at mark 100, then "100% + extra (1st line)" / "(2nd line)". Repeat with the other lever. Tick
   **link levers** and move only the left lever.
5. Turn dials F, G, RTY3 and RTY4: each drawing should turn the way it looks from your seat. Press F and G: the cap
   lights while the pointer stays put. Roll the silver wheel on the left lever up and down: its stripes scroll that way.
6. Stick: click **Label buttons** and fix the hat names if the directions differ; press anything that logs
   "button 15", "16" or "17" and note where it is.
7. Make the buttons do things (see "Making buttons do things"): hold the POV hat (the view swings; let go and it eases
   back), press the thumb stick in (straight ahead at once), squeeze the trigger alone ("safe") and with the pinky
   switch held ("TX"), hold H2 (trim shows under the 3D view), press SW1-SW6 and flip TGL1-TGL4 (the airplane's lights
   change).
8. Click **Calibrate stick** and follow the 11 steps, then **Calibrate throttle** (18 steps). Each moves on by itself.
9. Click **Copy report** and paste it into a message (it carries both descriptions, the last reports, your labels and
   the log).
10. Reload: both parts should come back without a click. Click **Forget all**, reload, click **Use as game
    controller** and move the stick: a "(game controller)" stick should appear and fly the airplane. Move a throttle
     lever too. Click **Copy report** again.
11. Optional: on Windows or Linux, repeat steps 1-5.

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
| `src/protocol.js` | the facts: USB ids, both layouts, both button maps |
| `src/hid-layout.js` | reads any HID description into a layout; decodes, encodes, names changed bits; "What the device says" text |
| `src/descriptors.js` | both parts' descriptions as objects; layout checks |
| `src/hotas.js` | `Hotas`: chooser, reconnect, plug-in events, shared-origin rules, Gamepad fallback, forget |
| `src/hotas-part.js` | `HotasPart`: one part's values, events, calibration, labels, smoothing |
| `src/jitter.js` | when an axis really moved; smoothing |
| `src/axes.js` | raw number -> value, with dead zones |
| `src/throttle-controls.js` | the throttle's buttons -> mode knob, slide switch, hats, toggles ...; dial readings |
| `src/lever-scale.js` | raw lever count -> the throttle's printed scale (mark, power, extra zone) |
| `src/calibration.js` | the auto-advancing calibration steps |
| `src/hotas-part.js` (glitch filter) | ignores impossible reports and button changes shorter than 20 ms (see "Ghost presses") |
| `src/toggle.js` | `createToggle`, `createSwitchPair`, `latch`: momentary buttons as on / off switches, debounced |
| `src/gamepad.js` | Gamepad API helpers |
| `src/report-text.js` | the Copy report text |
| `src/mock.js` | pretend devices for tests and the demo |
| `demo/` | the demo page: `main.js`, `stick-picture.js`, `throttle-picture.js`, `bindings.js` (what the buttons do), `raw-view.js`, `labels.js`, `airplane.js`, `scene3d.js`, `style.css`, `vendor/` |
| `scripts/sync-hangar.mjs` | copies the installed AvioWeave Hangar into `demo/vendor/avioweave-hangar/` |

## Tests

```sh
npm test                                                     # unit tests (node --test test/*.test.mjs)
python3 -m http.server 8765 &                                # then, with Playwright installed somewhere:
NODE_PATH=<node_modules with playwright> node test/browser-demo.mjs http://127.0.0.1:8765/ shots/
```

The unit tests cover both layouts (including a hand-made 13-byte throttle report), jitter (a ±30-count noisy 16-bit
stream stays quiet, a slow drift still registers), both calibrations, the throttle's printed scale (each measured
point), dials and their presses, mode knob, slide switch and hats, both pictures' hit areas (each control's area hits
its own button, no two areas overlap, the rockers' halves, the dials turn clockwise, the hats light the right element,
each lever's notch sits beside its mark, the stick's confirmed layout, two-stage levers), the toggle helpers (edges
and debounce), the glitch filter (replays of the real throttle's ghost reports, including its raw all-on frames:
zero presses, zero binding changes, no lever or axis jumps), the demo's bindings (look around, arming, latched lights, trim), the shared-origin device rules, the Gamepad fallback, Copy report and the
read-only rule. The browser test drives the demo page: pictures, 3D surfaces and propeller, raw bytes and changed
bits, the printed scale (canvas pixels), the rolling wheel, the Legend, the bindings (the camera swings, the trigger
needs the pinky switch, switches light the 3D airplane), ignored ghost reports and Copy raw log, labels, calibration, wrong devices, and the layout at 1440x760, 1280x700 and
phone width.

The 3D airplane comes from the AvioWeave Hangar (a dev dependency, pinned to a tag). To update it: change the tag in
`package.json`, then `npm install && npm run sync-hangar`; `test/hangar-sync.test.mjs` fails if the copy drifts.

## Where the facts come from

This is what the real units reported, plus publicly available information. Written from facts only ("white room"):
no code was copied from anywhere, and we did not and will not reverse engineer the maker's software.

- **The real units** (stick and throttle), read with the AvioWeave USB tester on macOS + Chrome: both descriptions,
  the throttle's control map and layout, the stick's main controls and their places, the lever and dial directions,
  the printed scale (by eye), the jitter. These are the only sources treated as fact.
- **USB-IF, "Device Class Definition for HID 1.11" and "HID Usage Tables"**: how descriptors, usages, hats and bit
  packing work.
- **Hints only, not confirmed** (the names kept for the stick's buttons 15-17, and that Rx / Ry is the thumb
  stick):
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
