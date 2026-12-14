// Panel dev (kiri atas, tombol bantu): saklar yang mengubah isi scene, dan tempat semua perubahan itu
// diterapkan sekaligus lewat applyOptions().
//
//   placeholder  tampilkan/sembunyikan bagian yang masih berupa kotak sementara
//   hotspot      bola penanda hotspot lama
//   colliders    garis kotak tabrakan   anchors   sumbu anchor tiap bagian
//   highlight    sorot placeholder      night     siang/malam
//   lamps        nyalakan lampion       lamp-shadows  bayangan lampion
//
// OPTIMASI: semua lampion tetap menyala siang dan malam, tetapi bayangan lampion hanya di malam hari (lamps.js,
// setLamps): siang hari lampion redup dan bayangannya tak terlihat, padahal 9 peta bayangan kubus dibaca di tiap
// piksel rumah. loader.js mengompilasi shader untuk siang dan malam saat layar loading, jadi menekan Malam tidak tersendat.
//
// Aturan penting: lampu, bayangan, dan malam harus ditentukan SEBELUM frame pertama; mengubahnya
// belakangan memaksa semua material dikompilasi ulang (lambat).
import { setHighlight } from './debug.js';
import { setLamps, refreshShadows, shadowCount, createLampLights, disposeLampLights, LAMP } from './lamps.js';
import { house } from './house.js';
import { params } from './url-options.js';
import { redraw } from '../state.js';

const $ = (id) => document.getElementById(id);
const IDS = ['opt-placeholders', 'opt-hotspots', 'opt-colliders', 'opt-anchors', 'opt-highlight', 'opt-night', 'opt-lamps', 'opt-lamp-shadows'];

export function createOptions({ stage, orbit }) {
  // Terapkan keadaan semua saklar ke scene.
  function applyOptions() {
    redraw();
    const showPh = $('opt-placeholders').checked;
    house.placeholderGroups.forEach((g) => (g.visible = showPh));
    if (house.helpers.colliders) house.helpers.colliders.visible = $('opt-colliders').checked;
    if (house.helpers.anchors) house.helpers.anchors.visible = $('opt-anchors').checked;
    if (house.hotspotGroup) house.hotspotGroup.visible = $('opt-hotspots').checked;
    setHighlight(house.highlightEntries, $('opt-highlight').checked);
    stage.setNight($('opt-night').checked);
    setLamps(house.lampLights, house.lampCores, { on: $('opt-lamps').checked, shadows: $('opt-lamp-shadows').checked, night: $('opt-night').checked });
    refreshShadows([stage.sun, ...house.lampLights]);   // geometri yang terlihat mungkin berubah (placeholder)
    const li = $('lamp-info');
    if (li) li.textContent = `Lamps: ${house.lanternCount} lanterns, ${house.lampLights.length} lights, ${shadowCount(house.lampLights)} casting shadows`;
  }

  // Buat ulang cahaya lampion (saat mode lampu berubah: per lampion <-> kolam 4 cahaya).
  function rebuildLamps() {
    disposeLampLights(house.lampLights);
    house.lampLights = createLampLights(stage.scene, house.lampPositions, orbit.target);
    applyOptions();
  }

  // Opsi URL yang memengaruhi saklar dan lampu. Harus dipanggil sebelum loadHouse().
  function applyUrl() {
    if (params.has('night')) $('opt-night').checked = true;
    if (params.has('colliders')) $('opt-colliders').checked = true;
    if (params.get('placeholders') === '0') $('opt-placeholders').checked = false;
    if (params.get('lamps') === '0') $('opt-lamps').checked = false;
    if (params.get('lampshadows') === '0') $('opt-lamp-shadows').checked = false;
    if (params.get('shadowzones')) LAMP.shadowZones = params.get('shadowzones').split(',');
    if (params.get('merge') === '1') LAMP.merge = true;   // mode lama: cahaya digabung (lebih murah)
  }

  for (const id of IDS) {
    $(id).addEventListener('change', () => {
      applyOptions();
      $(id).blur();   // supaya tombol F / Spasi tetap sampai ke halaman
    });
  }

  return { applyOptions, rebuildLamps, applyUrl };
}
