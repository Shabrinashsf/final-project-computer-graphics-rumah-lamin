// Kualitas gambar: pengaturan pengunjung ("Kualitas" Rendah/Sedang/Tinggi, FOV, sensitivitas, ...) dan
// pengatur otomatis (governor, perf.js) yang menurunkan kualitas sendiri kalau gambar tersendat.
//
// Urutan penghematan governor (yang paling hemat dulu):
//   1. lampu jadi kolam 4 cahaya di dekat pengunjung   2. bayangan lampu dimatikan
//   3. resolusi 1x   4. resolusi 0,75x
// ?perf=off mematikan governor (untuk benchmark).
import { createGovernor } from './perf.js';
import { LAMP } from './lamps.js';
import { house } from './house.js';
import { params } from './url-options.js';
import { qualityPlan } from '../ui/settings.js';
import { redraw } from '../state.js';

const $ = (id) => document.getElementById(id);

export function createQuality({ stage, options, walk, hints }) {
  const { renderer, camera } = stage;
  let governorOn = params.get('perf') !== 'off';   // pengaturan Kualitas mematikannya untuk Tinggi / Rendah

  const governor = params.get('perf') === 'off' ? { tick: () => null, reset() {} } : createGovernor([
    { name: 'lamp pool (4 lights near you)', applicable: () => !LAMP.pool && !LAMP.merge && house.lampLights.length > 0, apply: () => { LAMP.pool = true; options.rebuildLamps(); } },
    { name: 'lamp shadows off', applicable: () => $('opt-lamp-shadows').checked, apply: () => { $('opt-lamp-shadows').checked = false; options.applyOptions(); } },
    { name: 'resolution 1x', applicable: () => renderer.getPixelRatio() > 1, apply: () => stage.setResolution(1) },
    { name: 'resolution 0.75x', applicable: () => renderer.getPixelRatio() > 0.75, apply: () => stage.setResolution(0.75) },
  ]);

  // Memberi tahu pengunjung (dan panel dev) bahwa kualitas diturunkan otomatis.
  function showAuto({ step, avg }) {
    const checkEl = $('check');
    let el = $('auto-info');
    if (!el) {
      el = document.createElement('div');
      el.id = 'auto-info'; el.className = 'dim';
      checkEl.appendChild(el);
    }
    el.textContent = `Auto: ${step} (frames took ${avg.toFixed(0)} ms on average)`;
    const said = { 'lamp pool (4 lights near you)': 'cahaya lampu disederhanakan', 'lamp shadows off': 'bayangan lampu dimatikan', 'resolution 1x': 'resolusi diturunkan', 'resolution 0.75x': 'resolusi diturunkan lagi' }[step];
    hints.toast(`Gambar tersendat, jadi ${said ?? 'kualitas diturunkan'} otomatis. Atur di Pengaturan › Kualitas.`);
    governor.reset();
  }

  // Dipanggil oleh panel pengaturan (ui/hud.js): saat awal (key === null) dan tiap pengaturan berubah.
  function applySettings(s, key) {
    redraw();
    if (key === null || key === 'quality' || key === 'lampShadows') {
      const plan = qualityPlan(s, window.devicePixelRatio);
      governorOn = plan.governor && params.get('perf') !== 'off';
      $('opt-lamp-shadows').checked = plan.lampShadows;
      const pool = params.get('pool') === '1' ? true : params.get('pool') === '0' ? false : plan.lampPool;   // ?pool=1 / ?pool=0 memaksa satu mode
      if (pool !== LAMP.pool && !LAMP.merge) { LAMP.pool = pool; if (house.lampLights.length) options.rebuildLamps(); }
      if (renderer.getPixelRatio() !== plan.pixelRatio) stage.setResolution(plan.pixelRatio);
      governor.reset();
      if (key !== null) options.applyOptions();   // saat awal, loadHouse() yang menerapkannya sebelum frame pertama
    }
    if (camera.fov !== s.fov) { camera.fov = s.fov; camera.updateProjectionMatrix(); }   // FOV baru = matriks proyeksi baru
    walk.setLook({ sensitivity: s.sensitivity, invertY: s.invertY, headBob: s.headBob ? 1 : 0 });
  }

  // Dipanggil tiap frame yang digambar, dengan selang waktu sejak frame sebelumnya (ms).
  function tick(gap) {
    const hit = governorOn ? governor.tick(gap) : null;
    if (hit) showAuto(hit);
  }

  return { governor, applySettings, tick };
}
