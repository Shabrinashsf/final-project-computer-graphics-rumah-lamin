import './style.css';
import './ui/ui.css';
import {
  ACESFilmicToneMapping, AgXToneMapping, DirectionalLight, Euler, Fog, HemisphereLight, NeutralToneMapping, PCFShadowMap,
  Box3, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { assemble } from './viewer/assemble.js';
import { makeAnchorHelpers, makeColliderHelpers, preparePlaceholderMaterials, setHighlight } from './viewer/debug.js';
import { runCheck } from './viewer/report.js';
import { loadHotspots, makeHotspotMarkers } from './viewer/hotspots.js';
import { PLAYER, createPlayerState, stepPlayer } from './walk/collision.js';
import { createFlashlight, setFlashlight } from './walk/flashlight.js';
import { createGait, gaitPose, gaitPreset, stepGait } from './walk/gait.js';
import { applyPose, createBlobShadow, createCharacter, placeBlobShadow } from './walk/character.js';
import {
  PERSPECTIVE_LABEL, RIG, createTpp, fppEye, groundBelow, nextPerspective, stepSpectator, stepTpp,
} from './walk/camera-rig.js';
import { createGovernor } from './viewer/perf.js';
import { createEnvironment } from './viewer/environment.js';
import { LAMP, createLampLights, disposeLampLights, updateLamps, setLamps, refreshShadows, shadowCount } from './viewer/lamps.js';
import { loadKoleksi, makeTargets } from './viewer/koleksi.js';
import { createHud, isTypingTarget } from './ui/hud.js';
import { createLoading } from './ui/loading.js';
import { createTouchControls } from './ui/touch.js';
import { roomAt } from './ui/rooms.js';
import { createMinimap } from './ui/minimap.js';
import { createInfo, makeBlockedTest } from './ui/info.js';
import { buildItems } from './ui/items.js';
import { qualityPlan } from './ui/settings.js';

const app = document.getElementById('app');
const $ = (id) => document.getElementById(id);

// High-DPI screens are capped at 1.5x: 2x is 78 % more pixels for hardly any visible gain. 'high-performance'
// asks laptops with two GPUs for the discrete one.
const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = SRGBColorSpace;
// AgX: wood stays brown (ACES pushed it to orange), the sky and white ornaments roll off softly. ?tm=aces|neutral
// switches the curve for comparison (set before any shader compiles: it is part of every program).
const TM = { aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping };
renderer.toneMapping = TM[new URLSearchParams(location.search).get('tm')] ?? AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
app.prepend(renderer.domElement);

const scene = new Scene();
scene.fog = new Fog(0x87ceeb, 60, 380);   // colour: the sky's horizon haze (environment.js); ends before the far plane

const camera = new PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 400);
camera.position.set(28, 14, 32);
scene.add(camera); // so lights attached to the camera (flashlight) are part of the scene

const hemi = new HemisphereLight(0xcfe8ff, 0x6b5b45, 1.0);
scene.add(hemi);
const sun = new DirectionalLight(0xfff1d6, 2.6);
sun.position.set(25, 40, 30);
sun.target.position.set(0, 2, -3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);   // 3 cm per texel over the 64 m x 48 m the house covers; 4096 would be 64 MB of video memory
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 24, bottom: -24, near: 1, far: 120 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.autoUpdate = false; // the house is static: render the sun's shadow map only when something changes
scene.add(sun, sun.target);
// sky background, environment light (from that sky) and the far ground, all prepared once before any shader compiles
const env = createEnvironment(renderer, scene, { sunDirection: sun.position.clone().sub(sun.target.position) });

// Day / night. At night the sky goes dark, the sun becomes a dim blue moon and the lanterns carry the light.
// env: intensity of the sky light probe (environment.js); the hemisphere light is lowered by day so the
// two together give about the old ambient level (the kolong and the interior must not wash out).
const SKY = {
  day: { hemi: 0.55, env: 1.0, sun: 2.6, sunColor: 0xfff1d6, exposure: 1.25 },
  night: { hemi: 0.18, env: 0.05, sun: 0.35, sunColor: 0x9fb6ff, exposure: 1.3 },
};
function setNight(on) {
  const s = on ? SKY.night : SKY.day;
  env.setNight(on, { environmentIntensity: s.env });
  hemi.intensity = s.hemi;
  sun.intensity = s.sun;
  sun.color.set(s.sunColor);
  renderer.toneMappingExposure = s.exposure;
}

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 3, -3);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.495;
orbit.update();

// ---------------------------------------------------------------- walk mode
const pointer = new PointerLockControls(camera, renderer.domElement);
let walking = false;
let player = createPlayerState();
const keys = new Set();
let colliders = [];
let savedOrbit = null;
const modeInfo = $('mode-info');
const crosshair = $('crosshair');

