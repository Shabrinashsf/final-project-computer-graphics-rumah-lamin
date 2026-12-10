// SISTEM INFO: satu cara menemukan dan membaca info hotspot dan benda pamer (items.js menyusun daftarnya).
//   penanda   pin HTML kecil di titik jangkar tiap benda (diproyeksikan ke layar tiap frame), memudar menurut jarak
//   fokus     orbit: benda di bawah mouse; jalan: benda/hotspot yang dibidik titik silang dalam jangkauan
//   kartu     kartu kecil di samping benda dengan garis penunjuk (DOM + SVG); "Selengkapnya" membuka panel samping penuh
//   panel     panel koleksi (#koleksi, koleksi.js renderPanel); hotspot memakai tata letak yang sama
//   Konsep    Proyeksi titik 3D ke layar (Vector3.project), raycasting untuk memilih benda, uji penghalang
//             (dinding/atap) agar penanda tak tembus.
// Viewer menggambar sesuai permintaan: hover hanya meminta frame bila benda yang disorot berganti, dan semua yang ada
// di sini diposisikan ulang dari frame() yang dipanggil viewer setelah tiap frame digambar.
import { Box3, Ray, Raycaster, Vector2, Vector3 } from 'three';
import { renderPanel } from '../viewer/koleksi.js';
import { aimTarget, findItem, markerState, placeCard, placeLabels } from './items.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const SVG = 'http://www.w3.org/2000/svg';

