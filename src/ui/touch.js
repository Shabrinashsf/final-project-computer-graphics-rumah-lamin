// KONTROL SENTUH untuk mode jalan: stik (bergerak), tombol lompat (juga "naik" untuk spectator), tombol lari, dan seret
// pada tampilan 3D untuk melihat sekitar. Hanya dibuat di layar sentuh (pointer: coarse) atau dengan ?touch=1.
// state: { x, y (stik, -1..1; y ke atas = maju), run, jump }. look(dx, dy) dipanggil dengan seretan dalam piksel.
const STICK_R = 46;      // px the knob may travel from the centre
const DEAD = 0.12;       // fraction of the travel that counts as "not touched"
const RUN_AT = 0.92;     // pushing the stick this far (or the run toggle) runs

// The stick vector for a knob offset (dx, dy in px, screen coordinates: y down). Pure, tested in Node.
export function stickVector(dx, dy, radius = STICK_R, dead = DEAD) {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { x: 0, y: 0, mag: 0 };
  const m = Math.min(1, len / radius);
  if (m < dead) return { x: 0, y: 0, mag: 0 };
  const k = (m - dead) / (1 - dead) / m;                 // 0 at the dead zone, 1 at the rim
  return { x: (dx / len) * m * k, y: (-dy / len) * m * k, mag: m };
}

export const isTouchDevice = (params = new URLSearchParams(location.search)) =>
  params.get('touch') === '1' || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);

export function createTouchControls({ host, canvas, look, enabled = isTouchDevice() }) {
  const state = { x: 0, y: 0, run: false, jump: false };
  if (!enabled) return { enabled: false, state, show() {} };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const layer = el('div', 'ui-touch'); layer.hidden = true;
  const stick = el('div', 'ui-stick'), knob = el('div', 'ui-stick-knob');
  stick.append(knob);
  const jump = el('button', 'ui-touch-btn', 'Lompat'); jump.id = 'ui-touch-jump'; jump.type = 'button';
  const run = el('button', 'ui-touch-btn', 'Lari'); run.id = 'ui-touch-run'; run.type = 'button';
  layer.append(stick, jump, run);
  host.append(layer);

  // the stick
  let stickId = null, cx = 0, cy = 0;
  const moveStick = (e) => {
    const v = stickVector(e.clientX - cx, e.clientY - cy);
    state.x = v.x; state.y = v.y;
    state.runStick = v.mag >= RUN_AT;
    const len = Math.hypot(e.clientX - cx, e.clientY - cy) || 1, m = Math.min(len, STICK_R);
    knob.style.transform = `translate(${((e.clientX - cx) / len) * m}px, ${((e.clientY - cy) / len) * m}px)`;
  };
  stick.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId; stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    moveStick(e); e.preventDefault();
  });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) moveStick(e); });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; state.x = state.y = 0; state.runStick = false; knob.style.transform = '';
  };
  stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);

  // buttons
  jump.addEventListener('pointerdown', (e) => { state.jump = true; jump.setPointerCapture(e.pointerId); e.preventDefault(); });
  const jumpEnd = () => { state.jump = false; };
  jump.addEventListener('pointerup', jumpEnd); jump.addEventListener('pointercancel', jumpEnd);
  run.addEventListener('click', () => { state.run = !state.run; run.classList.toggle('is-on', state.run); });

  // looking: drag on the 3D view (not on the stick, a button, a pin or a card: those are other elements)
  let lookId = null, lx = 0, ly = 0, active = false;
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || e.pointerType === 'mouse' || lookId !== null) return;
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    look(e.clientX - lx, e.clientY - ly);
    lx = e.clientX; ly = e.clientY;
  });
  const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  canvas.addEventListener('pointerup', endLook); canvas.addEventListener('pointercancel', endLook);

  return {
    enabled: true,
    state,
    get running() { return state.run || !!state.runStick; },
    // called when walk mode starts / ends
    show(on) {
      active = on; layer.hidden = !on;
      if (!on) { state.x = state.y = 0; state.jump = false; state.run = false; state.runStick = false; run.classList.remove('is-on'); knob.style.transform = ''; }
    },
  };
}