// Perspectives while walking (V cycles them, or the HUD buttons): first person, third person (camera
// orbits the character with the mouse) and a free-flying spectator (the character stays where it was).
let perspective = 'fpp';
let gait = createGait({ yaw: Math.PI });   // the character's gait, heading, jump and step smoothing
const tpp = createTpp();
let flyPos = null;                         // spectator camera position
const character = createCharacter();
const blob = createBlobShadow();
scene.add(character.root, blob);
const perspEl = $('persp');
// the help line under the visitor bar
const MODE_TEXT = {
  orbit: 'Seret untuk memutar · klik benda untuk info · F: jalan',
  fpp: 'Klik untuk melihat sekitar · WASD jalan · Shift lari · Spasi lompat · E info · V perspektif · F orbit · Esc menu',
  tpp: 'Klik, lalu mouse memutar kamera · WASD jalan · Shift lari · Spasi lompat · E info · V perspektif · F orbit',
  spectator: 'Klik untuk melihat sekitar · WASD terbang · Spasi naik · Q turun · Shift cepat · V perspektif · F orbit',
};
let helpTimer = 0, helpText = '';
const helpBtn = $('ui-btn-help');
function showHelp(text = helpText, ms = 12000) {
  helpText = text;
  modeInfo.textContent = text;
  modeInfo.classList.remove('is-faded');
  helpBtn?.setAttribute('aria-pressed', 'true');
  clearTimeout(helpTimer);
  helpTimer = setTimeout(hideHelp, ms);   // gone after a while; a mode change or the ? button shows it again
}
function hideHelp() { clearTimeout(helpTimer); modeInfo.classList.add('is-faded'); helpBtn?.setAttribute('aria-pressed', 'false'); }
const toggleHelp = () => (modeInfo.classList.contains('is-faded') ? showHelp(helpText, 30000) : hideHelp());
helpBtn?.addEventListener('click', () => { toggleHelp(); helpBtn.blur(); });
// a short notice at the bottom (quality lowered, ...)
let toastTimer = 0;
function toast(text, ms = 7000) {
  const t = $('ui-toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
const MODE_TEXT_TOUCH = {
  orbit: 'Seret untuk memutar · cubit untuk zoom · ketuk penanda untuk info',
  fpp: 'Stik untuk jalan · seret layar untuk melihat · ketuk penanda untuk info',
  tpp: 'Stik untuk jalan · seret layar untuk memutar kamera · ketuk penanda untuk info',
  spectator: 'Stik untuk terbang · Lompat untuk naik · seret layar untuk melihat',
};
// touch screens: stick, jump, run and a drag to look (src/ui/touch.js); the drag turns the camera like the mouse does
function touchLook(dx, dy) {
  euler.setFromQuaternion(camera.quaternion, 'YXZ');
  const k = 0.0045 * pointer.pointerSpeed;
  euler.y -= dx * k;
  euler.x -= dy * k * (invertY ? -1 : 1);
  euler.x = Math.max(Math.PI / 2 - pointer.maxPolarAngle, Math.min(Math.PI / 2 - pointer.minPolarAngle, euler.x));
  camera.quaternion.setFromEuler(euler);
  needsRender = true;
}
const touch = createTouchControls({ host: $('app'), canvas: renderer.domElement, look: touchLook });
function setPerspective(p) {
  perspective = p;
  needsRender = true;
  // third person: limit how far the camera may look down / up (it orbits the character)
  pointer.minPolarAngle = p === 'tpp' ? Math.PI / 2 - RIG.pitchMax : 0;
  pointer.maxPolarAngle = p === 'tpp' ? Math.PI / 2 - RIG.pitchMin : Math.PI;
  if (p === 'tpp') {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    euler.x = Math.max(RIG.pitchMin, Math.min(RIG.pitchMax, euler.x));
    camera.quaternion.setFromEuler(euler);
    tpp.pivot = null; tpp.dist = null;
  }
  if (p === 'spectator') {
    flyPos = DEBUG.fly ?? { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    DEBUG.fly = null;
  }
  character.root.visible = walking && p !== 'fpp';
  blob.visible = walking;
  for (const b of perspEl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.persp === p));
  showHelp((touch.enabled ? MODE_TEXT_TOUCH : MODE_TEXT)[walking ? p : 'orbit']);
  hud?.setMode(walking ? p : 'orbit');
  info?.modeChanged();
}
for (const b of perspEl.querySelectorAll('button')) b.addEventListener('click', () => {
  // on a phone the bar shows only the current perspective: tapping it goes to the next one
  if (walking) setPerspective(matchMedia('(max-width: 520px)').matches && b.dataset.persp === perspective ? nextPerspective(perspective) : b.dataset.persp);
  b.blur();
});

// Flashlight (walk mode only): L or the HUD button toggles it.
const flashlight = createFlashlight(camera);
const flashBtn = $('btn-flashlight');
function toggleFlashlight(on = !flashlight.visible) {
  setFlashlight(flashlight, walking && on);
  flashBtn.title = `Senter: ${flashlight.visible ? 'nyala' : 'mati'} (L)`;
  flashBtn.setAttribute('aria-pressed', String(flashlight.visible));
}
flashBtn.addEventListener('click', () => {
  toggleFlashlight();
  flashBtn.blur(); // keep F / L / Space going to the page
});

function setMode(walk) {
  walking = walk;
  needsRender = true;
  governor?.reset();
  if (walk) {
    savedOrbit = { pos: camera.position.clone(), target: orbit.target.clone() };
    orbit.enabled = false;
    player = createPlayerState(DEBUG.at ?? undefined);
    gait = createGait({ yaw: Math.PI });   // facing -Z, like the camera
    camera.rotation.set(0, 0, 0, 'YXZ'); // facing -Z
    if (DEBUG.view) camera.rotation.set(DEBUG.view[1], DEBUG.view[0], 0, 'YXZ');
    camera.position.set(player.position.x, player.position.y + PLAYER.eye, player.position.z);
  } else {
    if (pointer.isLocked) pointer.unlock();
    keys.clear();
    if (savedOrbit) {
      camera.position.copy(savedOrbit.pos);
      orbit.target.copy(savedOrbit.target);
    }
    orbit.enabled = true;
    orbit.update();
  }
  crosshair.hidden = !walk;
  $('ui-btn-home').hidden = walk;
  if (!walk) { minimap.update(0, 0, 0, false); $('ui-room').hidden = true; roomShown = null; $('ui-start').hidden = true; }
  touch.show(walk);
  flashBtn.hidden = !walk;
  perspEl.hidden = !walk;
  setPerspective(perspective);
  toggleFlashlight(false); // always start a walk with the light off; switch it off when leaving
}

let hotspotGroup = null;   // the old sphere markers (developer section; the pins of src/ui/info.js replace them)

// ---- info (src/ui/info.js): hotspots and collection pieces as one list, with pins, a highlight, a card and the full panel.
// Orbit: hover highlights, click opens. Walk: aim with the crosshair within reach, E opens (again: the full panel).
const INFO_REACH = 3.5;                             // m, how close a walker must be to read a piece
const koleksiEl = $('koleksi');
let koleksiData = { alias: {}, items: {} }, koleksiTargets = [];
let blocked = () => false;                          // occlusion test (set once the house is loaded)
// The roofs are not colliders. Each roof is approximated by its world box: a sight line that crosses the box's lowest
// height (the eaves) inside its footprint went through that roof. Cheap (a few comparisons) and enough to keep the pins
// and the hover of the pieces inside from showing through the roof when orbiting above. Hidden roofs (?noroof) do not count.
let roofs = [];                                     // [{ group, box }]
function roofBlocked(a, b) {
  for (const { group, box } of roofs) {
    if (!group.visible) continue;
    const eave = box.min.y;
    if ((a.y - eave) * (b.y - eave) >= 0) continue;  // both ends above, or both below the eaves
    const t = (eave - a.y) / (b.y - a.y);
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z) return true;
  }
  return false;
}

// In walk mode the pointer is locked to the canvas, so the wheel never reaches the panel: while a panel is open, the wheel scrolls it.
window.addEventListener('wheel', (e) => {
  if (!info.panelOpen() || !pointer.isLocked) return;
  koleksiEl.querySelector('.k-body')?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 32 : 1) });   // the body scrolls, the header stays
  e.preventDefault();
}, { passive: false });

