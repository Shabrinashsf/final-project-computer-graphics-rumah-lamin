// Flashlight for walk mode: a shadow-casting spot light fixed to the camera (the player's eye),
// shining straight along the view direction. Used to test lighting and look for gaps/leaks in
// the structure (kolong, interior, under the roofs).
import { SpotLight } from 'three';

export const FLASHLIGHT = {
  color: 0xfff1dc,   // warm white
  intensity: 60,     // candela (physically based lights, decay 2)
  distance: 40,      // m, light fades to 0 here
  angle: Math.PI / 7, // half-angle of the cone (~26°)
  penumbra: 0.35,    // soft edge
  decay: 2,
};

// Creates the light as a child of `camera` (camera must be in the scene). Off by default.
export function createFlashlight(camera) {
  const { color, intensity, distance, angle, penumbra, decay } = FLASHLIGHT;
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
  camera.add(light, light.target);
  return light;
}

export function setFlashlight(light, on) {
  light.visible = on;
  return on;
}
