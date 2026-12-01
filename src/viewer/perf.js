// Frame-time governor. The viewer cannot know how fast the visitor's GPU is, so it watches the
// time between rendered frames and, when the average stays too long, steps the quality down once
// per window, in the order of `steps` (the biggest saving first). It never steps back up: the
// visitor can switch things on again in the HUD.
//
// steps: [{ name, applicable(): boolean, apply(): void }]
// tick(ms) is called with the time since the previous *rendered* frame, only while the scene is
// being rendered continuously (orbiting, walking). Returns { step, avg } when a step was applied.
export function createGovernor(steps, { slowMs = 33, window = 60, warmup = 180, ignoreAbove = 250 } = {}) {
  let frames = 0, acc = 0, n = 0, next = 0;
  return {
    tick(ms) {
      frames++;
      if (frames < warmup || ms > ignoreAbove) return null;   // start-up (shader compile) and one-off hitches do not count
      acc += ms; n++;
      if (n < window) return null;
      const avg = acc / n;
      acc = 0; n = 0;
      if (avg <= slowMs) return null;
      while (next < steps.length) {
        const st = steps[next++];
        if (st.applicable()) { st.apply(); return { step: st.name, avg }; }
      }
      return null;
    },
    // Start counting again (after a mode switch or a settings change that needs a few frames to settle)
    reset() { frames = 0; acc = 0; n = 0; },
  };
}
