// INFO BENDA PAMER (koleksi) di dalam dalam amin. Orbit: klik benda; jalan: bidik dalam jangkauan lalu tekan E.
//   Data     public/data/koleksi.json: { alias: { komponen: kunci }, items: { kunci: { judul, asal, bahan, penempatan, makna, motif, sumber, draft } } }
//   Konsep   Raycasting: benda ditemukan dengan sinar terhadap kotaknya (dari batas mesh bagian dan matriks instance),
//            jadi GPU instancing tidak jadi masalah.
//   Aset     Benda pamer dibuat oleh tools/generate/koleksi.mjs dan perabot.mjs.
import { Box3, Matrix4, Vector3 } from 'three';

export async function loadKoleksi(base) {
  try {
    const res = await fetch(`${base}data/koleksi.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.warn('koleksi.json', e);
    return { alias: {}, items: {} };
  }
}

export const itemKey = (data, component) => data.alias?.[component] ?? component;

// targets: [{ id, key, box: Box3 (world) }] for every instance whose component has an info entry
export function makeTargets(instances, parts, data) {
  const out = [];
  for (const inst of instances) {
    const key = itemKey(data, inst.kind ?? inst.component);    // kind: the manifest component (the viewer's instances carry it)
    if (!data.items?.[key] || !parts[inst.id]) continue;
    const box = new Box3();
    for (const m of parts[inst.id].meshes) {
      if (m.name?.startsWith('col_')) continue;
      const b = new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(m.matrix);
      box.union(b);
    }
    if (box.isEmpty()) continue;
    box.applyMatrix4(new Matrix4().copy(inst.matrix));
    box.expandByScalar(0.03);                             // a thin blade or a flat mat is still easy to point at
    out.push({ id: inst.id, key, box });
  }
  return out;
}

// the nearest target the ray hits, within maxDist (metres); null if none
export function pick(ray, targets, maxDist = Infinity) {
  let best = null, bestD = maxDist;
  const p = new Vector3();
  for (const t of targets) {
    if (!ray.intersectBox(t.box, p)) continue;
    const d = p.distanceTo(ray.origin);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

// fills the panel element with an item's info: header (category, title, origin), the summary, the facts, sections, the parts or
// motifs, the sources (links) and a note when the text is a draft. Returns the close button.
export function renderPanel(el, item) {
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  el.textContent = '';
  const head = make('header', 'k-head');
  const close = make('button', 'k-close', '×');
  close.type = 'button'; close.setAttribute('aria-label', 'Tutup');
  if (item.kategori) head.append(make('span', 'k-chip', item.kategori));
  head.append(make('h2', 'k-title', item.judul));
  if (item.asal) head.append(make('p', 'k-origin', item.asal));
  el.append(close, head);
  const body = make('div', 'k-body');
  if (item.ringkasan) body.append(make('p', 'k-lead', item.ringkasan));
  const facts = [...(item.fakta ?? [])];
  if (item.penempatan) facts.push({ label: 'Di rumah ini', isi: item.penempatan });
  if (facts.length) {
    const dl = make('dl', 'k-facts');
    for (const f of facts) dl.append(make('dt', null, f.label), make('dd', null, f.isi));
    body.append(dl);
  }
  for (const [title, key] of [['Fungsi', 'fungsi'], ['Makna', 'makna']]) {
    if (!item[key]) continue;
    const sec = make('section', 'k-sec');
    sec.append(make('h3', null, title), make('p', null, item[key]));
    body.append(sec);
  }
  const parts = item.bagian ?? item.motif ?? [];
  if (parts.length) {
    const sec = make('section', 'k-sec');
    sec.append(make('h3', null, item.bagianJudul ?? 'Bagian'));
    const ul = make('ul', 'k-parts');
    for (const p of parts) { const li = make('li'); li.append(make('strong', null, p.nama), make('span', null, p.arti)); ul.append(li); }
    sec.append(ul);
    body.append(sec);
  }
  const src = Array.isArray(item.sumber) ? item.sumber : item.sumber ? [{ judul: item.sumber }] : [];
  if (src.length) {
    const sec = make('section', 'k-src');
    sec.append(make('h3', null, 'Sumber'));
    const ol = make('ol');
    for (const s of src) {
      const li = make('li');
      if (s.url) { const a = make('a', null, s.judul); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append(a); } else li.textContent = s.judul;
      ol.append(li);
    }
    sec.append(ol);
    body.append(sec);
  }
  if (item.draft) body.append(make('p', 'k-draft', 'Sebagian teks masih sementara: perlu diperiksa dan dilengkapi.'));
  body.append(make('p', 'k-tip', 'Roda mouse: gulir · E atau Esc: tutup'));
  el.append(body);
  body.scrollTop = 0;
  return close;
}
