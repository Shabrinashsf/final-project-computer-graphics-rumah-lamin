// LINGKUNGAN LUAR: langit fisik, cahaya ambient dari langit itu, dan tanah jauh sampai horizon.
//   Konsep   Shader langit Preetham (Sky), cube map (CubeCamera), LightProbe (spherical harmonics), kabut.
//
// Semua kerja mahal dilakukan SEKALI saat start-up:
//   - Shader Sky (hamburan atmosfer + awan) dibakar ke sebuah cube map yang jadi latar belakang
//     (setelah itu satu pembacaan tekstur per piksel langit).
//   - Langit yang sama di atas tanah rumput direduksi jadi LightProbe (spherical harmonics): cahaya ambient
//     berwarna langit dengan biaya beberapa perkalian per piksel. Environment map penuh (scene.environment)
//     tampak sama pada kayu kasar ini, tetapi hampir menggandakan waktu frame karena tiap material membaca cube map.
//   - Warna kabut = warna rata-rata langit tepat di atas horizon, sehingga tanah jauh larut ke langit, bukan berujung garis.
import {
  CircleGeometry, Color, CubeCamera, FloatType, HalfFloatType, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  LightProbe, RingGeometry, Scene, WebGLCubeRenderTarget,
} from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';

export const ENV = {
  // Preetham sky, a clear but humid tropical day: a little haze (turbidity), a deep blue zenith, a soft sun glow
  turbidity: 2.5,
  rayleigh: 1.2,
  mieCoefficient: 0.004,
  mieDirectionalG: 0.8,
  cloudCoverage: 0.32,      // scattered fair-weather clouds (baked, they do not move)
  cloudDensity: 0.5,
  cloudElevation: 0.55,
  cloudScale: 0.00022,
  skySize: 512,             // background cube face size (HalfFloat: 6 x 512² x 8 B = 12 MB)
  envSize: 32,              // cube face size the light probe is computed from (only its average matters)
  skyIntensity: 0.1,         // the Sky shader's radiance scaled to this viewer's exposure
  ground: 0x607046,         // average colour of the tanah texture (sRGB)
  groundRadius: 1000,       // m; the camera's far plane (400 m) clips it, the fog has hidden it before that
  groundInner: 29,          // m; a ring: inside the tanah slab (80 x 60 m) nothing needs drawing twice
  groundY: -0.03,           // just below the tanah top surface (y ≈ 0)
  night: 0x0b1226,
};

// The Sky shader, but looking below the horizon gives the horizon colour of the same direction (the
// lower half of the background is hidden by the far ground, fully fogged; this keeps the seam invisible)
// and without the sun disc (a few texels in a cube map: it would only flicker and make fireflies in the PMREM).
function makeSky(sunDirection) {
  const sky = new Sky();
  const m = sky.material;
  m.fragmentShader = m.fragmentShader.replace(
    'vec3 direction = normalize( vWorldPosition - cameraPosition );',
    `vec3 direction = normalize( vWorldPosition - cameraPosition );
     direction = normalize( vec3( direction.x, max( direction.y, 0.0 ) + 1e-4, direction.z ) );`,
  ).replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * skyIntensity, 1.0 );')
    .replace('uniform float time;', 'uniform float time;\nuniform float skyIntensity;');
  m.uniforms.skyIntensity = { value: ENV.skyIntensity };
  const u = m.uniforms;
  u.turbidity.value = ENV.turbidity;
  u.rayleigh.value = ENV.rayleigh;
  u.mieCoefficient.value = ENV.mieCoefficient;
  u.mieDirectionalG.value = ENV.mieDirectionalG;
  u.cloudCoverage.value = ENV.cloudCoverage;
  u.cloudDensity.value = ENV.cloudDensity;
  u.cloudElevation.value = ENV.cloudElevation;
  u.cloudScale.value = ENV.cloudScale;
  u.showSunDisc.value = 0;
  u.sunPosition.value.copy(sunDirection).normalize();
  sky.scale.setScalar(50);   // inside the bake cameras' far plane (the shader puts it at the far plane anyway)
  return sky;
}

