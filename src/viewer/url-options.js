// Opsi lewat alamat (URL) untuk demo, screenshot, dan pengujian. Semuanya hanya memilih keadaan awal;
// pengunjung biasa tidak memakainya.
//
//   Kamera orbit      ?cam=x,y,z&look=x,y,z
//   Tampilan          ?night  ?noroof  ?tm=aces|agx|neutral (kurva tone mapping)
//   Lampu             ?lamps=0  ?lampshadows=0  ?shadowzones=tilong,amin  ?pool=0|1  ?merge=1
//   Debug             ?colliders  ?placeholders=0  ?perf=off  ?noload (lewati layar loading)
//   Mode jalan        ?walk=fpp|tpp|spectator   mulai berjalan di sudut pandang itu
//                     ?at=x,y,z                 posisi kaki awal (bukan di tangga kiri)
//                     ?view=yaw,pitch           arah pandang awal, derajat (yaw 0 = menghadap -Z)
//                     ?pose=idle|walk,<fase>|run,<fase>|jump,<s>|fall,<s>|land,<s>|crouch,<s>
//                                               bekukan karakter pada pose itu
//                     ?face=derajat             arah badan untuk ?pose
//                     ?fly=x,y,z                posisi awal kamera spectator
//   Info              ?info=<id>  ?koleksi=<id>  ?hover=<id>  (dibaca di loader.js)
//   Pengukuran        ?bench=N  ?matrix=R  ?ab=...  ?hide=...  ?dbg=...  ?clock=<url>  (bench.js)
//                     ?fps (pengukur fps / frame terlama)  ?env=0 (tanpa taman, pohon, rumput 3D, gunung, hutan jauh)
export const params = new URLSearchParams(location.search);

const vec = (s) => (s ? s.split(',').map(Number) : null);

export const DEBUG = (() => {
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

// Posisi dan titik pandang awal kamera orbit (null kalau tidak diberikan).
const cam = vec(params.get('cam')), look = vec(params.get('look'));
export const CAM_AT = cam?.length === 3 ? cam : null;
export const LOOK_AT = look?.length === 3 ? look : null;
