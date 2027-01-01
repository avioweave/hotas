# Audit: live demo, hardware mapping, sim/controls wiring (Jan 2027)

Scope: verified the live Pages demo in a real headless browser with mocked WebHID (no real stick/
throttle available to this session), checked the documented axis/button mapping against the
README's hardware facts, checked whether `avioweave/controls` and `avioweave/sim` actually consume
this library, and ran both test suites. No real bugs found; this file records the verification and
the genuinely open hardware questions that still need Lewis.

## Verified

- **Unit tests**: `npm test` — 85 tests, 84 pass, 1 skipped (environment-gated), 0 fail. Covers the
  ghost-input filter (one byte reading 0xFF for exactly one report is dropped, a real 0xFF must
  hold 2+ reports — replay-tested against Lewis's own raw frames), lever-scale mapping
  (printed mark 13/50/100/extra-line points), toggle/latch helpers, calibration steady-band.
- **Live Pages demo** (`https://avioweave.github.io/hotas/?mock=1`): loads clean, zero console
  errors/unhandled rejections. Pretend stick and pretend throttle both connect, dragging/clicking
  drives the picture and the 3D airplane, button log records real-looking events (e.g. "throttle:
  button 34 (mode M1) pressed").
- **Full browser-demo suite against the live site**: `test/browser-demo.mjs` — 131/131 passed
  (chooser filters on both ids + Joystick collection only, wrong-device handling, shared-origin
  filtering, unplug/replug with no click, Gamepad path with axes-by-usage-index, throttle layout
  match, `?flat=1`, phone width, "no page errors").
- **Axis/button mapping vs README**: matches the documented layout — stick report id 0, 11 bytes
  (X 0-15, Y 16-31, Rz 32-43, hat 44-47, buttons 1-17 at bit 47+n, Rx byte 9, Ry byte 10); throttle
  report id 0, 13 bytes (X/Y levers, buttons 1-36 at bit 19+n, Z/Rx/Rz/Ry/Slider/Dial at bytes
  7-12). Ghost-byte filter and settle time (20 ms) match the README's device-glitch note.
- **Wired into the org**: `avioweave/controls` has a real `hotasAdapter` in
  `src/devices/families.js` covering both `hotas-stick` and `hotas-throttle` classes with the full
  axis/button set (`axis:roll`, `axis:pitch`, `axis:twist`, thumb axes, hat, buttons 1-17 for the
  stick; levers, dial-f/g, rty3/rty4 for the throttle) — not vendored-but-unused. Consumed
  end-to-end by `avioweave/sim`'s `web/js/controls-bridge.js` (live and tested against
  `avioweave.github.io/sim/`, see that repo's own AUDIT.md).

## Needs Lewis (not guessed)

- **Stick H1/H2 hat-cluster direction order and buttons 15-17 are still unconfirmed** — the
  README/skill already mark these as open; re-stating so they aren't lost, not a new finding from
  this pass.
- **Printed lever-scale map (mark 13/50/100/extra-line points) is per-his-unit, by eye, not a
  manufacturer spec** — if he ever re-measures more precisely or another unit's printed scale
  differs, `src/lever-scale.js`'s hardcoded points would need updating; flagging so a future pass
  doesn't assume the current numbers are exact.
- **Gamepad axis indexes and Windows/Linux are unverified** beyond the one macOS+Chrome session;
  the Gamepad path also permanently caps at 32 buttons (Chromium `kButtonsLengthCap`), so
  throttle buttons 33-36 are unreachable there — a browser limit, not a library bug.

No code changes were made in this pass — the library, demo, and its upstream consumers are all
working as documented.
