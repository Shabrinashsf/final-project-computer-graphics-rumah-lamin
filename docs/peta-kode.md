# Peta Kode

Dokumen ini menjawab satu pertanyaan: **"kode untuk ini ada di mana?"**
Mulai dari bagian 3 kalau sedang ditanya soal konsep grafika, dan dari bagian 4 kalau ditanya soal sebuah aset.

## 1. Alur besar (dari aset sampai layar)

```
tools/generate/*.mjs        Membuat tiap BAGIAN rumah dengan Three.js di Node
        |                    (geometri, material, anchor, collider)  ->  parts/<area>/*.glb
        v
tools/build-models.mjs      Menempelkan bagian-bagian lewat anchor sesuai src/assembly/manifest.json
        |                    ->  public/model/<area>.glb   (eksterior, interior, atap, props)
        v
src/viewer/loader.js        Browser mengunduh GLB (assemble.js), memasukkannya ke scene,
        |                    mengompilasi shader, menggambar frame pertama
        v
src/main.js                 Loop render: tiap frame -> mode orbit ATAU mode jalan -> renderer.render()
```

Dua kelompok kode yang berbeda, jangan tertukar:

| Kelompok | Folder | Berjalan di | Isinya |
|---|---|---|---|
| **Pembuat aset** | `tools/` | Node (`npm run gen`) | membuat bentuk 3D: `BoxGeometry`, `LatheGeometry`, `ExtrudeGeometry`, material, tekstur |
| **Aplikasi (viewer)** | `src/` | Browser | menampilkan: kamera, cahaya, bayangan, jalan, UI |

Jadi "kode Three.js untuk aset X" ada di **`tools/generate/`** (bentuknya), sedangkan "kode Three.js untuk menampilkannya"
(cahaya, bayangan, kamera) ada di **`src/`**.

## 2. Peta folder

```
src/
  main.js                  Titik masuk: merakit modul, peta tombol keyboard, loop render
  state.js                 Bendera bersama: ready, needsRender, walking, perspective
  viewer/                  Segala yang menampilkan rumah di scene
    stage.js               Renderer, scene, kamera, matahari, kabut, siang/malam
    loader.js              Urutan memuat rumah sampai frame pertama
    assemble.js            Memuat GLB, bayangan, collider, titik lampu, GPU instancing
    environment.js         Langit fisik, cahaya ambient dari langit, tanah jauh, gunung, hutan jauh, rumput 3D berangin
    lamps.js, lamp-pool.js Cahaya lampion (PointLight) dan kolam cahaya
    chunk.js               Memotong atap raksasa jadi sel agar frustum culling bekerja
    quality.js, perf.js    Pengaturan kualitas dan penurun kualitas otomatis
    options.js             Saklar panel dev -> isi scene
    house.js               Isi rumah yang sudah dimuat (collider, lampu, ...)
    url-options.js         Semua opsi ?alamat (kamera, mode jalan, debug)
    koleksi.js, hotspots.js  Data info benda pamer dan ruangan
    debug.js, report.js, bench.js  Alat bantu pengembang
  walk/                    Mode jalan
    walk-mode.js           Penyatu: input -> fisika -> animasi -> kamera, tiap frame
    collision.js           Fisika pemain dan tabrakan (murni, tanpa render)
    gait.js                Animasi jalan prosedural (murni)
    character.js           Badan karakter (bola dan kapsul pada sendi) + bayangan semu
    camera-rig.js          Kamera FPP, TPP, spectator
    flashlight.js          Senter (SpotLight)
  assembly/                Perakitan berbasis anchor (dipakai browser dan Node)
    manifest.json          Daftar bagian dan di mana ditempel
    solve.js, check.js     Menghitung letak, memeriksa melayang/tumpang tindih
  ui/                      Antarmuka HTML di atas tampilan 3D (bukan WebGL)
    info.js, items.js      Penanda, kartu, dan panel info (proyeksi 3D ke layar, raycast)
    hud.js, settings*.js   Bilah atas dan pengaturan
    minimap.js, rooms.js, room-status.js   Denah kecil dan nama ruangan
    hints.js, toolbar.js, loading.js, touch.js
tools/
  generate/                Pembuat bentuk tiap aset (bagian 4)
  lib/                     Pustaka pembangun: geom.mjs (bentuk dasar, bahan), glb-*.mjs, shape-collider.mjs, ...
  build-models.mjs         parts -> public/model
  check.mjs                Pemeriksa model tanpa browser
parts/<area>/*.glb         Hasil generator (satu file per bagian)
public/model/<area>.glb    Model gabungan yang dimuat aplikasi (jangan diubah tangan)
public/textures/<area>/    Tekstur (diolah dari resource/textures-raw oleh tools/process-textures.py)
public/data/               Teks info: hotspot-*.json (ruangan) dan koleksi.json (benda pamer)
tests/                     Tes otomatis (npm test)
```

