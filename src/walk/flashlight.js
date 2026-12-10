// SENTER untuk mode jalan: SpotLight pelempar bayangan yang menempel pada kamera (mata pemain) dan menyinari
// searah pandangan. Dipakai untuk menguji pencahayaan dan mencari celah/kebocoran struktur (kolong, interior, bawah atap).
import { SpotLight } from 'three';

export const FLASHLIGHT = {
  color: 0xfff1dc,   // putih hangat
  intensity: 60,     // candela (cahaya berbasis fisika, decay 2)
  distance: 40,      // m, cahaya habis di jarak ini
  angle: Math.PI / 7, // setengah sudut kerucut (~26°)
  penumbra: 0.35,    // tepi lembut
  decay: 2,
};

// Creates the light as a child of `camera` (camera must be in the scene). Off by default.
export function createFlashlight(camera) {
  const { color, intensity, distance, angle, penumbra, decay } = FLASHLIGHT;
  // SpotLight: kerucut cahaya (setengah sudut ~26°, tepi lembut) dengan peta bayangan 1024 px.
  const light = new SpotLight(color, intensity, distance, angle, penumbra, decay);
  light.name = 'flashlight';
  light.position.set(0, 0, 0);          // centred on the eye
  light.target.position.set(0, 0, -1);  // camera looks down its local -Z
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.1;
  light.shadow.camera.far = distance;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.02;
  light.visible = false;
  // Anak dari kamera: ikut berputar mengikuti pandangan.
  camera.add(light, light.target);
  return light;
}

export function setFlashlight(light, on) {
  light.visible = on;
  return on;
}
