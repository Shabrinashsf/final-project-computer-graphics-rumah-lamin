// MODE JALAN: semua yang terjadi saat pengunjung berjalan di dalam rumah (tekan F).
//
// File ini yang "menyatukan" modul walk/ lainnya, dan menjawab pertanyaan "bagaimana kamera dan
// karakter bergerak tiap frame":
//
//   input (WASD, mouse, sentuh)  ->  collision.js: fisika dan tabrakan, badan digeser per frame
//                                ->  gait.js: pose berjalan/lari/lompat (animasi prosedural)
//                                ->  camera-rig.js: posisi kamera FPP / TPP / spectator
//                                ->  character.js: badan karakter diberi pose; blob = bayangan semu
//   flashlight.js: senter (SpotLight) yang menempel pada kamera
//
// Tiga sudut pandang (tombol V): FPP = mata karakter, TPP = kamera di belakang bahu, Spectator =
// kamera bebas tanpa tabrakan (karakter diam di tempatnya).
//
// Bagian yang berhubungan dengan UI (teks bantuan, denah, panel info) tidak ada di sini: file ini memanggil
// `hooks` yang diisi oleh main.js.
import { Euler } from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { PLAYER, createPlayerState, stepPlayer } from './collision.js';
import { createFlashlight, setFlashlight } from './flashlight.js';
import { createGait, gaitPose, gaitPreset, stepGait } from './gait.js';
import { applyPose, createBlobShadow, createCharacter, placeBlobShadow } from './character.js';
import { RIG, createTpp, fppEye, groundBelow, nextPerspective, stepSpectator, stepTpp } from './camera-rig.js';
import { createTouchControls } from '../ui/touch.js';
import { house } from '../viewer/house.js';
import { DEBUG } from '../viewer/url-options.js';
import { state, redraw } from '../state.js';

const $ = (id) => document.getElementById(id);