## 3. "Konsep grafika ini ada di mana?"

| Konsep | Di mana | Bagian yang dicari |
|---|---|---|
| **Kamera perspektif**, proyeksi, FOV | `src/viewer/stage.js` | `new PerspectiveCamera(60, ...)`; saat jendela berubah: `camera.updateProjectionMatrix()` |
| FOV dari pengaturan | `src/viewer/quality.js` | `applySettings` -> `camera.fov` |
| **Kamera orbit** | `src/main.js` | `new OrbitControls(...)` |
| **Kamera orang pertama / ketiga / spectator** | `src/walk/camera-rig.js` | `fppEye`, `stepTpp`, `stepSpectator` |
| Mouse look (pointer lock) | `src/walk/walk-mode.js` | `PointerLockControls` |
| **Cahaya ambient** (langit dan tanah) | `src/viewer/stage.js` | `HemisphereLight`; `environment.js`: `LightProbe` |
| **Cahaya terarah** (matahari) | `src/viewer/stage.js` | `DirectionalLight` bernama `sun` |
| **Cahaya titik** (lampion) | `src/viewer/lamps.js` | `createLampLights` -> `PointLight` |
| **Cahaya sorot** (senter) | `src/walk/flashlight.js` | `SpotLight` |
| **Shadow mapping** matahari | `src/viewer/stage.js` | `sun.shadow.*` (ukuran peta 2048, `bias`, `normalBias`) |
| Shadow map lampu (kubus 6 sisi) | `src/viewer/lamps.js` | `make()` dan `shadow.mapSize` |
| Bayangan statis (digambar sekali) | `stage.js`, `lamps.js` | `shadow.autoUpdate = false`; `refreshShadows()` |
| Bayangan semu karakter | `src/walk/character.js` | `createBlobShadow` (tekstur lingkaran lembut) |
| **Tone mapping** (AgX) dan exposure | `src/viewer/stage.js` | `renderer.toneMapping`, `SKY.day/night.exposure` |
| **Kabut** | `src/viewer/stage.js` | `scene.fog = new Fog(...)` |
| **Langit fisik**, cube map | `src/viewer/environment.js` | `makeSky`, `CubeCamera` |
| Siang / malam | `src/viewer/stage.js` | `setNight()` |
| **Material PBR** (kekasaran, normal map) | `tools/lib/geom.mjs` | `MAT` (bahan bersama) dan `mat()` |
| **Tekstur** dan UV per meter | `tools/lib/geom.mjs` | `meterUVs()`; berkas gambar di `public/textures/` |
| Tekstur transparan (alpha test) | `tools/lib/geom.mjs` | `cutout()` |
| Material menyala (emissive) | `tools/lib/geom.mjs` `glow()`; `src/viewer/lamps.js` `setLamps` (`emissiveIntensity`) | |
| **GPU instancing** | `src/viewer/assemble.js` | `instanceRepeats()` -> `InstancedMesh` |
| **Frustum culling** atap besar | `src/viewer/chunk.js` | `chunkBigMeshes()` |
| Kompresi geometri (Draco) | `tools/lib/glb-compress.mjs`; dekoder di `assemble.js` | `DRACOLoader` |
| Pemuat model (glTF) | `src/viewer/assemble.js` | `GLTFLoader` |
| Menggambar hanya saat berubah | `src/main.js`, `src/state.js` | `needsRender`, loop `setAnimationLoop` |
| Animasi angin rumput dan daun (shader verteks) | `src/viewer/environment.js` (rumput), `src/viewer/loader.js` (daun `Daun_Ranting`) | `onBeforeCompile`, `uTime`; dibatasi `WIND_FPS` di `main.js` |
| Rumput 3D (20.000 helai, petak 12 m agar frustum culling bekerja, Lambert) | `src/viewer/environment.js` | `InstancedMesh` per petak di grup `rumput_3d`; disembunyikan di kualitas Rendah (`quality.js`) |
| LOD rumput (mengecil 16–24 m, petak jauh tidak digambar) | `src/viewer/environment.js` | `GRASS_NEAR`, `GRASS_FAR`, `cullGrass()` (dipanggil di loop `main.js`) |
| Bayangan lampion hanya di malam hari; shader siang dan malam dikompilasi saat loading | `src/viewer/lamps.js` `setLamps`, `src/viewer/loader.js` langkah 7 | `castShadow`, `compileAsync` |
| Resolusi: Otomatis maks 1x, Tinggi maks 1,5x | `src/ui/settings.js` | `qualityPlan` |
| Material luar tidak menghitung lentera | `src/viewer/environment.js` `skipLanternLights`; `loader.js` `outdoorSkipsLanterns` | `ShaderChunk.lights_fragment_begin` |
| Pra-kompilasi shader, frame pemanasan | `src/viewer/loader.js` | langkah 7 dan 8 |
| Penyesuaian kualitas otomatis (LOD sederhana) | `src/viewer/perf.js`, `quality.js`, `lamp-pool.js` | |
| **Tabrakan** (AABB, lingkaran lawan kotak) | `src/walk/collision.js` | `stepPlayer`, `pushOut` |
| Collider mengikuti bentuk benda | `tools/lib/shape-collider.mjs` | `shapeColliders` |
| **Animasi karakter** (prosedural, IK) | `src/walk/gait.js` | `stepGait`, `gaitPose` |
| **Hierarki transformasi** (sendi) | `src/walk/character.js` | `joint()`, `limb()`, `applyPose` |
| **Raycasting** (memilih benda) | `src/viewer/koleksi.js`, `src/ui/info.js` | `Raycaster`, `Ray` |
| **Proyeksi 3D ke layar** (penanda info) | `src/ui/info.js` | `Vector3.project` |
| Uji garis pandang terhalang | `src/ui/info.js` `makeBlockedTest`; `src/viewer/loader.js` `roofBlocked` | |
| **Anchor / perakitan** | `src/assembly/solve.js`, `manifest.json` | |
| Geometri prosedural: putar, ekstrusi, tabung | `tools/generate/eksterior-tiang.mjs`, `tiang-penyangga.mjs`, `lampu.mjs` | `LatheGeometry`, `ExtrudeGeometry`, `TubeGeometry` |
| Penyederhanaan segitiga (LOD statis) | `tools/lib/geom.mjs` `simplify`; `tools/lib/sketchfab.mjs` | `MeshoptSimplifier` |

