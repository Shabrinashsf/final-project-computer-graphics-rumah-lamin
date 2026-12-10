// Isi rumah yang sudah dimuat, dipakai banyak modul. Diisi oleh loader.js setelah model selesai dirakit.
//
//   colliders         kotak tabrakan (Box3) untuk berjalan, dari mesh col_* (walk/collision.js)
//   roofs             kotak dunia tiap atap, untuk menyembunyikan penanda info yang tembus atap
//   blocked(a, b)     true kalau garis pandang dari titik a ke b terhalang dinding, perabot, atau atap
//   placeholderGroups instance yang masih berupa placeholder (bisa disembunyikan dari panel dev)
//   lampLights        cahaya lampion (lamps.js); lampPositions/lampCores: letak dan inti pijar lampion
//   helpers           garis bantu debug: kotak tabrakan dan sumbu anchor (debug.js)
//   hotspotGroup      bola penanda hotspot lama (hotspots.js)
//   highlightEntries  bahan placeholder yang bisa disorot (debug.js)
export const house = {
  colliders: [],
  roofs: [],
  blocked: () => false,
  placeholderGroups: [],
  lampLights: [],
  lampPositions: [],
  lampCores: [],
  lanternCount: 0,
  helpers: {},
  hotspotGroup: null,
  highlightEntries: [],
};