// host: the element the overlays go in (#app); panelEl: #koleksi; getMode(): 'orbit' | 'fpp' | 'tpp' | 'spectator';
// isLocked(): pointer lock is on; getReach(): metres within which a walker can aim at an item; isBlocked(from, to):
// something solid lies between two world points (occlusion of pins and hover); isTouch(): walking on a touch screen
// (no keyboard hints); getObstacles(): screen rects ({ x0, y0, x1, y1 }, relative to host) of bars that pins hide behind;
// requestRender(): ask for one frame.
export function createInfo({ camera, canvas, scene, host, panelEl, getMode, isLocked, getReach = () => 3.5, isBlocked = () => false, isTouch = () => false, getObstacles = () => [], requestRender }) {
  let items = [];
  let settings = { info: true, markers: 'always', infoStyle: 'card', autoInfo: false };
  let hovered = null;          // orbit: the item under the mouse
  let aimed = null;            // walk: the item the crosshair rests on
  let open = null;             // the item whose card or panel is shown
  let view = null;             // 'card' | 'panel'
  let openedByAim = false;     // opened automatically (autoInfo): closes again when the crosshair leaves it
  let returnFocus = null;
  let lastOcclusion = 0;
  let focusCardNext = false;   // the card was opened by the keyboard or mouse: focus it when it is first shown
  let hotItem = null;          // the item whose pin is marked as highlighted
  let openPin = null;          // the item whose pin is marked as open

  // ---- DOM
  const pinsLayer = el('div', 'ui-pins'); pinsLayer.id = 'ui-pins';
  const prompt = el('div', 'ui-prompt'); prompt.id = 'ui-prompt'; prompt.hidden = true; prompt.setAttribute('aria-hidden', 'true');
  const leader = document.createElementNS(SVG, 'svg'); leader.id = 'ui-leader'; leader.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(SVG, 'line'), dot = document.createElementNS(SVG, 'circle');
  dot.setAttribute('r', '3.5');
  leader.append(line, dot);
  leader.style.display = 'none';
  const card = el('section', 'ui-card ui-surface'); card.id = 'ui-card'; card.hidden = true;
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', 'ui-card-title'); card.tabIndex = -1;
  host.append(pinsLayer, leader, card, prompt);

  const pins = new Map();      // item.id → { el, label, style cache }
  function makePin(it) {
    const b = el('button', `ui-pin ui-pin--${it.kind}`);
    b.type = 'button';
    b.setAttribute('aria-label', `${it.title} (${it.kind === 'koleksi' ? 'koleksi' : 'info'})`);
    b.append(el('span', 'ui-pin-dot'), el('span', 'ui-pin-label', it.title));
    b.addEventListener('click', (e) => { e.stopPropagation(); openItem(it); if (document.activeElement === b) b.blur(); });   // the card took the focus (keyboard users Tab into it); a mouse click leaves nothing focused
    b.addEventListener('pointerenter', () => { if (getMode() === 'orbit') setHovered(it); });
    b.addEventListener('pointerleave', () => { if (hovered === it) setHovered(null); });
    b.style.display = 'none';   // shown by frame() once it has a place on screen
    pinsLayer.append(b);
    return { el: b, last: '', shown: false, label: null };
  }

  function setItems(list) {
    for (const p of pins.values()) p.el.remove();
    pins.clear();
    hotItem = null; openPin = null;
    items = list.map((it) => ({ ...it, box3: it.box ? new Box3(new Vector3().copy(it.box.min), new Vector3().copy(it.box.max)) : null, occluded: false }));
    for (const it of items) pins.set(it.id, makePin(it));
    lastOcclusion = 0;
    requestRender();
  }

  // ---- focus (pin marking) + prompt
  function focusItem() { return getMode() === 'orbit' ? hovered : aimed; }
  function refreshHighlight() {
    const f = settings.info ? focusItem() ?? (view === 'card' ? open : null) : null;
    if (open !== openPin) {
      pins.get(openPin?.id)?.el.classList.remove('is-open');
      pins.get(open?.id)?.el.classList.add('is-open');
      openPin = open;
    }
    if (f === hotItem) return;
    pins.get(hotItem?.id)?.el.classList.remove('is-hot');
    pins.get(f?.id)?.el.classList.add('is-hot');
    hotItem = f;
  }
  function setHovered(it) {
    if (it === hovered) return;
    hovered = it;
    canvas.style.cursor = it ? 'pointer' : '';
    refreshHighlight();
    requestRender();
  }

  // ---- card / panel
  function fillCard(it) {
    card.textContent = '';
    const close = el('button', 'ui-card-close', '×');
    close.type = 'button'; close.setAttribute('aria-label', 'Tutup');
    close.addEventListener('click', () => closeAll());
    const title = el('h2', 'ui-card-title', it.title); title.id = 'ui-card-title';
    card.append(close, el('span', `ui-chip ui-chip--${it.kind}`, it.chip), title);
    if (it.origin) card.append(el('p', 'ui-card-origin', it.origin));
    if (it.summary) card.append(el('p', 'ui-card-summary', it.summary));
    const actions = el('div', 'ui-card-actions');
    const more = el('button', 'ui-btn ui-btn--primary', 'Selengkapnya');
    more.type = 'button';
    more.addEventListener('click', () => openItem(it, { full: true }));
    actions.append(more, el('span', 'ui-card-keys', ''));
    card.append(actions);
    updateCardKeys();
  }
  function updateCardKeys() {
    const k = card.querySelector('.ui-card-keys');
    if (!k) return;
    k.textContent = isTouch() ? '' : getMode() !== 'orbit' && isLocked() ? 'E: selengkapnya · Esc: pakai mouse' : 'Esc: tutup';
  }
  function showPanel(it) {
    const close = renderPanel(panelEl, it.full);
    close.addEventListener('click', () => closeAll());
    panelEl.hidden = false;
    if (getMode() === 'orbit' || !isLocked()) close.focus({ preventScroll: true });
  }

  function openItem(it, { full = false, auto = false } = {}) {
    if (!it || !settings.info) return;
    if (!open) returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    open = it;
    openedByAim = auto;
    if (full || settings.infoStyle === 'panel') {
      view = 'panel';
      card.hidden = true;
      leader.style.display = 'none';
      showPanel(it);
    } else {
      view = 'card';
      panelEl.hidden = true;
      fillCard(it);
      card.hidden = false;
      card.style.visibility = 'hidden';   // placed in the next frame(), then shown
      focusCardNext = !auto && (getMode() === 'orbit' || !isLocked());   // a hidden element cannot take focus: frame() focuses it once it is placed
    }
    refreshHighlight();
    requestRender();
  }
  function closeAll() {
    if (!open && panelEl.hidden && card.hidden) return false;
    open = null; view = null; openedByAim = false;
    card.hidden = true;
    panelEl.hidden = true;
    leader.style.display = 'none';
    refreshHighlight();
    requestRender();
    const f = returnFocus; returnFocus = null;
    if (f && document.contains(f)) f.focus({ preventScroll: true }); else if (host.contains(document.activeElement)) document.activeElement.blur();
    return true;
  }

  // ---- picking (orbit: the mouse)
  const ray = new Raycaster(), ndc = new Vector2(), hitP = new Vector3();
  function pickAt(clientX, clientY) {
    if (!settings.info) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    let best = null, bestD = Infinity;
    for (const it of items) {
      if (!it.box3 || !ray.ray.intersectBox(it.box3, hitP)) continue;
      const d = hitP.distanceTo(ray.ray.origin);
      if (d < bestD && !isBlocked(ray.ray.origin, hitP)) { bestD = d; best = it; }
    }
    return best;
  }
  let moveTimer = 0, lastMove = 0, pending = null;
  function onPointerMove(e) {
    if (getMode() !== 'orbit') return;
    if (e.buttons) { setHovered(null); return; }             // dragging the orbit camera
    if (e.target !== canvas) return;                          // over a pin / panel: their own handlers
    pending = e;
    const now = performance.now();
    const run = () => { moveTimer = 0; lastMove = performance.now(); if (pending) setHovered(pickAt(pending.clientX, pending.clientY)); pending = null; };
    if (now - lastMove > 60) run();
    else if (!moveTimer) moveTimer = setTimeout(run, 60);
  }
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', () => { if (getMode() === 'orbit') setHovered(null); });
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });

  // orbit click on the canvas: opens what is under the mouse, or closes the card when clicking empty space.
  // Returns true when the click was used (the viewer then does nothing else with it).
  function click(e) {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return true;   // the end of a drag
    const it = pickAt(e.clientX, e.clientY);
    if (it) { openItem(it); return true; }
    return closeAll();
  }

  // walk: E opens the card of what the crosshair rests on; E again opens the full panel; once more closes it
  function pressE() {
    if (!settings.info) return false;
    if (aimed && open === aimed) {
      if (view === 'card') openItem(aimed, { full: true }); else closeAll();
      return true;
    }
    if (aimed) { openItem(aimed); return true; }
    return closeAll();
  }
  const escape = () => closeAll();

  // ---- per rendered frame
  const v = new Vector3(), camPos = new Vector3(), dir = new Vector3(), aimRay = new Ray();
  function project(p) {
    v.set(p.x, p.y, p.z).project(camera);
    const behind = v.z > 1 || v.z < -1;
    const w = host.clientWidth, h = host.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, behind, w, h };
  }
  function frame(nowMs = performance.now()) {
    const mode = getMode();
    const walk = mode !== 'orbit';
    camera.getWorldPosition(camPos);
    camera.getWorldDirection(dir);

    // occlusion: a few rays per item against the colliders, at most 5 times a second
    if (nowMs - lastOcclusion > 200) {
      lastOcclusion = nowMs;
      for (const it of items) it.occluded = settings.info && settings.markers !== 'off' ? isBlocked(camPos, it.anchor) : false;
    }

    // walk: what the crosshair rests on
    let nextAim = null;
    if (walk && isLocked() && mode !== 'spectator' && settings.info) {
      aimRay.origin.copy(camPos); aimRay.direction.copy(dir);
      nextAim = aimTarget(items, camPos, dir, getReach(), (it) => (aimRay.intersectBox(it.box3, hitP) ? hitP.distanceTo(camPos) : Infinity));
    }
    if (nextAim !== aimed) {
      aimed = nextAim;
      if (settings.autoInfo && aimed && (!open || openedByAim)) openItem(aimed, { auto: true });
      else if (!aimed && openedByAim) closeAll();
    }
    if (!walk && aimed) aimed = null;
    refreshHighlight();

    // pins (their titles are placed afterwards: a crowded view keeps only the titles that do not overlap)
    const labelEntries = [];
    const obstacles = getObstacles();
    const uiScale = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
    for (const it of items) {
      const p = pins.get(it.id);
      const s = project(it.anchor);
      const st = markerState({
        kind: it.kind, dist: camPos.distanceTo(v.set(it.anchor.x, it.anchor.y, it.anchor.z)), mode,
        markers: settings.markers, info: settings.info, behind: s.behind, occluded: it.occluded,
      });
      const visible = st.visible && s.x > -40 && s.x < s.w + 40 && s.y > -40 && s.y < s.h + 40
        && !obstacles.some((o) => s.x > o.x0 && s.x < o.x1 && s.y > o.y0 && s.y < o.y1);   // not under the bar
      if (!visible) { if (p.shown) { p.el.style.display = 'none'; p.shown = false; } continue; }
      const t = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) scale(${st.scale.toFixed(3)})`;
      const o = st.opacity.toFixed(2);
      const key = t + o;
      if (!p.shown) { p.el.style.display = ''; p.shown = true; }
      if (key !== p.last) { p.el.style.transform = t; p.el.style.opacity = o; p.last = key; }
      p.want = st.label;
      p.el.classList.toggle('is-behind', it.occluded);
      p.el.tabIndex = walk ? -1 : 0;
      labelEntries.push({
        id: it.id, x: s.x, y: s.y, r: 7 * st.scale, want: st.label, dist: camPos.distanceTo(v.set(it.anchor.x, it.anchor.y, it.anchor.z)),
        prio: it === hotItem || it === open ? 3 : it.kind === 'koleksi' ? 2 : 1,
        w: (it.title.length * 6.6 + 22) * uiScale * st.scale, h: 22 * uiScale * st.scale, dx: 11 * st.scale,
      });
    }
    const labelled = placeLabels(labelEntries);
    for (const e of labelEntries) {
      const p = pins.get(e.id), on = labelled.has(e.id);
      if (on !== p.label) { p.el.classList.toggle('has-label', on); p.label = on; }
    }

    // the prompt: orbit beside the hovered piece, walk under the crosshair
    const f = settings.info ? (walk ? aimed : hovered) : null;
    const showPrompt = f && !(open === f && view);
    prompt.hidden = !showPrompt;
    if (showPrompt) {
      prompt.textContent = '';
      prompt.append(el('strong', null, f.title), el('span', 'ui-prompt-key', walk ? (isTouch() ? 'Ketuk penanda' : 'E: lihat') : 'Klik: lihat'));
      prompt.classList.toggle('is-walk', walk);
      if (!walk) {
        const s = project(f.anchor);
        // in place of the pin's own label: just right of the dot
        prompt.style.transform = `translate(${(s.x + 12).toFixed(0)}px,${s.y.toFixed(0)}px) translateY(-50%)`;
      } else prompt.style.transform = '';
    }

    // the card follows its object
    if (view === 'card' && open) {
      updateCardKeys();
      const s = project(open.anchor);
      const onScreen = !s.behind && s.x >= 0 && s.x <= s.w && s.y >= 0 && s.y <= s.h;
      const r = placeCard({
        ax: onScreen ? s.x : null, ay: onScreen ? s.y : null, cw: card.offsetWidth, ch: card.offsetHeight, vw: s.w, vh: s.h,
        walk, topInset: topInset(),
      });
      card.classList.toggle('is-sheet', !!r.sheet);
      card.style.transform = `translate(${r.x.toFixed(0)}px,${r.y.toFixed(0)}px)`;
      card.style.visibility = '';
      if (focusCardNext) { focusCardNext = false; card.focus({ preventScroll: true }); }
      if (r.leader) {
        leader.style.display = '';
        line.setAttribute('x1', r.leader.x1); line.setAttribute('y1', r.leader.y1);
        line.setAttribute('x2', r.leader.x2); line.setAttribute('y2', r.leader.y2);
        dot.setAttribute('cx', r.leader.x1); dot.setAttribute('cy', r.leader.y1);
      } else leader.style.display = 'none';
    }
  }
  // keep the card below the visitor bar when it is on the left
  let topInsetFn = () => 0;
  const topInset = () => topInsetFn();

  return {
    setItems,
    get items() { return items; },
    applySettings(s) {
      const styleChanged = s.infoStyle !== settings.infoStyle;
      settings = { ...settings, ...s };
      if (!settings.info) { setHovered(null); aimed = null; closeAll(); }
      else if (styleChanged && open && view === 'card' && settings.infoStyle === 'panel') openItem(open, { full: true });
      pinsLayer.hidden = !settings.info || settings.markers === 'off';
      lastOcclusion = 0;
      refreshHighlight();
      requestRender();
    },
    frame,
    click,
    pressE,
    escape,
    open: openItem,
    close: closeAll,
    isOpen: () => !!open || !panelEl.hidden,
    panelOpen: () => !panelEl.hidden,
    cardOpen: () => view === 'card' && !!open,
    focusCard() { if (view === 'card') card.focus({ preventScroll: true }); else panelEl.querySelector('.k-close')?.focus({ preventScroll: true }); },
    // the viewer changed mode / perspective: forget the hover and the aim
    modeChanged() { setHovered(null); aimed = null; if (openedByAim) closeAll(); prompt.hidden = true; requestRender(); },
    setTopInset(fn) { topInsetFn = fn; },
    // debug / screenshots: ?info=<id> opens a card, ?hover=<id> highlights as if the mouse were on it
    openById(id, opts) { const it = findItem(items, id); if (it) openItem(it, opts); return it; },
    hoverById(id) { const it = findItem(items, id); setHovered(it); return it; },
    get hovered() { return hovered; },
    get aimed() { return aimed; },
    get openItem() { return open; },
  };
}

// Occlusion against the walk colliders ({ min, max } boxes): is anything solid between `from` and `to`? The last 0.35 m
// before `to` are ignored (a piece's own collider, the table it stands on). A box the ray starts inside does not count.
export function makeBlockedTest(colliders, { skipEnd = 0.35 } = {}) {
  const r = new Ray(), p = new Vector3(), d = new Vector3(), tmp = new Vector3();
  const boxes = colliders.map((c) => (c.isBox3 ? c : new Box3(new Vector3().copy(c.min), new Vector3().copy(c.max))));
  return (from, to) => {
    d.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const len = d.length();
    if (len < 1e-3) return false;
    r.origin.set(from.x, from.y, from.z);
    r.direction.copy(d).divideScalar(len);
    const maxT = len - skipEnd;
    for (const b of boxes) {
      if (b.containsPoint(r.origin)) continue;
      if (r.intersectBox(b, p) && tmp.subVectors(p, r.origin).length() < maxT) return true;
    }
    return false;
  };
}
