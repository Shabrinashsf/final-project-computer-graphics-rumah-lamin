// PANGGUNG: semua yang membentuk "dunia" Three.js sebelum rumahnya dimuat.
//
//   Renderer      WebGLRenderer: resolusi, tone mapping (AgX), peta bayangan (PCF).
//   Scene         wadah semua objek; kabut (Fog) membuat tanah jauh larut ke langit.
//   Kamera        PerspectiveCamera (FOV 60). Dipakai bersama mode orbit dan mode jalan.
//   Cahaya        HemisphereLight (cahaya langit/tanah) + DirectionalLight "matahari" yang
//                 bayangannya digambar sekali saja (rumah tidak bergerak).
//   Langit        environment.js: langit fisik (Sky), light probe, dan tanah jauh.
//   Siang/malam   setNight(): mengganti langit, kuat cahaya, dan exposure.
//
// Konsep grafika komputer yang ada di sini: proyeksi perspektif, pencahayaan (ambient/hemisphere/
// directional), shadow mapping, tone mapping, kabut, image-based lighting.
import {
  ACESFilmicToneMapping, AgXToneMapping, DirectionalLight, Fog, HemisphereLight, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { createEnvironment } from './environment.js';
import { params } from './url-options.js';
import { redraw } from '../state.js';

// Pengaturan siang dan malam. hemi = HemisphereLight, env = cahaya dari langit (light probe),
// sun = matahari/bulan. Siang: hemi diturunkan karena light probe sudah memberi cahaya langit.
// Malam: langit gelap, matahari jadi bulan biru redup, lampu lampion yang menerangi rumah.
const SKY = {
  day: { hemi: 0.55, env: 1.0, sun: 2.6, sunColor: 0xfff1d6, exposure: 1.25 },
  night: { hemi: 0.18, env: 0.05, sun: 0.35, sunColor: 0x9fb6ff, exposure: 1.3 },
};

export function createStage(app) {
  // ---- Renderer
  // Layar beresolusi tinggi dibatasi 1,5x: 2x berarti 78 % lebih banyak piksel tanpa beda yang terlihat.
  // 'high-performance' meminta GPU terpisah di laptop yang punya dua GPU.
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));   // pengaturan Kualitas menyesuaikannya (Tinggi: sampai 1,5x)
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  // Tone mapping AgX: kayu tetap cokelat (ACES membuatnya oranye), langit dan ornamen putih turun halus.
  // ?tm=aces|neutral untuk membandingkan (harus ditentukan sebelum shader dikompilasi).
  const TM = { aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping };
  renderer.toneMapping = TM[params.get('tm')] ?? AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  app.prepend(renderer.domElement);

  // ---- Scene dan kabut (warna kabut = warna kabut langit di horizon, lihat environment.js)
  const scene = new Scene();
  scene.fog = new Fog(0x87ceeb, 60, 380);

  // ---- Kamera perspektif: FOV 60 derajat, near 0,05 m, far 400 m.
  const camera = new PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 400);
  camera.position.set(28, 14, 32);
  scene.add(camera);   // supaya cahaya yang menempel pada kamera (senter) ikut dalam scene

  // ---- Cahaya
  const hemi = new HemisphereLight(0xcfe8ff, 0x6b5b45, 1.0);   // atas: biru langit, bawah: cokelat tanah
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff1d6, 2.6);
  sun.position.set(25, 40, 30);
  sun.target.position.set(0, 2, -3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);   // 3 cm per texel pada area 64 x 48 m; 4096 memakan 64 MB memori video
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 24, bottom: -24, near: 1, far: 120 });
  sun.shadow.bias = -0.0004;            // mencegah "shadow acne" (garis-garis bayangan pada permukaan)
  sun.shadow.normalBias = 0.03;
  sun.shadow.autoUpdate = false;        // rumah diam: peta bayangan matahari digambar hanya saat ada perubahan
  scene.add(sun, sun.target);

  // ---- Langit, cahaya lingkungan dari langit itu, dan tanah jauh (dibuat sekali sebelum shader dikompilasi)
  const env = createEnvironment(renderer, scene, {
    sunDirection: sun.position.clone().sub(sun.target.position),
    onLoad: redraw,
  });

  function setNight(on) {
    const s = on ? SKY.night : SKY.day;
    env.setNight(on, { environmentIntensity: s.env });
    hemi.intensity = s.hemi;
    sun.intensity = s.sun;
    sun.color.set(s.sunColor);
    renderer.toneMappingExposure = s.exposure;
  }

  // Mengubah resolusi render (dipakai pengatur kualitas otomatis dan pengaturan "Kualitas").
  function setResolution(ratio) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    redraw();
  }

  window.addEventListener('resize', () => {
    redraw();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();   // proyeksi dihitung ulang saat rasio layar berubah
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return { renderer, scene, camera, hemi, sun, env, setNight, setResolution };
}
