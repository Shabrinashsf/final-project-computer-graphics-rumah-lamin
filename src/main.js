// TITIK MASUK APLIKASI. File ini hanya merakit modul-modul dan memegang dua hal yang melintasi semuanya:
// peta tombol keyboard dan loop render. Semua pekerjaan lain ada di modul masing-masing (lihat docs/peta-kode.md).
//
//   src/viewer/stage.js        renderer, scene, kamera, matahari, langit, siang/malam
//   src/viewer/loader.js       memuat dan merakit rumah (assemble.js), kompilasi shader, frame pemanasan
//   src/viewer/lamps.js        cahaya lampion        src/viewer/quality.js   kualitas otomatis dan pengaturan
//   src/viewer/options.js      saklar panel dev      src/viewer/bench.js     benchmark (?bench=N)
//   src/walk/walk-mode.js      mode jalan: input, tabrakan, animasi karakter, kamera FPP/TPP/spectator
//   src/ui/*                   bilah pengunjung, panel info, denah kecil, pengaturan, kontrol sentuh
//   src/props/audio.js         audio spasial 3D Sape' & suasana hutan Borneo (Najib)
import './style.css';
import './ui/ui.css';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage } from './viewer/stage.js';
import { loadHouse } from './viewer/loader.js';
import { createOptions } from './viewer/options.js';
import { createQuality } from './viewer/quality.js';
import { runBench } from './viewer/bench.js';
import { updateLamps } from './viewer/lamps.js';
import { house } from './viewer/house.js';
import { CAM_AT, LOOK_AT, params } from './viewer/url-options.js';
import { createWalkMode } from './walk/walk-mode.js';
import { nextPerspective } from './walk/camera-rig.js';
import { createHud, isTypingTarget } from './ui/hud.js';
import { createLoading } from './ui/loading.js';
import { createHints } from './ui/hints.js';
import { createRoomStatus } from './ui/room-status.js';
import { bindToolbar, toggleFullscreen } from './ui/toolbar.js';
import { createInfo } from './ui/info.js';
import { createAudioSystem } from './props/audio.js';
import { state, redraw } from './state.js';

const app = document.getElementById('app');
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- dunia 3D dan kamera orbit
const stage = createStage(app);
const { renderer, camera } = stage;

// Audio spasial 3D (Sape' PositionalAudio + ambient hutan Kalimantan) & layar pembuka
const audio = createAudioSystem(camera);
const btnAudio = $('btn-audio');
const btnAudioLabel = $('btn-audio-label');
audio.setOnChange(({ playing, muted }) => {
  const active = playing && !muted;
  btnAudio?.setAttribute('aria-pressed', String(active));
  if (btnAudioLabel) btnAudioLabel.textContent = active ? 'Audio: On' : 'Audio';
});
btnAudio?.addEventListener('click', () => { audio.togglePlay(); btnAudio.blur(); });

const splashEl = $('splash');
const btnStart = $('btn-start');
if (splashEl && (params.has('bench') || params.get('splash') === '0' || params.has('walk') || params.has('koleksi') || params.has('info'))) {
  splashEl.hidden = true;
}
btnStart?.addEventListener('click', () => {
  if (splashEl) splashEl.hidden = true;
  audio.start();
  btnStart.blur();
});

// Mode orbit (bawaan): kamera mengitari titik target; bisa diseret, di-zoom, dan tidak boleh turun ke bawah tanah.
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 3, -3);
orbit.enableDamping = true;
orbit.maxPolarAngle = Math.PI * 0.495;
if (CAM_AT) camera.position.set(...CAM_AT);     // ?cam=x,y,z&look=x,y,z
if (LOOK_AT) orbit.target.set(...LOOK_AT);
orbit.update();
const homeView = { pos: camera.position.clone(), target: orbit.target.clone() };   // tombol "Pandangan awal" kembali ke sini

// ---------------------------------------------------------------- modul antarmuka dan mode jalan
const ui = {};   // diisi di bawah (panel info dibuat setelah mode jalan, tetapi mode jalan memakainya)
const hints = createHints({ modeInfo: $('mode-info'), helpBtn: $('ui-btn-help'), toastEl: $('ui-toast'), isTouch: () => walk.touch.enabled });
const options = createOptions({ stage, orbit });

const walk = createWalkMode({
  stage, orbit, ui,
  hooks: {
    onMode(walking) {   // masuk atau keluar mode jalan
      quality.governor.reset();
      $('ui-btn-home').hidden = walking;
      if (!walking) roomStatus.reset();
    },
    onPerspective(mode) {   // sudut pandang berganti (atau kembali ke 'orbit')
      hints.showModeHelp(mode);
      hud.setMode(mode);
      info.modeChanged();
    },
  },
});
const quality = createQuality({ stage, options, walk, hints });

