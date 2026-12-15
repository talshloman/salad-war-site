// Sound effects synthesised with Web Audio: no sound files to download.
(function (SW) {
  'use strict';

  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + (delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterFreq) {
    const c = ensure();
    if (!c || muted) return;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filterFreq || 1800;
    const g = c.createGain();
    g.gain.value = vol || 0.3;
    src.connect(f).connect(g).connect(master);
    src.start();
  }

  const SOUNDS = {
    click: () => tone(660, 0.06, 'square', 0.12),
    swing: () => noise(0.08, 0.12, 3000),
    jump: () => tone(300, 0.12, 'triangle', 0.15, 520),
    hit: () => {
      noise(0.12, 0.35, 1400);
      tone(180, 0.12, 'square', 0.18, 90);
    },
    kick: () => {
      noise(0.1, 0.4, 700);
      tone(120, 0.16, 'square', 0.2, 55);
    },
    block: () => tone(900, 0.07, 'square', 0.12, 700),
    parry: () => {
      tone(1320, 0.09, 'triangle', 0.18);
      tone(1760, 0.18, 'triangle', 0.14, null, 0.06);
    },
    dodge: () => tone(420, 0.2, 'triangle', 0.2, 1100),
    pin: () => {
      tone(220, 0.14, 'square', 0.18);
      tone(220, 0.14, 'square', 0.18, null, 0.2);
    },
    lemon: () => tone(880, 0.25, 'triangle', 0.18, 440),
    heal: () => [523, 784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.18, null, i * 0.07)),
    finisher: () => {
      noise(0.2, 0.4, 900);
      tone(140, 0.25, 'square', 0.22, 60);
    },
    counter: () => tone(1000, 0.12, 'square', 0.12, 1500),
    shoot: () => tone(500, 0.18, 'sawtooth', 0.12, 220),
    flame: () => noise(0.35, 0.25, 900),
    roll: () => tone(90, 0.5, 'sawtooth', 0.15, 160),
    burn: () => noise(0.06, 0.08, 2500),
    clash: () => tone(1200, 0.1, 'triangle', 0.15, 600),
    ko: () => {
      tone(440, 0.6, 'square', 0.2, 80);
      noise(0.4, 0.3, 800);
    },
    round: () => tone(520, 0.15, 'square', 0.15),
    fight: () => {
      tone(523, 0.12, 'square', 0.18);
      tone(784, 0.25, 'square', 0.18, null, 0.12);
    },
    win: () => {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'square', 0.16, null, i * 0.13));
    },
  };

  SW.audio = {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    play(name) {
      const fn = SOUNDS[name];
      if (fn) fn();
    },
    setMuted(m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted: () => muted,
  };
})((globalThis.SW = globalThis.SW || {}));