// stage: { renderer, scene, camera }; orbit: OrbitControls (dimatikan saat berjalan);
// ui: { info } diisi main.js setelah panel info dibuat;
// hooks: { onMode(walking), onPerspective(mode) } untuk UI di luar modul ini.
export function createWalkMode({ stage, orbit, ui, hooks }) {
  const { renderer, scene, camera } = stage;

  // ---- Kontrol mouse: PointerLockControls menangkap kursor dan memutar kamera mengikuti mouse.
  const pointer = new PointerLockControls(camera, renderer.domElement);
  const look = { invertY: false, headBob: 1 };   // dari pengaturan pengunjung (setLook)
  {
    // "Balik sumbu Y": PointerLockControls membaca movementY langsung dari event, jadi pendengarnya diberi salinan yang dibalik
    const move = pointer._onMouseMove;
    pointer.disconnect();
    pointer._onMouseMove = (e) => move(look.invertY ? { movementX: e.movementX, movementY: -e.movementY } : e);
    pointer.connect(renderer.domElement);
  }

  // ---- Keadaan jalan
  let player = createPlayerState();     // posisi kaki, kecepatan, apakah di tanah
  const keys = new Set();               // tombol yang sedang ditekan
  let savedOrbit = null;                // posisi kamera orbit, dikembalikan saat keluar dari mode jalan
  const crosshair = $('crosshair');
  const euler = new Euler(0, 0, 0, 'YXZ');   // dipakai untuk membaca yaw/pitch kamera
  const prevFeet = { x: 0, y: 0, z: 0 };

  // ---- Karakter (bola dan kapsul dengan hierarki sendi) dan bayangan semu di tanah
  let gait = createGait({ yaw: Math.PI });   // arah badan, lompat, dan penghalusan langkah
  const tpp = createTpp();
  let flyPos = null;                         // posisi kamera spectator
  const character = createCharacter();
  const blob = createBlobShadow();
  scene.add(character.root, blob);
  const perspEl = $('persp');

  // ---- Layar sentuh: stik, lompat, lari, dan seret untuk melihat (ui/touch.js)
  function touchLook(dx, dy) {
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    const k = 0.0045 * pointer.pointerSpeed;
    euler.y -= dx * k;
    euler.x -= dy * k * (look.invertY ? -1 : 1);
    euler.x = Math.max(Math.PI / 2 - pointer.maxPolarAngle, Math.min(Math.PI / 2 - pointer.minPolarAngle, euler.x));
    camera.quaternion.setFromEuler(euler);
    redraw();
  }
  const touch = createTouchControls({ host: $('app'), canvas: renderer.domElement, look: touchLook });

  // ---- Senter: tombol L atau tombol di bilah
  const flashlight = createFlashlight(camera);
  const flashBtn = $('btn-flashlight');
  function toggleFlashlight(on = !flashlight.visible) {
    setFlashlight(flashlight, state.walking && on);
    flashBtn.title = `Senter: ${flashlight.visible ? 'nyala' : 'mati'} (L)`;
    flashBtn.setAttribute('aria-pressed', String(flashlight.visible));
  }
  flashBtn.addEventListener('click', () => {
    toggleFlashlight();
    flashBtn.blur();   // supaya F / L / Spasi tetap sampai ke halaman
  });

  // ---- Sudut pandang (V mengganti, atau tombol FPP / TPP / Spectator)
  function setPerspective(p) {
    state.perspective = p;
    redraw();
    // TPP: batasi seberapa jauh kamera boleh menunduk / menengadah (kamera mengitari karakter)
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
    character.root.visible = state.walking && p !== 'fpp';   // di FPP badan tidak terlihat (kamera ada di matanya)
    blob.visible = state.walking;
    for (const b of perspEl.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.persp === p));
    hooks.onPerspective(state.walking ? p : 'orbit');
  }
  for (const b of perspEl.querySelectorAll('button')) b.addEventListener('click', () => {
    // di ponsel bilah hanya menampilkan sudut pandang sekarang: mengetuknya pindah ke berikutnya
    if (state.walking) setPerspective(matchMedia('(max-width: 520px)').matches && b.dataset.persp === state.perspective ? nextPerspective(state.perspective) : b.dataset.persp);
    b.blur();
  });

  // ---- Masuk / keluar mode jalan (tombol F)
  function setMode(walk) {
    state.walking = walk;
    redraw();
    if (walk) {
      savedOrbit = { pos: camera.position.clone(), target: orbit.target.clone() };
      orbit.enabled = false;
      player = createPlayerState(DEBUG.at ?? undefined);
      gait = createGait({ yaw: Math.PI });   // menghadap -Z, seperti kamera
      camera.rotation.set(0, 0, 0, 'YXZ');   // menghadap -Z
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
    hooks.onMode(walk);
    touch.show(walk);
    flashBtn.hidden = !walk;
    perspEl.hidden = !walk;
    setPerspective(state.perspective);
    toggleFlashlight(false);   // jalan selalu dimulai dengan senter mati
  }

  // ---- Satu langkah per frame saat berjalan (dt = detik sejak frame lalu)
  function frame(dt) {
    const colliders = house.colliders;
    const perspective = state.perspective;
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    const yaw = euler.y, pitch = euler.x;
    const live = pointer.isLocked || touch.enabled;   // tombol hanya dihitung saat mouse tertangkap (layar sentuh punya kontrol sendiri)
    const key = (...codes) => (live && codes.some((c) => keys.has(c)) ? 1 : 0);
    const ts = touch.state;
    if (touch.enabled && (ts.x || ts.y) && ui.info.cardOpen()) ui.info.close();   // kartu adalah lembar di atas stik: bergerak menutupnya
    const fwd = Math.max(-1, Math.min(1, key('KeyW') - key('KeyS') + ts.y)), right = Math.max(-1, Math.min(1, key('KeyD') - key('KeyA') + ts.x));
    const run = key('ShiftLeft', 'ShiftRight') === 1 || (touch.enabled && touch.running);
    const drive = perspective !== 'spectator' && !DEBUG.pose;   // spectator membiarkan karakter di tempatnya
    const input = { forward: drive ? fwd : 0, right: drive ? right : 0, jump: gait.fireJump, run, yaw };
    prevFeet.x = player.position.x; prevFeet.y = player.position.y; prevFeet.z = player.position.z;
    player = stepPlayer(player, input, colliders, dt);   // fisika + tabrakan (collision.js)
    const p = player.position;

    // Arah badan: arah pandang di FPP; di TPP badan berbalik ke arah ia berjalan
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
      stepGait(gait, {   // animasi langkah mengikuti jarak yang benar-benar ditempuh (kaki tidak "meluncur")
        dx: p.x - prevFeet.x, dz: p.z - prevFeet.z, y: p.y, vy: player.velocity.y, onGround: player.onGround,
        wantJump: drive && (key('Space') === 1 || ts.jump), face,
      }, dt);
    }
    const lift = DEBUG.pose?.kind === 'jump' ? Math.max(0, 6.5 * DEBUG.pose.x - 11 * DEBUG.pose.x ** 2) : 0;   // ?pose=jump: perlihatkan di udara
    const bodyY = p.y + gait.yOff + lift;

    // Posisi kamera menurut sudut pandang (camera-rig.js)
    if (perspective === 'fpp') {
      const e = fppEye(p, gait, yaw, look.headBob);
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

    // Karakter: letak, arah, dan pose sendi; bayangan semu (blob) di lantai di bawah kakinya
    character.root.position.set(p.x, bodyY, p.z);
    character.root.rotation.y = gait.yaw;
    if (character.root.visible) applyPose(character, gaitPose(gait));
    const ground = player.onGround ? p.y + gait.yOff : groundBelow(colliders, p.x, p.z, p.y + 0.01);
    blob.visible = ground > -Infinity;
    if (blob.visible) placeBlobShadow(blob, p.x, ground, p.z, bodyY);
  }

  return {
    pointer, touch, tpp, setMode, setPerspective, frame, toggleFlashlight,
    // Pengaturan pengunjung: kepekaan mouse, balik sumbu Y, goyangan kepala
    setLook({ sensitivity, invertY, headBob }) {
      pointer.pointerSpeed = sensitivity;
      look.invertY = invertY;
      look.headBob = headBob;
    },
    // Tombol keyboard saat berjalan (dipanggil main.js untuk tombol yang bukan pintasan)
    keyDown(e) {
      keys.add(e.code);
      if (e.code === 'Space' || (state.perspective === 'spectator' && e.ctrlKey)) e.preventDefault();
    },
    keyUp: (code) => keys.delete(code),
    clearKeys: () => keys.clear(),
    // posisi pengunjung untuk denah dan nama ruang: badan (kamera untuk spectator), dan arah pandangnya
    position: () => (state.perspective === 'spectator' ? camera.position : player.position),
    yaw: () => { euler.setFromQuaternion(camera.quaternion, 'YXZ'); return euler.y; },
    // jangkauan membaca info diukur dari kepala karakter, yang agak di depan kamera pada TPP
    reachExtra: () => (state.perspective === 'tpp' && tpp.pivot ? camera.position.distanceTo(tpp.pivot) : 0),
    // titik yang dipakai kolam lampu untuk mencari lampion terdekat
    lampFocus() {
      if (!state.walking) return orbit.target;
      if (state.perspective === 'tpp') return { x: player.position.x, y: player.position.y + 1.2, z: player.position.z };
      return camera.position;
    },
    // Karakter ikut dikirim ke GPU dan dikompilasi bersama semuanya (terlihat saat pemanasan, disembunyikan sesudahnya)
    prepareForWarmup() {
      character.root.position.set(player.position.x, player.position.y, player.position.z);
      character.root.rotation.y = Math.PI;
      applyPose(character, gaitPose(gait));
      placeBlobShadow(blob, player.position.x, player.position.y, player.position.z, player.position.y);
    },
    hideBody() { character.root.visible = blob.visible = false; },
  };
}