## 4. "Aset ini dibuat di mana?"

Nama dalam kolom pertama sama dengan nama komponen di `src/assembly/manifest.json`.
Hasil generator ada di `parts/<area>/<nama>.glb`.

| Aset | Pembuat bentuknya | Catatan |
|---|---|---|
| `lantai` (dek) | `tools/generate/eksterior.mjs` + `eksterior-kolong.mjs` | gelagar, balok anak, papan lantai, bayangan kolong |
| `tiang`, `tiang_ukir` | `tools/generate/eksterior-tiang.mjs` | tiang panggung bulat dan tiang patung berukir |
| `dinding_luar`, `pagar` | `tools/generate/eksterior.mjs`; dinding: `tools/lib/walls.mjs`; motif pagar: `tools/lib/motif-trace.mjs` | |
| `tangga` | `tools/generate/eksterior-tangga.mjs` | dua tangga di sudut depan |
| `dinding_dalam`, `rangka` | `tools/generate/interior.mjs` | dinding pemisah ruang dan rangka atap |
| `tiang_penyangga` | `tools/generate/tiang-penyangga.mjs` | tiang berukir pemikul rangka |
| pola dinding Dayak | `tools/lib/pola.mjs` | pola 3D di dinding usei dan pita dinding dalam |
| `lampu` | `tools/generate/lampu.mjs` | lampion; cahaya sungguhan di `src/viewer/lamps.js` |
| `single_bed`, `camp_bed`, `chest`, `cabinet`, `chair`, `table`, `display_table`, `mat` | `tools/generate/perabot.mjs` | dari model mentah `parts/interior/raw/` |
| `bench` | `tools/generate/bench.mjs` | bangku usei |
| `gucci`, `engge`, `sapek_*`, `gong`, `paddle`, `ambinan`, `skull`, `set_tato`, `tameng_dinding`, `topeng_hudoq`, `mandau_*` | `tools/generate/koleksi.mjs` | benda pamer; teks info di `public/data/koleksi.json` |
| letak semua perabot | `tools/generate/tata-ruang.mjs` | tabel x, z, putaran tiap benda |
| `atap`, `atap_atang`, `atap_usei_sisi`, `atap_usei_tengah` | `tools/generate/roof_tiles.py` (dijalankan lewat `roof_tiles.mjs`) | sirap kayu ulin 3D bertumpuk |
| ornamen atap | `tools/generate/roof_ornaments_3d_parts.py`, dipasang `roof_ornaments_3d.mjs` | dari gambar di `resource/roof/ornament_source/` |
| `patung` | `tools/generate/placeholders.mjs` | masih placeholder |
| `tanah` | tidak dibuat ulang oleh `npm run gen` | berkas `parts/props/tanah.glb` yang sudah ada (generator lamanya sudah dihapus) |