renderer.domElement.addEventListener('click', (e) => {
  if (walking) {
    if (!pointer.isLocked && !touch.enabled) pointer.lock();   // a touch screen has no pointer lock: it drags instead
    return;
  }
  hud.closeSettings();
  info.click(e);
});

// Esc while the pointer is locked only unlocks it (the browser keeps the key): then the card / panel gets the focus so
// its buttons can be used, or, with nothing open, the settings open (a pause menu). Locking again closes the settings.
pointer.addEventListener('unlock', () => {
  keys.clear();
  if (!walking) return;
  if (info.isOpen()) info.focusCard(); else hud.openSettings(true);   // Esc in a walk is a pause menu: the panel says so
});
pointer.addEventListener('lock', () => { hud.closeSettings(); needsRender = true; });

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (!hud.closeSettings()) info.escape();
    return;
  }
  if (isTypingTarget(e.target)) return;    // arrows / letters in a settings control stay there
  if (e.code === 'KeyI' && !e.repeat && !e.ctrlKey && !e.metaKey) { hud.toggleInfo(); return; }
  if (e.code === 'KeyV' && !e.repeat && walking) { setPerspective(nextPerspective(perspective)); return; }
  if (e.code === 'KeyE' && !e.repeat && walking && perspective !== 'spectator') { info.pressE(); return; }
  if (e.code === 'KeyF' && !e.repeat) { setMode(!walking); return; }
  if (e.code === 'KeyH' && !e.repeat) { toggleHelp(); return; }
  if (e.code === 'KeyR' && !e.repeat && !walking) { goHome(); return; }
  if (e.code === 'KeyG' && !e.repeat) { toggleFullscreen(); return; }
  if (e.code === 'KeyM' && !e.repeat && walking) { hud.set('minimap', !hud.settings.minimap); return; }
  if (e.code === 'KeyL' && !e.repeat && walking) { toggleFlashlight(); return; }
  if (walking) {
    keys.add(e.code);
    if (e.code === 'Space' || (perspective === 'spectator' && e.ctrlKey)) e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
$('ui-mode')?.addEventListener('click', (e) => { setMode(!walking); e.currentTarget.blur(); });
window.addEventListener('blur', () => keys.clear());

function goHome() {
  if (walking) return;
  camera.position.copy(homeView.pos);
  orbit.target.copy(homeView.target);
  orbit.update();
  needsRender = true;
}
$('ui-btn-home').addEventListener('click', (e) => { goHome(); e.currentTarget.blur(); });
const fullBtn = $('ui-btn-full');
function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
}
if (document.fullscreenEnabled) {
  fullBtn.hidden = false;
  fullBtn.addEventListener('click', () => { toggleFullscreen(); fullBtn.blur(); });
  document.addEventListener('fullscreenchange', () => { fullBtn.setAttribute('aria-pressed', String(!!document.fullscreenElement)); needsRender = true; });
}
// the room the visitor is in (the body in first and third person, the camera for the spectator), shown top right
const minimap = createMinimap($('app'));
let roomShown = null;
function updateRoom() {
  const mapAt = perspective === 'spectator' ? camera.position : player.position;
  euler.setFromQuaternion(camera.quaternion, 'YXZ');
  minimap.update(mapAt.x, mapAt.z, euler.y, walking && hud.settings.minimap !== false);
  const at = perspective === 'spectator' ? camera.position : player.position;
  const room = roomAt(at.x, at.z);
  if (room === roomShown) return;
  roomShown = room;
  const chip = $('ui-room');
  chip.hidden = !room;
  if (!room) return;
  chip.textContent = '';
  const small = document.createElement('small'); small.textContent = 'Kamu di';
  chip.append(small, room);
  chip.style.setProperty('--ui-room-top', `${$('hud').getBoundingClientRect().bottom - app.getBoundingClientRect().top + 8}px`);
  chip.style.animation = 'none'; void chip.offsetWidth; chip.style.animation = '';   // play the fade-in again
}
// "click to start walking" until the mouse is captured (a touch screen has no capture)
function updateStartHint() {
  const show = walking && !touch.enabled && !pointer.isLocked && !hud.settingsOpen && !info.isOpen();
  const el = $('ui-start');
  if (el.hidden === show) el.hidden = !show;
}
const euler = new Euler(0, 0, 0, 'YXZ');
const prevFeet = { x: 0, y: 0, z: 0 };
function updateWalk(dt) {
  euler.setFromQuaternion(camera.quaternion, 'YXZ');
  const yaw = euler.y, pitch = euler.x;
  const live = pointer.isLocked || touch.enabled;   // keys only count while the mouse is captured (a touch screen has no keys: its own controls)
  const key = (...codes) => (live && codes.some((c) => keys.has(c)) ? 1 : 0);
  const ts = touch.state;
  if (touch.enabled && (ts.x || ts.y) && info.cardOpen()) info.close();   // the card is a sheet over the stick: moving away closes it
  const fwd = Math.max(-1, Math.min(1, key('KeyW') - key('KeyS') + ts.y)), right = Math.max(-1, Math.min(1, key('KeyD') - key('KeyA') + ts.x));
  const run = key('ShiftLeft', 'ShiftRight') === 1 || (touch.enabled && touch.running);
  const drive = perspective !== 'spectator' && !DEBUG.pose;   // the spectator leaves the character where it is
  const input = { forward: drive ? fwd : 0, right: drive ? right : 0, jump: gait.fireJump, run, yaw };
  prevFeet.x = player.position.x; prevFeet.y = player.position.y; prevFeet.z = player.position.z;
  player = stepPlayer(player, input, colliders, dt);
  const p = player.position;

  // the body's heading: the view direction in first person; in third person it turns towards where it walks
  let face = null;
  if (perspective === 'fpp') face = yaw + Math.PI;
  else if (perspective === 'tpp' && (input.forward || input.right)) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    face = Math.atan2(-sy * input.forward + cy * input.right, -cy * input.forward - sy * input.right);
  }
  if (DEBUG.pose) {
    gait = gaitPreset(DEBUG.pose.kind, DEBUG.pose.x);
    gait.yaw = gait.moveYaw = DEBUG.face ?? yaw + Math.PI;
  } else {
    stepGait(gait, {
      dx: p.x - prevFeet.x, dz: p.z - prevFeet.z, y: p.y, vy: player.velocity.y, onGround: player.onGround,
      wantJump: drive && (key('Space') === 1 || ts.jump), face,
    }, dt);
  }
  const lift = DEBUG.pose?.kind === 'jump' ? Math.max(0, 6.5 * DEBUG.pose.x - 11 * DEBUG.pose.x ** 2) : 0;   // ?pose=jump: show it in the air
  const bodyY = p.y + gait.yOff + lift;

  if (perspective === 'fpp') {
    const e = fppEye(p, gait, yaw, headBob);
    camera.position.set(e.x, e.y + lift, e.z);
  } else if (perspective === 'tpp') {
    const c = stepTpp(tpp, { x: p.x, y: bodyY + RIG.pivot, z: p.z }, yaw, pitch, colliders, dt);
    camera.position.set(c.x, c.y, c.z);
  } else {
    flyPos = stepSpectator(flyPos, {
      forward: fwd, right, fast: run,
      up: Math.max(key('Space', 'KeyE'), ts.jump ? 1 : 0) - key('KeyQ', 'ControlLeft', 'ControlRight'),
    }, yaw, pitch, dt);
    camera.position.set(flyPos.x, flyPos.y, flyPos.z);
  }

  character.root.position.set(p.x, bodyY, p.z);
  character.root.rotation.y = gait.yaw;
  if (character.root.visible) applyPose(character, gaitPose(gait));
  const ground = player.onGround ? p.y + gait.yOff : groundBelow(colliders, p.x, p.z, p.y + 0.01);
  blob.visible = ground > -Infinity;
  if (blob.visible) placeBlobShadow(blob, p.x, ground, p.z, bodyY);
}

