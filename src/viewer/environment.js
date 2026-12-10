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
  BufferGeometry, CircleGeometry, Color, CubeCamera, CylinderGeometry, DoubleSide,
  Float32BufferAttribute, FloatType, HalfFloatType, IcosahedronGeometry, InstancedMesh,
  LightProbe, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry,
  RepeatWrapping, RingGeometry, Scene, SRGBColorSpace, TextureLoader, WebGLCubeRenderTarget,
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
export function createEnvironment(renderer, scene, { sunDirection, onLoad } = {}) {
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

  // Tanah jauh: cincin rumput bertekstur dari dalam lempeng tanah sampai horizon (RingGeometry), tanpa bayangan.
  const texLoader = new TextureLoader();
  const baseUrl = import.meta.env.BASE_URL ?? '/';
  const grassMap = texLoader.load(`${baseUrl}textures/props/tanah.png`, onLoad);
  grassMap.colorSpace = SRGBColorSpace;
  grassMap.wrapS = grassMap.wrapT = RepeatWrapping;
  grassMap.repeat.set(800, 800);
  const grassNormal = texLoader.load(`${baseUrl}textures/props/tanah_n.jpg`, onLoad);
  grassNormal.wrapS = grassNormal.wrapT = RepeatWrapping;
  grassNormal.repeat.set(800, 800);

  const farGeo = new RingGeometry(ENV.groundInner, ENV.groundRadius, 96, 1);
  // Set planar world UVs across the ring so grass texture repeats cleanly without radial distortion
  const fPos = farGeo.getAttribute('position');
  const fUv = farGeo.getAttribute('uv');
  for (let i = 0; i < fPos.count; i++) {
    fUv.setXY(i, (fPos.getX(i) + ENV.groundRadius) / (2 * ENV.groundRadius), (fPos.getY(i) + ENV.groundRadius) / (2 * ENV.groundRadius));
  }
  const far = new Mesh(
    farGeo,
    new MeshStandardMaterial({ map: grassMap, normalMap: grassNormal, roughness: 0.96, metalness: 0 }),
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

  // Distant Borneo mountain ridges (textured forest slopes & rocky cliffs behind the house)
  const mtnTex = texLoader.load(`${baseUrl}textures/props/gunung_kalimantan.jpg`, onLoad);
  mtnTex.colorSpace = SRGBColorSpace;
  mtnTex.wrapS = mtnTex.wrapT = RepeatWrapping;

  const mountainGeo = new RingGeometry(90, 265, 192, 24);
  mountainGeo.rotateX(-Math.PI / 2);
  const mPos = mountainGeo.getAttribute('position');
  const mUv = mountainGeo.getAttribute('uv');
  const mColors = new Float32Array(mPos.count * 3);
  const cForest = new Color(0x526b42);  // lower forest foothills
  const cRockMid = new Color(0x8a8272); // exposed rock + moss transition
  const cPeak = new Color(0xb5aea0);    // rocky granite/andesite peaks
  const tmpCol = new Color();
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const z = mPos.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    // Keep front view (+Z) lower and open, while rear (-Z) & sides rise into jagged rocky mountain ridges
    const rearBias = Math.max(0.16, 0.75 - 0.58 * Math.sin(ang));
    const radialBell = Math.sin(Math.min(1, Math.max(0, (r - 90) / 175)) * Math.PI);
    const ridge1 = 1 - Math.abs(Math.sin(ang * 4.5 + 0.4)); // sharper ridge crests
    const ridge2 = Math.abs(Math.sin(ang * 10 - 1.1));
    const ridge3 = Math.sin(r * 0.065 + ang * 3.5) * 0.5 + 0.5;
    const h = radialBell * rearBias * (14 + 34 * (ridge1 ** 1.2) + 14 * ridge2 + 10 * ridge3);
    mPos.setY(i, Math.max(-0.2, h - 0.5));
    // Planar/tiled UV so mountain rock & forest texture wraps naturally
    mUv.setXY(i, x * 0.032, z * 0.032);
    const t = Math.min(1, h / 50);
    if (t < 0.42) {
      tmpCol.copy(cForest).lerp(cRockMid, t / 0.42 * 0.45);
    } else if (t < 0.68) {
      tmpCol.copy(cForest).lerp(cRockMid, 0.45 + ((t - 0.42) / 0.26) * 0.55);
    } else {
      tmpCol.copy(cRockMid).lerp(cPeak, (t - 0.68) / 0.32);
    }
    mColors[i * 3] = tmpCol.r;
    mColors[i * 3 + 1] = tmpCol.g;
    mColors[i * 3 + 2] = tmpCol.b;
  }
  mountainGeo.setAttribute('color', new Float32BufferAttribute(mColors, 3));
  mountainGeo.computeVertexNormals();
  const mountains = new Mesh(
    mountainGeo,
    new MeshStandardMaterial({ map: mtnTex, vertexColors: true, roughness: 0.94, metalness: 0.02, flatShading: true }),
  );
  mountains.name = 'pegunungan_kalimantan';
  mountains.receiveShadow = false;
  mountains.castShadow = false;
  mountains.matrixAutoUpdate = false;
  mountains.updateMatrix();
  scene.add(mountains);

  // 3D Grass Blades (20,000 tapered curved blades via InstancedMesh + GPU wind & gradient shader, 1 draw call)
  const grassCount = 20000;
  const bladeW = 0.068;
  const bladeH = 0.34;
  const grassGeo = new PlaneGeometry(bladeW, bladeH, 1, 4);
  grassGeo.translate(0, bladeH / 2, 0); // pivot at root y = 0
  const gPosAttr = grassGeo.getAttribute('position');
  for (let i = 0; i < gPosAttr.count; i++) {
    const y = gPosAttr.getY(i);
    const t = Math.max(0, Math.min(1, y / bladeH));
    // Taper width smoothly to a sharp tip at t = 1
    const taper = 1 - Math.pow(t, 1.35);
    gPosAttr.setX(i, gPosAttr.getX(i) * taper);
    // Slight natural forward bend near the tip
    gPosAttr.setZ(i, Math.pow(t, 2.0) * 0.055);
  }
  grassGeo.computeVertexNormals();

  const grassUniforms = { uTime: { value: 0 } };
  const grass3DMat = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    side: DoubleSide,
  });
  grass3DMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassUniforms.uTime;
    shader.vertexShader = `
      uniform float uTime;
      varying float vHeightPercent;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vHeightPercent = clamp(uv.y, 0.0, 1.0);
      vec4 instWorld = instanceMatrix * vec4(transformed, 1.0);
      float wave1 = sin(uTime * 1.9 + instWorld.x * 0.75 + instWorld.z * 0.65);
      float wave2 = cos(uTime * 1.3 + instWorld.x * 0.35 - instWorld.z * 0.55);
      float bend = (wave1 * 0.65 + wave2 * 0.35) * 0.095 * pow(vHeightPercent, 2.0);
      transformed.x += bend;
      transformed.z += bend * 0.5;
      `,
    );
    shader.fragmentShader = `
      varying float vHeightPercent;
      ${shader.fragmentShader}
    `.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec3 rootCol = vec3(0.08, 0.22, 0.04);
      vec3 tipCol  = vec3(0.45, 0.72, 0.19);
      diffuseColor.rgb *= mix(rootCol, tipCol, smoothstep(0.0, 1.0, vHeightPercent));
      `,
    );
  };

  const grass3D = new InstancedMesh(grassGeo, grass3DMat, grassCount);
  grass3D.name = 'rumput_3d';
  grass3D.receiveShadow = true;
  grass3D.castShadow = false;

  const gDummy = new Object3D();
  const gCol = new Color();
  let gPlaced = 0;
  let gSeed = 4242;
  const nextGRand = () => {
    gSeed = (gSeed * 1664525 + 1013904223) >>> 0;
    return gSeed / 4294967296;
  };
  let attempts = 0;
  while (gPlaced < grassCount && attempts < grassCount * 6) {
    attempts++;
    const gx = (nextGRand() - 0.5) * 72; // -36 .. +36
    const gz = -26 + nextGRand() * 54;   // -26 .. +28
    // Skip under house footprint & stairs
    if (Math.abs(gx) < 15.8 && gz > -15.6 && gz < 7.6) continue;
    // Skip neat stepping-stone paths in front of stairs
    if (Math.abs(Math.abs(gx) - 13.75) < 0.85 && gz >= 7.0 && gz <= 21.8) continue;
    // Skip central garden beds / fountain / circular lounge area
    if (Math.abs(gx) < 10.6 && gz >= 13.8 && gz <= 28.8) continue;

    // Clumping density via multi-frequency harmonic noise
    const clump = 0.5 + 0.28 * Math.sin(gx * 0.45 + gz * 0.35) + 0.22 * Math.cos(gx * 0.9 - gz * 0.8);
    if (nextGRand() > clump + 0.22) continue;

    const scaleH = (0.65 + nextGRand() * 0.85) * (0.85 + clump * 0.35);
    const scaleW = 0.75 + nextGRand() * 0.65;
    gDummy.position.set(gx, 0, gz);
    gDummy.rotation.set((nextGRand() - 0.5) * 0.25, nextGRand() * Math.PI * 2, (nextGRand() - 0.5) * 0.25);
    gDummy.scale.set(scaleW, scaleH, scaleW);
    gDummy.updateMatrix();
    grass3D.setMatrixAt(gPlaced, gDummy.matrix);

    gCol.setHSL(0.25 + (nextGRand() - 0.5) * 0.05, 0.48 + nextGRand() * 0.2, 0.65 + nextGRand() * 0.35);
    grass3D.setColorAt(gPlaced, gCol);
    gPlaced++;
  }
  grass3D.count = gPlaced;
  grass3D.instanceMatrix.needsUpdate = true;
  if (grass3D.instanceColor) grass3D.instanceColor.needsUpdate = true;
  scene.add(grass3D);

  // Distant forest belt (120 instanced trees in just 2 draw calls around the 44..92 m perimeter)
  const treeCount = 120;
  const trunkInst = new InstancedMesh(
    new CylinderGeometry(0.28, 0.48, 7.5, 6),
    new MeshStandardMaterial({ color: 0x4b3624, roughness: 0.95 }),
    treeCount,
  );
  const crownInst = new InstancedMesh(
    new IcosahedronGeometry(3.2, 1),
    new MeshStandardMaterial({ color: 0x3b632d, roughness: 0.88 }),
    treeCount,
  );
  trunkInst.name = 'hutan_jauh_batang';
  crownInst.name = 'hutan_jauh_tajuk';
  const dummy = new Object3D();
  const crownCol = new Color();
  let placed = 0;
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  while (placed < treeCount) {
    const ang = nextRand() * Math.PI * 2;
    const rad = 46 + nextRand() * 46;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    // Leave an open scenic corridor in front of the house (+Z, |x| < 18)
    if (tz > 22 && Math.abs(tx) < 18) continue;
    const sc = 0.8 + nextRand() * 0.85;
    dummy.position.set(tx, 3.6 * sc, tz);
    dummy.rotation.set(0, nextRand() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(tx, 7.8 * sc, tz);
    dummy.scale.set(sc * (1.0 + nextRand() * 0.3), sc * (0.85 + nextRand() * 0.35), sc * (1.0 + nextRand() * 0.3));
    dummy.updateMatrix();
    crownInst.setMatrixAt(placed, dummy.matrix);

    crownCol.setHSL(0.26 + (nextRand() - 0.5) * 0.06, 0.42 + nextRand() * 0.14, 0.23 + nextRand() * 0.12);
    crownInst.setColorAt(placed, crownCol);
    placed++;
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  scene.add(trunkInst, crownInst);

  const nightColour = new Color(ENV.night);
  return {
    horizon,
    ground: far,
    ready,   // resolves when the sky light probe has its coefficients
    timeUniform: grassUniforms.uTime,
    update(time) {
      grassUniforms.uTime.value = time;
    },
    // day: the baked sky and its haze; night: a plain dark sky
    setNight(on, { environmentIntensity }) {
      scene.background = on ? nightColour : skyTarget.texture;
      probe.intensity = environmentIntensity;
      scene.fog?.color.copy(on ? nightColour : horizon);
    },
  };
}