// ---- Info: hotspot dan benda pamer sebagai satu daftar, dengan penanda, sorotan, kartu, dan panel lengkap (ui/info.js).
const INFO_REACH = 3.5;   // m, seberapa dekat pengunjung harus berdiri untuk membaca sebuah benda
const koleksiEl = $('koleksi');
const info = createInfo({
  camera, canvas: renderer.domElement, scene: stage.scene, host: app, panelEl: koleksiEl,
  getMode: () => (state.walking ? state.perspective : 'orbit'),
  isLocked: () => walk.pointer.isLocked || (walk.touch.enabled && state.walking),
  isTouch: () => walk.touch.enabled,
  getObstacles: () => {   // bilah pengunjung, teks bantuan, dan chip ruangan: penanda tidak tampil di bawahnya
    const o = app.getBoundingClientRect(), out = [];
    for (const el of [$('hud'), hints.isShown() ? $('mode-info') : null, $('ui-room')]) {
      if (!el || el.hidden || getComputedStyle(el).display === 'none') continue;
      const r = el.getBoundingClientRect();
      out.push({ x0: r.left - o.left - 6, y0: r.top - o.top - 6, x1: r.right - o.left + 6, y1: r.bottom - o.top + 6 });
    }
    return out;
  },
  getReach: () => INFO_REACH + walk.reachExtra(),   // TPP: jangkauan diukur dari kepala karakter
  isBlocked: (a, b) => house.blocked(a, b),
  requestRender: redraw,
});
ui.info = info;
info.setTopInset(() => $('hud').getBoundingClientRect().bottom - app.getBoundingClientRect().top);

// Pengaturan pengunjung (disimpan di localStorage 'lamin.settings') diterapkan oleh quality.applySettings.
const hud = createHud({ params, onApply: quality.applySettings, getInfo: () => info });
hud.setMode('orbit');
hints.showModeHelp('orbit');
const roomStatus = createRoomStatus({ app, hud });
window.__ui = { info, hud };   // untuk konsol dan skrip screenshot

// ---------------------------------------------------------------- input
window.addEventListener('wheel', (e) => {
  if (!info.panelOpen() || !walk.pointer.isLocked) return;
  koleksiEl.querySelector('.k-body')?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 32 : 1) });
  e.preventDefault();
}, { passive: false });

renderer.domElement.addEventListener('click', (e) => {
  if (state.walking) {
    if (!walk.pointer.isLocked && !walk.touch.enabled) walk.pointer.lock();
    return;
  }
  hud.closeSettings();
  info.click(e);
});

walk.pointer.addEventListener('unlock', () => {
  walk.clearKeys();
  if (!state.walking) return;
  if (info.isOpen()) info.focusCard(); else hud.openSettings(true);
});
walk.pointer.addEventListener('lock', () => { hud.closeSettings(); redraw(); });

function goHome() {
  if (state.walking) return;
  camera.position.copy(homeView.pos);
  orbit.target.copy(homeView.target);
  orbit.update();
  redraw();
}

// PETA TOMBOL KEYBOARD (semua pintasan ada di sini)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (!hud.closeSettings()) info.escape();
    return;
  }
  if (isTypingTarget(e.target)) return;
  const once = !e.repeat;
  if (e.code === 'KeyI' && once && !e.ctrlKey && !e.metaKey) { hud.toggleInfo(); return; }
  if (e.code === 'KeyV' && once && state.walking) { walk.setPerspective(nextPerspective(state.perspective)); return; }
  if (e.code === 'KeyE' && once && state.walking && state.perspective !== 'spectator') { info.pressE(); return; }
  if (e.code === 'KeyF' && once) { walk.setMode(!state.walking); return; }
  if (e.code === 'KeyH' && once) { hints.toggleHelp(); return; }
  if (e.code === 'KeyR' && once && !state.walking) { goHome(); return; }
  if (e.code === 'KeyG' && once) { toggleFullscreen(); return; }
  if (e.code === 'KeyM' && once && state.walking) { hud.set('minimap', !hud.settings.minimap); return; }
  if (e.code === 'KeyL' && once && state.walking) { walk.toggleFlashlight(); return; }
  if (state.walking) walk.keyDown(e);
});
window.addEventListener('keyup', (e) => walk.keyUp(e.code));
window.addEventListener('blur', () => walk.clearKeys());
$('ui-mode')?.addEventListener('click', (e) => { walk.setMode(!state.walking); e.currentTarget.blur(); });
bindToolbar({ goHome });

// ---------------------------------------------------------------- mulai
const loading = createLoading();
options.applyUrl();
if (params.has('bench')) runBench(Math.max(1, Number(params.get('bench')) || 5), { stage, orbit, options });
loadHouse({ stage, orbit, info, walk, loading, options, audio });

// ---------------------------------------------------------------- loop render
let last = performance.now();
let lastRender = 0;
renderer.setAnimationLoop((now) => {
  if (!state.ready) return;
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  stage.env.update(now * 0.001);
  let draw = true;
  if (state.walking) {
    walk.frame(dt);
    const at = walk.position();
    roomStatus.update(at, walk.yaw());
    roomStatus.updateStartHint(!walk.touch.enabled && !walk.pointer.isLocked && !hud.settingsOpen && !info.isOpen());
  } else {
    orbit.update();
  }
  if (house.lampLights.length) updateLamps(house.lampLights, walk.lampFocus(), dt);
  if (!draw) return;
  state.needsRender = false;
  renderer.render(stage.scene, camera);
  info.frame(now);
  const gap = lastRender ? now - lastRender : 0;
  lastRender = now;
  quality.tick(gap);
});