// ---------------------------------------------------------------- performance
// If frames stay slow the viewer lowers its own quality, one step per second or so: first the lamp
// shadows (the biggest saving), then the resolution. ?perf=off keeps it from doing that (for benchmarks).
function setResolution(ratio) {
  renderer.setPixelRatio(ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  needsRender = true;
}
let governorOn = params0().get('perf') !== 'off';   // the quality setting turns it off for Tinggi / Rendah
// The lantern lights: one per lantern (18, every closed room's lanterns cast shadows) is the default; the pool of 4 near the visitor is the cheaper tier.
function rebuildLamps() {
  disposeLampLights(lampLights);
  lampLights = createLampLights(scene, lampPositions, orbit.target);
  applyOptions();
}
const governor = params0().get('perf') === 'off' ? { tick: () => null, reset() {} } : createGovernor([
  { name: 'lamp pool (4 lights near you)', applicable: () => !LAMP.pool && !LAMP.merge && lampLights.length > 0, apply: () => { LAMP.pool = true; rebuildLamps(); } },
  { name: 'lamp shadows off', applicable: () => $('opt-lamp-shadows').checked, apply: () => { $('opt-lamp-shadows').checked = false; applyOptions(); } },
  { name: 'resolution 1x', applicable: () => renderer.getPixelRatio() > 1, apply: () => setResolution(1) },
  { name: 'resolution 0.75x', applicable: () => renderer.getPixelRatio() > 0.75, apply: () => setResolution(0.75) },
]);
function showAuto({ step, avg }) {
  let el = $('auto-info');
  if (!el) {
    el = document.createElement('div');
    el.id = 'auto-info'; el.className = 'dim';
    checkEl.appendChild(el);
  }
  el.textContent = `Auto: ${step} (frames took ${avg.toFixed(0)} ms on average)`;
  const said = { 'lamp pool (4 lights near you)': 'cahaya lampu disederhanakan', 'lamp shadows off': 'bayangan lampu dimatikan', 'resolution 1x': 'resolusi diturunkan', 'resolution 0.75x': 'resolusi diturunkan lagi' }[step];
  toast(`Gambar tersendat, jadi ${said ?? 'kualitas diturunkan'} otomatis. Atur di Pengaturan › Kualitas.`);
  governor.reset();
}
function params0() { return new URLSearchParams(location.search); }

// ---------------------------------------------------------------- load
const checkEl = $('check');
let ready = false;         // nothing is drawn before the lights are set up and every shader is compiled (load())
let needsRender = true;   // set by anything that changes the picture; the loop renders once and clears it
let placeholderGroups = [];
let lampLights = [];
let lanternCount = 0;
let lampPositions = [];
let lampCores = [];
let helpers = {};
let highlightEntries = [];

// ---------------------------------------------------------------- visitor UI (src/ui)
// The settings (stored in localStorage, 'lamin.settings') are applied here; URL options below still override them.
let headBob = 1, invertY = false;
{
  // invert Y: PointerLockControls reads movementY straight from the event, so its listener gets a flipped copy
  const move = pointer._onMouseMove;
  pointer.disconnect();
  pointer._onMouseMove = (e) => move(invertY ? { movementX: e.movementX, movementY: -e.movementY } : e);
  pointer.connect(renderer.domElement);
}
function applySettings(s, key) {
  needsRender = true;
  if (key === null || key === 'quality' || key === 'lampShadows') {
    const plan = qualityPlan(s, window.devicePixelRatio);
    governorOn = plan.governor && params0().get('perf') !== 'off';
    $('opt-lamp-shadows').checked = plan.lampShadows;
    const pool = params0().get('pool') === '1' ? true : params0().get('pool') === '0' ? false : plan.lampPool;   // ?pool=1 / ?pool=0 force a tier
    if (pool !== LAMP.pool && !LAMP.merge) { LAMP.pool = pool; if (lampLights.length) rebuildLamps(); }
    if (renderer.getPixelRatio() !== plan.pixelRatio) setResolution(plan.pixelRatio);
    governor.reset();
    if (key !== null) applyOptions();      // at start-up load() applies them before the first frame
  }
  if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
  pointer.pointerSpeed = s.sensitivity;
  invertY = s.invertY;
  headBob = s.headBob ? 1 : 0;
}
const info = createInfo({
  camera, canvas: renderer.domElement, scene, host: app, panelEl: koleksiEl,
  getMode: () => (walking ? perspective : 'orbit'),
  isLocked: () => pointer.isLocked || (touch.enabled && walking),
  isTouch: () => touch.enabled,
  getObstacles: () => {   // the visitor bar, the help pill and the room chip: pins do not show under them
    const o = app.getBoundingClientRect(), out = [];
    for (const el of [$('hud'), modeInfo.classList.contains('is-faded') ? null : modeInfo, $('ui-room')]) {
      if (!el || el.hidden || getComputedStyle(el).display === 'none') continue;
      const r = el.getBoundingClientRect();
      out.push({ x0: r.left - o.left - 6, y0: r.top - o.top - 6, x1: r.right - o.left + 6, y1: r.bottom - o.top + 6 });
    }
    return out;
  },
  // third person: the reach is measured from the character's head, which is some way in front of the camera
  getReach: () => INFO_REACH + (perspective === 'tpp' && tpp.pivot ? camera.position.distanceTo(tpp.pivot) : 0),
  isBlocked: (a, b) => blocked(a, b),
  requestRender: () => { needsRender = true; },
});
info.setTopInset(() => $('hud').getBoundingClientRect().bottom - app.getBoundingClientRect().top);
const hud = createHud({ params: new URLSearchParams(location.search), onApply: applySettings, getInfo: () => info });
hud.setMode('orbit');
showHelp((touch.enabled ? MODE_TEXT_TOUCH : MODE_TEXT).orbit);   // the first help line fades like the others
window.__ui = { info, hud };   // for the console and the screenshot scripts

const loading = createLoading();
async function load() {
  const t0 = performance.now();
  let asm;
  loading.set(0.02, 'Mengunduh model…');
  try {
    asm = await assemble((f) => loading.set(0.02 + 0.5 * f, 'Mengunduh model…'));
  } catch (e) {
    loading.done();
    checkEl.textContent = '';
    const d = document.createElement('div');
    d.className = 'err';
    d.textContent = 'Assembly failed: ' + (e?.message ?? e);
    checkEl.appendChild(d);
    console.error(e);
    return;
  }
  const tModels = performance.now() - t0;
  loading.set(0.55, 'Merakit rumah…');
  await env.ready;   // the sky light probe's coefficients (read back from the GPU) are in before the first frame
  // Blended (alpha BLEND) surfaces, such as the soft ground shadow decal under the house, cast no shadow: the
  // shadow map would treat them as solid. (Alpha-tested cut-outs still do, their holes are honoured.)
  asm.root.traverse((o) => {
    if (o.isMesh && (Array.isArray(o.material) ? o.material : [o.material]).some((m) => m.transparent)) o.castShadow = false;
  });
  scene.add(asm.root);
  colliders = asm.colliders;
  const colliderBlocked = makeBlockedTest(colliders);
  roofs = asm.instanceGroups.filter((g) => g.name.startsWith('atap')).map((group) => ({ group, box: new Box3().setFromObject(group) }))
    .filter((r) => !r.box.isEmpty());
  blocked = (a, b) => colliderBlocked(a, b) || roofBlocked(a, b);
  loading.set(0.62, 'Menata ruangan…');
  koleksiData = await loadKoleksi(import.meta.env.BASE_URL);
  koleksiTargets = [...makeTargets(asm.instances, asm.parts, koleksiData), ...asm.decor.filter((t) => koleksiData.items?.[t.key])];   // pieces on display + the mandau and hudoq above the doors
  lampLights = createLampLights(scene, asm.lamps, orbit.target);
  lampCores = asm.lampCores;
  lanternCount = asm.lamps.length;
  lampPositions = asm.lamps;
  placeholderGroups = asm.instanceGroups.filter((g) => g.userData.placeholder);
  // ?noroof hides the roofs, to look into the rooms from above (the camera link in docs, layout screenshots)
  if (new URLSearchParams(location.search).has('noroof')) for (const g of asm.instanceGroups) if (g.name.startsWith('atap')) g.visible = false;
  highlightEntries = preparePlaceholderMaterials(asm.instanceGroups);
  helpers = {
    colliders: makeColliderHelpers(asm.colliders),
    anchors: makeAnchorHelpers(asm.instanceGroups, asm.parts),
  };
  scene.add(helpers.colliders, helpers.anchors);
  const hs = await loadHotspots(asm.manifest.areas);
  asm.loadErrors.push(...hs.errors);
  hotspotGroup = makeHotspotMarkers(hs.hotspots);
  scene.add(hotspotGroup);
  info.setItems(buildItems({ hotspots: hs.hotspots, targets: koleksiTargets, koleksi: koleksiData }));
  // the walk-mode character is compiled and uploaded with everything else (visible for the warm-up, hidden after)
  character.root.position.set(player.position.x, player.position.y, player.position.z);
  character.root.rotation.y = Math.PI;
  applyPose(character, gaitPose(gait));
  placeBlobShadow(blob, player.position.x, player.position.y, player.position.z, player.position.y);
  runCheck(asm, checkEl);
  window.__ready = true;
  const lampLine = document.createElement('div');
  lampLine.className = 'dim';
  lampLine.id = 'lamp-info';
  checkEl.appendChild(lampLine);
  applyOptions();   // lamps, shadows and night are set BEFORE the first frame: changing them later recompiles every material
  // Compile every shader now, in parallel (KHR_parallel_shader_compile), instead of during the first frames: with 8 shadow-casting
  // lamps each material's program is large, and compiling them one by one inside the render loop froze the page for seconds.
  const prep = document.createElement('div');
  prep.className = 'dim'; prep.textContent = 'Preparing lights and shaders...';
  checkEl.appendChild(prep);
  loading.set(0.72, 'Menyiapkan cahaya dan bayangan…');
  const t1 = performance.now();
  try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('shader precompile failed', e); }
  // One hidden warm-up frame with frustum culling off: every mesh and texture is uploaded to the GPU and every static
  // shadow map (the sun's and each lamp's six faces) is drawn NOW, behind the "Preparing" line, not when the visitor
  // first turns towards a room or steps into the tilong in first person.
  loading.set(0.9, 'Hampir siap…');
  await new Promise((r) => requestAnimationFrame(r));   // let the HUD line paint first
  const culled = [];
  scene.traverse((o) => { if (o.isMesh) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
  renderer.render(scene, camera);
  renderer.getContext().finish();
  for (const [o, f] of culled) o.frustumCulled = f;
  // The warm-up frame drew the walk-mode character and its round blob shadow; draw the real first frame right away
  // (same task, so the browser never presents the warm-up one) instead of leaving it on screen until the next tick.
  character.root.visible = blob.visible = false;
  renderer.render(scene, camera);
  const t2 = performance.now();
  prep.remove();
  ready = true;
  needsRender = true;
  loading.done();
  if (DEBUG.walk) {
    perspective = DEBUG.walk; setMode(true);
    for (let i = 0; i < 2; i++) updateLamps(lampLights, lampFocus(), 10, true);   // start walking: the lamp pool is at the visitor at once, no fade
  }
  // Info debug options (demos, screenshots):
  //   ?koleksi=<instance id>   open that piece's full panel     ?info=<id>   open its card (instance or hotspot id)
  //   ?hover=<id>              highlight it as if the mouse rested on it (orbit)
  const q = new URLSearchParams(location.search);
  if (q.get('koleksi')) info.openById(q.get('koleksi'), { full: true });
  if (q.get('info')) info.openById(q.get('info'));
  if (q.get('hover')) info.hoverById(q.get('hover'));
  // where the start-up time goes (shown in the HUD): loading the models, compiling the shaders, and the first frame
  // (which draws the static shadow maps: every lamp's six faces and the sun's)
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const first = performance.now() - t2;
    const el = document.createElement('div');
    el.className = 'dim'; el.id = 'startup-info';
    el.textContent = `Start-up: models ${(tModels / 1000).toFixed(1)} s, shaders + warm-up ${((t2 - t1) / 1000).toFixed(1)} s, first frame after ${(first / 1000).toFixed(1)} s`;
    checkEl.appendChild(el);
    console.info(el.textContent);
  }));
}

