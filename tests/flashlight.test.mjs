import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { createFlashlight, setFlashlight, FLASHLIGHT } from '../src/walk/flashlight.js';

function setup() {
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  scene.add(camera);
  return { scene, camera, light: createFlashlight(camera) };
}

test('flashlight is attached to the camera, off by default, casts shadows', () => {
  const { camera, light } = setup();
  assert.equal(light.parent, camera);
  assert.equal(light.target.parent, camera);
  assert.equal(light.visible, false);
  assert.equal(light.castShadow, true);
  assert.equal(light.angle, FLASHLIGHT.angle);
});

test('flashlight beam starts at the eye and points where the camera looks', () => {
  const { scene, camera, light } = setup();
  camera.position.set(-13.75, 3.4, 12);
  camera.rotation.set(-0.3, 0.8, 0, 'YXZ');
  scene.updateMatrixWorld(true);
  const from = new Vector3().setFromMatrixPosition(light.matrixWorld);
  const to = new Vector3().setFromMatrixPosition(light.target.matrixWorld);
  const look = camera.getWorldDirection(new Vector3());
  assert.ok(from.distanceTo(camera.position) < 1e-9, 'light sits at the eye');
  assert.ok(to.sub(from).normalize().distanceTo(look) < 1e-9, 'beam follows the view direction');
});

test('setFlashlight toggles visibility', () => {
  const { light } = setup();
  assert.equal(setFlashlight(light, true), true);
  assert.equal(light.visible, true);
  setFlashlight(light, false);
  assert.equal(light.visible, false);
});
