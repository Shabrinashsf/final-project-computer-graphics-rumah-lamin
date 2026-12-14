// BENCHMARK (hanya untuk pengukuran, tidak dipakai pengunjung): ?bench=N menggambar N frame berturut-turut
// setelah rumah dimuat dan menampilkan rata-rata waktu per frame di HUD. Dipakai untuk membandingkan
// pengaturan (rendering perangkat lunak di browser headless didominasi kerja piksel, yaitu persis yang
// ditambahkan lampu dan bayangan).
//
//   ?clock=<url>   mengembalikan waktu dinding asli dalam ms (browser headless dengan --virtual-time-budget memalsukan performance.now())
//   ?dbg=a,b,c     mematikan biaya satu per satu: sun0 (tanpa bayangan matahari), fog0, hemi0, pbr0 (tanpa normal/roughness map),
//                  tex0 (tanpa tekstur warna), roof0 / roofrecv0 / roofcast0 (atap)
//   ?matrix=R      mengukur beberapa susunan lampu bergantian sebanyak R putaran dan melaporkan median tiap susunan
import { createLampLights, disposeLampLights, LAMP } from './lamps.js';
import { house } from './house.js';
import { params } from './url-options.js';

export async function runBench(n, { stage, orbit, options }) {
  const { renderer, scene, camera, sun, hemi } = stage;
  const checkEl = document.getElementById('check');
  const $ = (id) => document.getElementById(id);
  while (!window.__ready) await new Promise((r) => setTimeout(r, 100));
  renderer.setAnimationLoop(null);   // nothing else may render while we measure
  await new Promise((r) => setTimeout(r, 300));
  options.applyOptions();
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
  // ?hide=a,b hides objects by name (e.g. rumput_3d, pegunungan_kalimantan, hutan_jauh_tajuk) to see what each one costs
  const hide = new Set((params.get('hide') ?? '').split(',').filter(Boolean));
  if (hide.size) scene.traverse((o) => { if (hide.has(o.name)) o.visible = false; });
  const px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // reading a pixel waits until the GPU has finished
  const measure = async (frames) => {
    stage.env.cullGrass?.(camera);                             // LOD rumput seperti di loop render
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
  // ?ab=a,b;c;d&rounds=R measures set-ups one after the other in one page: first everything visible, then with each
  // ';'-separated group hidden (a name matches objects / components whose name starts with it)
  // ';'-separated group hidden (names of objects or of components, e.g. rumput_3d or pohon_tinggi). Median per set-up.
  if (params.has('ab')) {
    const groups = params.get('ab').split(';').map((g) => g.split(',').filter(Boolean));
    const owners = (o) => { const n = []; for (let a = o; a; a = a.parent) { n.push(a.name); if (a.userData?.component) n.push(a.userData.component); } return n; };
    const members = groups.map((g) => { const set = new Set(g), list = []; scene.traverse((o) => { if (o.isMesh && owners(o).some((n) => [...set].some((g) => n?.startsWith(g)))) list.push(o); }); return list; });
    const configs = [{ name: 'semua', list: [] }, ...groups.map((g, i) => ({ name: `tanpa ${g.join('+')}`, list: members[i] }))];
    const times = configs.map(() => []);
    let calls = [];
    for (let r = 0; r < Number(params.get('rounds') || 3); r++) {
      for (const [i, c] of configs.entries()) {
        for (const o of c.list) o.visible = false;
        times[i].push(await measure(n));
        calls[i] = `${Math.round(renderer.info.render.calls / n)} dc/${Math.round(renderer.info.render.triangles / n / 1000)}k tri`;
        for (const o of c.list) o.visible = true;
      }
    }
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const base = med(times[0]);
    show('bench', 'bench ' + configs.map((c, i) => `${c.name} [${members[i - 1]?.length ?? 0} mesh]: ${med(times[i]).toFixed(0)} ms (${(med(times[i]) / base * 100).toFixed(0)}%, ${calls[i]})`).join(' | '));
    return;
  }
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
        disposeLampLights(house.lampLights);
        LAMP.merge = c.mode === 'merged';
        LAMP.pool = c.mode !== 'lantern' && c.mode !== 'merged';   // (the bench compares the lamp modes: its configs say which)
        LAMP.shadowZones = c.zones ?? ALL;
        house.lampLights = createLampLights(scene, house.lampPositions, orbit.target);
        $('opt-lamps').checked = c.lamps !== false;
        $('opt-lamp-shadows').checked = c.shadows !== false;
        options.applyOptions();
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
