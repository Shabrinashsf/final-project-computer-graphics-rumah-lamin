// Spatial 3D audio for Rumah Lamin (Najib):
// - PositionalAudio attached to `sape_tilong` (sape_melody.wav) with exponential distance rolloff
// - Ambient background audio (ambient_borneo.wav)
import { Audio, AudioListener, AudioLoader, PositionalAudio } from 'three';

export function createAudioSystem(camera) {
  const listener = new AudioListener();
  camera.add(listener);

  const loader = new AudioLoader();
  const ambient = new Audio(listener);
  const sape = new PositionalAudio(listener);

  let started = false;
  let playing = false;
  let muted = false;
  let volume = 0.8;
  let onChange = null;

  const base = import.meta.env.BASE_URL ?? '/';

  loader.load(
    `${base}audio/ambient_borneo.wav`,
    (buffer) => {
      ambient.setBuffer(buffer);
      ambient.setLoop(true);
      ambient.setVolume(0.35);
      if (started && playing && !ambient.isPlaying) ambient.play();
    },
    undefined,
    (err) => console.warn('[Audio] Failed to load ambient_borneo.wav:', err),
  );

  loader.load(
    `${base}audio/sape_melody.wav`,
    (buffer) => {
      sape.setBuffer(buffer);
      sape.setLoop(true);
      sape.setRefDistance(3.0);
      sape.setMaxDistance(30.0);
      sape.setRolloffFactor(1.2);
      sape.setDistanceModel('exponential');
      sape.setVolume(1.0);
      if (started && playing && !sape.isPlaying) sape.play();
    },
    undefined,
    (err) => console.warn('[Audio] Failed to load sape_melody.wav:', err),
  );

  function notify() {
    if (onChange) onChange({ playing, muted, volume });
  }

  function attachToSape(instanceGroups) {
    const sapeGroup =
      instanceGroups.find((g) => g.name.startsWith('sapek_rebah')) ||
      instanceGroups.find((g) => g.name.startsWith('sapek_')) ||
      instanceGroups.find((g) => g.name === 'sape_tilong');
    if (sapeGroup) {
      sapeGroup.add(sape);
    }
  }

  async function start() {
    started = true;
    const ctx = listener.context;
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
    listener.setMasterVolume(muted ? 0 : volume);
    if (ambient.buffer && !ambient.isPlaying) ambient.play();
    if (sape.buffer && !sape.isPlaying) sape.play();
    playing = true;
    notify();
  }

  async function togglePlay() {
    const ctx = listener.context;
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (playing) {
      if (ambient.isPlaying) ambient.pause();
      if (sape.isPlaying) sape.pause();
      playing = false;
    } else {
      started = true;
      if (ambient.buffer && !ambient.isPlaying) ambient.play();
      if (sape.buffer && !sape.isPlaying) sape.play();
      playing = true;
    }
    notify();
  }

  function toggleMute() {
    muted = !muted;
    listener.setMasterVolume(muted ? 0 : volume);
    notify();
  }

  function setVolume(val) {
    volume = Math.max(0, Math.min(1, Number(val)));
    if (!muted) listener.setMasterVolume(volume);
    notify();
  }

  return {
    attachToSape,
    start,
    togglePlay,
    toggleMute,
    setVolume,
    setOnChange(fn) {
      onChange = fn;
      notify();
    },
  };
}