function applyOptions() {
  needsRender = true;
  const showPh = $('opt-placeholders').checked;
  placeholderGroups.forEach((g) => (g.visible = showPh));
  if (helpers.colliders) helpers.colliders.visible = $('opt-colliders').checked;
  if (helpers.anchors) helpers.anchors.visible = $('opt-anchors').checked;
  if (hotspotGroup) hotspotGroup.visible = $('opt-hotspots').checked;
  setHighlight(highlightEntries, $('opt-highlight').checked);
  setNight($('opt-night').checked);
  setLamps(lampLights, lampCores, { on: $('opt-lamps').checked, shadows: $('opt-lamp-shadows').checked, night: $('opt-night').checked });
  refreshShadows([sun, ...lampLights]); // visible geometry may have changed (placeholders)
  const li = $('lamp-info');
  if (li) li.textContent = `Lamps: ${lanternCount} lanterns, ${lampLights.length} lights, ${shadowCount(lampLights)} casting shadows`;
}
['opt-placeholders', 'opt-hotspots', 'opt-colliders', 'opt-anchors', 'opt-highlight', 'opt-night', 'opt-lamps', 'opt-lamp-shadows'].forEach((id) => {
  $(id).addEventListener('change', () => {
    applyOptions();
    $(id).blur(); // keep F / Space going to the page
  });
});

