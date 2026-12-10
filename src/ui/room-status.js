// Penunjuk "kamu di mana" saat berjalan: chip nama ruang (kanan atas), denah kecil (minimap.js), dan
// tulisan "Klik layar untuk mulai berjalan". Hanya UI HTML/SVG; posisi pengunjung diberikan dari luar.
import { roomAt } from './rooms.js';
import { createMinimap } from './minimap.js';

const $ = (id) => document.getElementById(id);

export function createRoomStatus({ app, hud }) {
  const minimap = createMinimap(app);
  let roomShown = null;

  return {
    // at: posisi pengunjung { x, z } (badan, atau kamera untuk spectator); yaw: arah pandang (radian)
    update(at, yaw) {
      minimap.update(at.x, at.z, yaw, hud.settings.minimap !== false);
      const room = roomAt(at.x, at.z);
      if (room === roomShown) return;
      roomShown = room;
      const chip = $('ui-room');
      chip.hidden = !room;
      if (!room) return;
      chip.textContent = '';
      const small = document.createElement('small'); small.textContent = 'Kamu di';
      chip.append(small, room);
      chip.style.setProperty('--ui-room-top', `${$('hud').getBoundingClientRect().bottom - app.getBoundingClientRect().top + 8}px`);
      chip.style.animation = 'none'; void chip.offsetWidth; chip.style.animation = '';   // putar lagi animasi muncul
    },
    // "Klik layar untuk mulai berjalan" tampil sampai mouse ditangkap (layar sentuh tidak menangkap mouse)
    updateStartHint(show) {
      const el = $('ui-start');
      if (el.hidden === show) el.hidden = !show;
    },
    // keluar dari mode jalan: sembunyikan semuanya
    reset() {
      minimap.update(0, 0, 0, false);
      $('ui-room').hidden = true;
      roomShown = null;
      $('ui-start').hidden = true;
    },
  };
}