Bentuk dasar yang dipakai hampir semua generator ada di `tools/lib/geom.mjs`: `box`, `cylinder`, `beam`, `anchor`,
`collider`, `merge`, `simplify`, dan daftar bahan `MAT`.

Cara menjalankan ulang setelah mengubah generator:

```bash
npm run gen            # semua generator, lalu rakit
npm run gen:interior   # hanya interior (lalu npm run build:models)
npm test               # tes harus lulus
```

## 5. Tombol keyboard dan di mana ia ditangani

Semua ada di satu tempat: bagian `PETA TOMBOL KEYBOARD` di `src/main.js`.

| Tombol | Fungsi | Penangan |
|---|---|---|
| F | jalan / orbit | `walk.setMode` (`walk-mode.js`) |
| V | ganti sudut pandang | `walk.setPerspective` |
| W A S D, Shift, Spasi | gerak, lari, lompat | `walk.frame` -> `collision.js` |
| L | senter | `walk.toggleFlashlight` |
| E | baca benda yang dibidik | `info.pressE` (`ui/info.js`) |
| I, H, R, G, M | info, bantuan, pandangan awal, layar penuh, denah | `main.js` |
| Esc | tutup panel / menu jeda | `main.js`, `ui/hud.js` |

## 6. "Disuruh mengubah X, ubah di mana?"

| Perubahan | Berkas dan bagian |
|---|---|
| Sudut pandang (FOV) bawaan | `src/ui/settings.js` (`fov.default`) dan `PerspectiveCamera(60, ...)` di `stage.js` |
| Terang matahari, warna matahari, exposure | `src/viewer/stage.js`, tabel `SKY` |
| Arah/posisi matahari | `stage.js`, `sun.position.set(...)` |
| Jarak kabut | `stage.js`, `new Fog(warna, dekat, jauh)` |
| Algoritma tone mapping | `stage.js`, `renderer.toneMapping` (atau `?tm=aces`) |
| Kualitas bayangan matahari | `stage.js`, `sun.shadow.mapSize` |
| Warna, terang, jangkauan lampion | `src/viewer/lamps.js`, objek `LAMP` |
| Lampion mana yang melempar bayangan | `lamps.js`, `LAMP.shadowZones` |
| Kecepatan jalan, lari, tinggi lompat, tinggi mata | `src/walk/collision.js`, objek `PLAYER` |
| Jarak dan posisi kamera orang ketiga | `src/walk/camera-rig.js`, objek `RIG` |
| Warna baju, kulit karakter | `src/walk/character.js`, objek `LOOK` |
| Senter (terang, sudut) | `src/walk/flashlight.js`, objek `FLASHLIGHT` |
| Warna dan kekasaran bahan kayu | `tools/lib/geom.mjs`, objek `MAT`, lalu `npm run gen` |
| Letak perabot | `tools/generate/tata-ruang.mjs`, lalu `npm run gen:interior` |
| Ukuran dan skala sebuah perabot atau benda pamer | `perabot.mjs` (`PERABOT`) atau `koleksi.mjs` (`KOLEKSI`) |
| Bentuk tiang, lampu, atau tangga | generator masing-masing (bagian 4), lalu `npm run gen` |
| Teks info ruangan | `public/data/hotspot-interior.json`, `hotspot-eksterior.json` |
| Teks info benda pamer | `public/data/koleksi.json` |
| Letak sebuah bagian di rumah | `src/assembly/manifest.json` (`instances`) |

Setelah mengubah kode aplikasi (`src/`), cukup muat ulang browser. Setelah mengubah generator (`tools/`), jalankan
`npm run gen` agar `public/model/` ikut berubah.
