// scene3d.js - the demo's 3D view: Needle (the AvioWeave Hangar's low-wing trainer, vendored in
// demo/vendor/avioweave-hangar/ by `npm run sync-hangar`) parked on a concrete apron in daylight, seen from behind
// and a little to the left so the ailerons, the elevator and the rudder are all in sight:
//   stick X = ailerons (roll), stick Y = elevator (pitch), stick twist = rudder, throttle = engine (propeller speed).
// Realistic by default (the hangar's 'sim' mode); "teaching aids" switches to its 'demo' mode, where the surfaces
// swing further so they are easier to see. No text is drawn over the view. Adapted from the AvioWeave Rudder
// Pedals demo. Returns null when the browser has no WebGL.
import * as THREE from 'three';
import { buildNeedle, LIVERY_PRESETS } from './vendor/avioweave-hangar/src/index.js';
import { sceneState } from './airplane.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createView3d(canvas) {
  if (!webglAvailable()) return null;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9d3ea);
  scene.fog = new THREE.Fog(0xb9d3ea, 40, 120);
  const camera = new THREE.PerspectiveCamera(30, 1.6, 0.3, 300);
  const hemi = new THREE.HemisphereLight(0xe8f1fb, 0x6b6e70, 1.5);
  const sun = new THREE.DirectionalLight(0xfff6e8, 2.1); sun.position.set(-8, 14, 5);
  const fill = new THREE.DirectionalLight(0xdfe8f5, 0.45); fill.position.set(6, 3, -8);
  scene.add(hemi, sun, fill);

  // the device demos keep the classic red and navy stripes (LIVERY_PRESETS[1]); realistic ('sim') by default
  const plane = buildNeedle({ ...LIVERY_PRESETS[1], level: 'high', mode: 'sim', jacks: false });
  plane.update({ gear: { nose: 1, left: 1, right: 1 }, instant: true }, 0);
  scene.add(plane.group);

  // concrete apron with joints and a yellow taxi line
  const tex = document.createElement('canvas'); tex.width = tex.height = 1024;
  {
    const g = tex.getContext('2d');
    g.fillStyle = '#a9a8a3'; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 9000; i++) { const s = Math.random() * 40 + 130 | 0; g.fillStyle = `rgba(${s},${s},${s - 4},0.18)`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
    g.strokeStyle = 'rgba(70,70,68,0.55)'; g.lineWidth = 3;
    for (let p = 0; p <= 1024; p += 128) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 1024); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(1024, p); g.stroke(); }
    g.fillStyle = '#e3b21c'; g.fillRect(508, 0, 8, 1024);
  }
  const floorTex = new THREE.CanvasTexture(tex); floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = plane.groundY - 0.002; scene.add(ground);
  const far = new THREE.Mesh(new THREE.CircleGeometry(160, 48), new THREE.MeshStandardMaterial({ color: 0x7d8a5c, roughness: 1 }));
  far.rotation.x = -Math.PI / 2; far.position.y = plane.groundY - 0.02; scene.add(far);
  const sh = document.createElement('canvas'); sh.width = sh.height = 128;
  { const g = sh.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(plane.bounds.span * 0.9, plane.bounds.length * 0.9, 1); shadow.position.set(0, plane.groundY + 0.003, -0.3); scene.add(shadow);

  const VIEWS = {
    // behind and above, a little to the left: ailerons, elevator and rudder all in sight
    rear: { target: new THREE.Vector3(0, 0.7, 0.3), dir: new THREE.Vector3(-0.35, 0.45, 0.82).normalize(), fit: 0.95 },
    // front left: the propeller and the cabin
    front: { target: new THREE.Vector3(0, 0.6, 0), dir: new THREE.Vector3(-0.66, 0.3, -0.69).normalize(), fit: 0.85 },
  };
  let view = 'rear';
  // look: { yaw, pitch } degrees from the POV hat (demo/bindings.js). The camera swings round the airplane: yaw + =
  // the view turns right, pitch + = it looks up (the camera drops; never below the apron).
  const look = { yaw: 0, pitch: 0 };
  const lookDir = (v) => {
    const el = Math.asin(v.dir.y), az = Math.atan2(v.dir.x, v.dir.z);
    const e = Math.max(0.03, Math.min(1.45, el - (look.pitch * Math.PI) / 180)), z = az - (look.yaw * Math.PI) / 180;
    return new THREE.Vector3(Math.sin(z) * Math.cos(e), Math.sin(e), Math.cos(z) * Math.cos(e));
  };
  function place() {
    const v = VIEWS[view];
    const vfov = (camera.fov * Math.PI) / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const d = Math.max(2.6 / Math.tan(vfov / 2), (plane.bounds.span / 2 + 0.4) / Math.tan(hfov / 2)) * v.fit;
    camera.position.copy(v.target).addScaledVector(lookDir(v), d);
    camera.lookAt(v.target);
    camera.updateProjectionMatrix();
  }
  function resize() {
    const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    place();
  }
  new ResizeObserver(resize).observe(canvas);

  let airplane = null, last = performance.now(), raf = 0;
  function render() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    if (airplane) plane.update(sceneState(airplane), dt);
    renderer.render(scene, camera);
    const v = plane.view;
    Object.assign(api.state, { frames: api.state.frames + 1, rpm: v.rpm, surfaceDeg: { ...v.surfaceDeg }, shownDeg: { ...(v.shownDeg || {}) }, mode: plane.mode, view, lights: { ...v.lights }, lit: { ...v.lit }, pitotHeat: v.pitotHeat, deIce: v.deIce, trim: v.trim });
  }
  function loop() { render(); raf = requestAnimationFrame(loop); }

  const api = {
    plane, scene, camera, renderer, canvas,
    state: { frames: 0, view, look: { yaw: 0, pitch: 0 } },
    sync(a) { airplane = a; },
    /** Teaching aids: the hangar's demo mode (control surfaces swing further). Off = realistic. */
    setTeaching(on) { plane.setMode(on ? 'demo' : 'sim'); },
    setView(v) { view = VIEWS[v] ? v : 'rear'; api.state.view = view; resize(); },
    /** Swing the camera: { yaw, pitch } in degrees (0, 0 = the view's own direction). */
    setLook(l) {
      if (l.yaw === look.yaw && l.pitch === look.pitch) return;
      look.yaw = l.yaw; look.pitch = l.pitch; place();
      api.state.look = { ...look }; api.state.cameraAt = camera.position.toArray().map((x) => +x.toFixed(3));
    },
    /** Draw one frame now (tests); dt = seconds to advance. */
    render(dt) { if (dt != null) last = performance.now() - dt * 1000; render(); return api.state; },
    resize,
    start() { if (!raf) loop(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
  resize();
  return api;
}