// Average linear colour of the sky just above the horizon, all around (read back from a tiny float cube).
function horizonColour(renderer, skyScene) {
  const N = 16;
  const rt = new WebGLCubeRenderTarget(N, { type: FloatType });
  const cam = new CubeCamera(0.1, 1000, rt);
  const out = new Color(0.55, 0.65, 0.78);
  try {
    cam.update(renderer, skyScene);
    const buf = new Float32Array(N * 2 * 4);
    let r = 0, g = 0, b = 0, n = 0;
    for (const face of [0, 1, 4, 5]) {              // the four side faces (+x, -x, +z, -z)
      renderer.readRenderTargetPixels(rt, 0, N / 2 - 1, N, 2, buf, face);   // the two rows around the horizon
      for (let i = 0; i < buf.length; i += 4) { r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; n++; }
    }
    if (n && Number.isFinite(r + g + b) && r + g + b > 0) out.setRGB(r / n, g / n, b / n);
  } catch (e) {
    console.warn('horizon colour readback failed, using a default', e);
  }
  rt.dispose();
  return out;
}

// sunDirection: from the scene towards the sun (the DirectionalLight's position minus its target).
export function createEnvironment(renderer, scene, { sunDirection }) {
  const sky = makeSky(sunDirection);
  const skyScene = new Scene();
  skyScene.add(sky);

  // Langit dibakar sekali ke cube map (CubeCamera): jadi latar belakang dengan satu pembacaan tekstur per piksel.
  // background: the sky baked into a cube map once
  const skyTarget = new WebGLCubeRenderTarget(ENV.skySize, { type: HalfFloatType, generateMipmaps: false });
  new CubeCamera(0.1, 1000, skyTarget).update(renderer, skyScene);
  const horizon = horizonColour(renderer, skyScene);

  // environment light: the same sky over sunlit grass (the ground's radiance: its albedo lit by sun and sky,
  // roughly), so the undersides of eaves and floors get a dim green-brown bounce, not a bright sky from below
  const envScene = new Scene();
  envScene.add(sky);
  const grass = new Color(ENV.ground).multiplyScalar(0.55);
  const disc = new Mesh(new CircleGeometry(400, 32), new MeshBasicMaterial({ color: grass }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -2;
  envScene.add(disc);
  const envTarget = new WebGLCubeRenderTarget(ENV.envSize, { type: HalfFloatType, generateMipmaps: false });
  new CubeCamera(0.1, 1000, envTarget).update(renderer, envScene);
  // The probe is in the scene from the start (so the light count, and with it every shader, never changes);
  // its coefficients arrive a moment later: the generator reads the cube back asynchronously.
  // LightProbe = cahaya ambient dari langit lewat spherical harmonics: beberapa perkalian per piksel, jauh lebih murah daripada environment map.
  const probe = new LightProbe();
  probe.name = 'langit_ambient';
  scene.add(probe);
  const ready = LightProbeGenerator.fromCubeRenderTarget(renderer, envTarget)
    .then((p) => { probe.sh.copy(p.sh); })
    .catch((e) => console.warn('sky light probe failed; ambient comes from the hemisphere light only', e))
    .finally(() => envTarget.dispose());
  sky.geometry.dispose(); sky.material.dispose();
  disc.geometry.dispose(); disc.material.dispose();

  // Tanah jauh: cincin rumput datar dari dalam lempeng tanah sampai horizon (RingGeometry), tanpa bayangan.
  // far ground: a flat grass ring from inside the tanah slab out to the horizon. No shadows: the sun's
  // shadow camera only covers the house anyway, and it would cost a shadow lookup per ground pixel.
  const far = new Mesh(
    new RingGeometry(ENV.groundInner, ENV.groundRadius, 96, 1),
    new MeshStandardMaterial({ color: ENV.ground, roughness: 1, metalness: 0 }),
  );
  far.name = 'tanah_jauh';
  far.rotation.x = -Math.PI / 2;
  far.position.y = ENV.groundY;
  far.receiveShadow = false;
  far.castShadow = false;
  far.renderOrder = 1;   // after the house and the tanah slab: the hidden part under the slab fails the depth test early
  far.matrixAutoUpdate = false;
  far.updateMatrix();
  scene.add(far);

  const nightColour = new Color(ENV.night);
  return {
    horizon,
    ground: far,
    ready,   // resolves when the sky light probe has its coefficients
    // day: the baked sky and its haze; night: a plain dark sky
    setNight(on, { environmentIntensity }) {
      scene.background = on ? nightColour : skyTarget.texture;
      probe.intensity = environmentIntensity;
      scene.fog?.color.copy(on ? nightColour : horizon);
    },
  };
}
