// DENAH KECIL saat berjalan: denah lantai (ROOM_RECTS di rooms.js), ruang tempat pengunjung berdiri menyala, dan
// panah untuk posisi dan arah pandang. Utara ke atas = bagian belakang rumah di atas, jadi "maju" pada yaw 0 (menghadap -Z) menunjuk ke atas.
// Digambar dengan SVG (bukan WebGL), jadi tidak membebani render 3D.
import { ROOM_RECTS, roomRectAt } from './rooms.js';

const NS = 'http://www.w3.org/2000/svg';
const VIEW = { x: -16.5, z: -16.2, w: 33, h: 24.2 };

export function createMinimap(host) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${VIEW.x} ${VIEW.z} ${VIEW.w} ${VIEW.h}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Denah rumah dengan posisimu');
  const mk = (tag, attrs, parent = svg) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent.append(e); return e; };
  const rects = new Map();
  for (const r of ROOM_RECTS) {
    const g = mk('g', {});
    rects.set(r.id, mk('rect', { class: 'ui-map-room', x: r.x0, y: r.z0, width: r.x1 - r.x0, height: r.z1 - r.z0 }, g));
    const t = mk('text', { class: 'ui-map-label', x: (r.x0 + r.x1) / 2, y: (r.z0 + r.z1) / 2, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, g);
    t.textContent = r.label;
  }
  const me = mk('g', { class: 'ui-map-me' });
  mk('circle', { r: 1.35 }, me);
  mk('path', { d: 'M0 -3.4 L1.7 -0.8 L-1.7 -0.8 Z' }, me);
  const box = document.createElement('div');
  box.className = 'ui-map ui-surface'; box.hidden = true;
  box.append(svg);
  host.append(box);
  let active = null, lastKey = '';
  return {
    get element() { return box; },
    // x, z: world position; yaw: the view direction in radians (0 looks down -Z, positive turns left); show: false hides it
    update(x, z, yaw, show) {
      if (box.hidden === show) box.hidden = !show;
      if (!show) return;
      const key = `${x.toFixed(2)},${z.toFixed(2)},${yaw.toFixed(2)}`;
      if (key === lastKey) return;
      lastKey = key;
      const cx = Math.max(VIEW.x + 1, Math.min(VIEW.x + VIEW.w - 1, x)), cz = Math.max(VIEW.z + 1, Math.min(VIEW.z + VIEW.h - 1, z));
      me.setAttribute('transform', `translate(${cx.toFixed(2)} ${cz.toFixed(2)}) rotate(${(-yaw * 180 / Math.PI).toFixed(1)})`);
      const here = roomRectAt(x, z)?.id ?? null;
      if (here !== active) {
        rects.get(active)?.classList.remove('is-here');
        rects.get(here)?.classList.add('is-here');
        active = here;
      }
    },
  };
}