// URL options (handy for demos and screenshots): ?night starts in night mode; ?colliders shows the collision boxes;
// ?cam=x,y,z&look=x,y,z places the orbit camera.
const params = new URLSearchParams(location.search);
if (params.has('night')) $('opt-night').checked = true;
if (params.has('colliders')) $('opt-colliders').checked = true;   // ?colliders shows the collision boxes
if (params.get('placeholders') === '0') $('opt-placeholders').checked = false;
if (params.get('lamps') === '0') $('opt-lamps').checked = false;
if (params.get('lampshadows') === '0') $('opt-lamp-shadows').checked = false;
if (params.get('shadowzones')) LAMP.shadowZones = params.get('shadowzones').split(',');
if (params.get('merge') === '1') LAMP.merge = true;   // the old shared lights (cheaper)
const vec = (s) => (s ? s.split(',').map(Number) : null);
// Walk-mode debug options (screenshots, demos; they only choose a start state):
//   ?walk=fpp|tpp|spectator   start walking in that perspective (?walk alone: first person)
//   ?at=x,y,z                 where the walker starts (feet), instead of the left stair
//   ?view=yaw,pitch           start view direction in degrees (yaw 0 looks down -Z)
//   ?pose=idle|walk,<phase>|run,<phase>|jump,<s in the air>|fall,<s>|land,<s>|crouch,<s>
//                             freeze the character in that pose (movement keys are ignored)
//   ?face=deg                 the character's heading for ?pose (0 faces +Z; default: away from the camera)
//   ?fly=x,y,z                spectator camera start position
const DEBUG = (() => {
  const w = params.get('walk');
  const d = { walk: w === null ? null : ['fpp', 'tpp', 'spectator'].includes(w) ? w : 'fpp' };
  const at = vec(params.get('at'));
  if (at?.length === 3) d.at = { x: at[0], y: at[1], z: at[2] };
  const view = vec(params.get('view'));
  if (view?.length === 2) d.view = view.map((v) => (v * Math.PI) / 180);
  const pose = params.get('pose')?.split(',');
  if (pose) d.pose = { kind: pose[0], x: Number(pose[1] ?? 0) || 0 };
  if (params.has('face')) d.face = (Number(params.get('face')) * Math.PI) / 180;
  const fly = vec(params.get('fly'));
  if (fly?.length === 3) d.fly = { x: fly[0], y: fly[1], z: fly[2] };
  return d;
})();
const camAt = vec(params.get('cam')), lookAt = vec(params.get('look'));
if (camAt?.length === 3) camera.position.set(...camAt);
if (lookAt?.length === 3) orbit.target.set(...lookAt);
orbit.update();
const homeView = { pos: camera.position.clone(), target: orbit.target.clone() };   // "Pandangan awal" goes back to this
// ?bench=N renders N frames back to back after loading and shows the average cost per frame in the HUD
// (for comparing settings: software rendering in a headless browser is dominated by pixel work,
// which is exactly what the lights and shadows add).
async function runBench(n) {
  while (!window.__ready) await new Promise((r) => setTimeout(r, 100));
  renderer.setAnimationLoop(null);   // nothing else may render while we measure
  await new Promise((r) => setTimeout(r, 300));
  applyOptions();
  const gl = renderer.getContext();
  // ?clock=<url> returns a real wall-clock time in ms: a headless browser started with
  // --virtual-time-budget fakes performance.now(), so the benchmark asks a server for the time.
  const clock = params.get('clock');
  const now = clock ? async () => Number(await (await fetch(clock, { cache: 'no-store' })).text()) : async () => performance.now();
  // ?dbg=a,b,c switches individual costs off to see what each one is worth: sun0 (no sun shadow),
  // fog0, hemi0, pbr0 (plain materials without normal/roughness maps), tex0 (no colour textures)
  for (const f of (params.get('dbg') ?? '').split(',').filter(Boolean)) {
    if (f === 'sun0') sun.castShadow = false;
    if (f === 'fog0') scene.fog = null;
    if (f === 'hemi0') hemi.intensity = 0;
    // roof0 hides the roof, roofrecv0 / roofcast0 stop it receiving / casting shadows
    if (f.startsWith('roof')) scene.traverse((o) => {
      if (!o.isMesh) return;
      for (let a = o; a; a = a.parent) {
        if (!String(a.userData?.component ?? '').startsWith('atap')) continue;
        if (f === 'roof0') o.visible = false;
        if (f === 'roofrecv0') o.receiveShadow = false;
        if (f === 'roofcast0') o.castShadow = false;
        break;
      }
    });
    scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (f === 'pbr0') { m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.needsUpdate = true; }
        if (f === 'tex0') { m.map = null; m.needsUpdate = true; }
      }
    });
  }
  const px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // reading a pixel waits until the GPU has finished
  const measure = async (frames) => {
    renderer.render(scene, camera); sync();                    // warm-up: compiles the shaders
    renderer.info.reset();
    const t0 = await now();
    for (let i = 0; i < frames; i++) renderer.render(scene, camera);
    sync();
    return ((await now()) - t0) / frames;
  };
  const show = (id, text) => {
    const d = document.createElement('div');
    d.id = id; d.className = 'dim'; d.textContent = text;
    checkEl.appendChild(d);
  };
  // ?matrix=R measures several lamp set-ups one after the other, R rounds, and reports the median of
  // each relative to "lamps off". Measuring them in turn in one page keeps a changing machine load
  // (turbo, other programs) from favouring one of them.
  const rounds = Number(params.get('matrix') || 0);
  if (rounds) {
    const ALL = ['tilong', 'amin', 'atang'];
    const configs = [
      { name: 'A lamps off', lamps: false },
      { name: 'B pool: 4 lights, no shadows', mode: 'pool', shadows: false },
      { name: 'C pool default: 4 lights + 2 shadow maps', mode: 'pool' },
      { name: 'D per lantern: 18 lights, no shadows', mode: 'lantern', shadows: false },
      { name: 'E per lantern: 18 lights + 5 shadow maps', mode: 'lantern', zones: ALL },
      { name: 'F merged: 8 lights, no shadows', mode: 'merged', shadows: false },
    ];
    const times = configs.map(() => []);
    for (let r = 0; r < rounds; r++) {
      for (const [i, c] of configs.entries()) {
        disposeLampLights(lampLights);
        LAMP.merge = c.mode === 'merged';
        LAMP.pool = c.mode !== 'lantern' && c.mode !== 'merged';   // (the bench compares the lamp modes: its configs say which)
        LAMP.shadowZones = c.zones ?? ALL;
        lampLights = createLampLights(scene, lampPositions, orbit.target);
        $('opt-lamps').checked = c.lamps !== false;
        $('opt-lamp-shadows').checked = c.shadows !== false;
        applyOptions();
        times[i].push(await measure(n));
      }
    }
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const base = med(times[0]);
    show('bench', 'bench ' + configs.map((c, i) => `${c.name}: ${med(times[i]).toFixed(0)} ms (${(med(times[i]) / base * 100).toFixed(0)}%) [${times[i].map((t) => t.toFixed(0)).join(' ')}]`).join(' | '));
    return;
  }
  const ms = await measure(n);
  show('bench', `bench ${ms.toFixed(1)} ms/frame over ${n} frames, ${renderer.info.render.calls / n} draw calls, ${Math.round(renderer.info.render.triangles / n / 1000)}k triangles`);
  return ms;
}
if (params.has('bench')) runBench(Math.max(1, Number(params.get('bench')) || 5));
load();

