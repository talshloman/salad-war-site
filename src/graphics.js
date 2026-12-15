// Decides between 2D and 3D. No drawing here, so it can be tested without a browser.
// The setting is 'auto' until the player picks one: 3D where it should run well, else 2D.
(function (SW) {
  'use strict';

  // slow: this device already failed to keep up with 3D once.
  function auto({ webgl, protocol, saveData, memory, slow }) {
    if (!webgl || slow || saveData) return '2d'; // 3D is about 420 KB more to download
    if (protocol === 'file:') return '2d'; // the 3D library cannot load from a file
    if (memory && memory < 4) return '2d'; // GB, where the browser tells
    return '3d';
  }

  // A real graphics chip: the browser refuses when it would have to draw in software.
  function hasFastWebgl() {
    try {
      const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
      if (!gl) return false;
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext(); // browsers allow only a few at a time
      return true;
    } catch (e) {
      return false;
    }
  }

  function device() {
    const nav = globalThis.navigator || {};
    return {
      webgl: hasFastWebgl(),
      protocol: location.protocol,
      saveData: !!(nav.connection && nav.connection.saveData),
      memory: nav.deviceMemory || 0,
    };
  }

  const WARMUP = 1.5; // seconds: the first frames build shaders and are always slow
  const FRAMES = 90;
  const SLOW = 1 / 30; // average seconds per frame

  // Watches real frame times in a fight. Says 'lower' when it is slow, and
  // 'leave' when it is still slow with lower graphics.
  function speedWatch() {
    let warm = WARMUP;
    let n = 0;
    let sum = 0;
    let lowered = false;
    const restart = () => {
      warm = WARMUP;
      n = sum = 0;
    };
    return {
      restart,
      frame(secs) {
        if (secs > 0.5) return null; // the tab was away, not slow
        if (warm > 0) {
          warm -= secs;
          return null;
        }
        sum += secs;
        if (++n < FRAMES) return null;
        const slow = sum / n > SLOW;
        n = sum = 0;
        if (!slow) return null;
        if (lowered) return 'leave';
        lowered = true;
        restart();
        return 'lower';
      },
    };
  }

  SW.graphics = { auto, device, speedWatch };
})((globalThis.SW = globalThis.SW || {}));