// ---------------------------------------------------------------- loop / resize
window.addEventListener('resize', () => {
  needsRender = true;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Render only when something changed: while walking (the camera is always moving), while the orbit
// camera moves or is still gliding to a stop (damping), and after an option, size or mode change.
// A still scene costs nothing, which also keeps a laptop cool and quiet.
// Where the lantern pool looks for the nearest lanterns: the visitor's eye (first person, spectator), the body (third person) or the orbit target.
function lampFocus() {
  if (!walking) return orbit.target;
  if (perspective === 'tpp') return { x: player.position.x, y: player.position.y + 1.2, z: player.position.z };
  return camera.position;
}
let last = performance.now();
let lastRender = 0;
renderer.setAnimationLoop((now) => {
  if (!ready) return;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  let draw = needsRender;
  if (walking) { updateWalk(dt); updateRoom(); updateStartHint(); draw = true; }
  else if (orbit.update()) draw = true;
  if (lampLights.length && updateLamps(lampLights, lampFocus(), dt)) draw = true;   // the light pool follows the visitor (fades are drawn too)
  if (!draw) return;
  needsRender = false;
  renderer.render(scene, camera);
  info.frame(now);                                   // pins, highlight, prompt and card follow the new view
  const gap = lastRender ? now - lastRender : 0;    // time since the previous rendered frame
  lastRender = now;
  const hit = governorOn ? governor.tick(gap) : null;
  if (hit) showAuto(hit);
});
