// Keyboard and touch input. Keys are read by physical position (event.code),
// so the controls work the same with a Hebrew or an English keyboard layout.
(function (SW) {
  'use strict';

  const MAPS = {
    // One player: either hand layout works.
    solo: {
      left: ['KeyA', 'ArrowLeft'],
      right: ['KeyD', 'ArrowRight'],
      jump: ['KeyW', 'ArrowUp', 'Space'],
      down: ['KeyS', 'ArrowDown'],
      attack: ['KeyQ', 'KeyZ', 'KeyJ'],
      special: ['KeyE', 'KeyX', 'KeyK'],
    },
    p1: {
      left: ['KeyA'],
      right: ['KeyD'],
      jump: ['KeyW'],
      down: ['KeyS'],
      attack: ['KeyQ'],
      special: ['KeyE'],
    },
    p2: {
      left: ['KeyJ'],
      right: ['KeyL'],
      jump: ['KeyI'],
      down: ['KeyK'],
      attack: ['KeyU'],
      special: ['KeyO'],
    },
  };

  const GAME_KEYS = new Set(Object.values(MAPS).flatMap((m) => Object.values(m).flat()));

  const held = new Set();
  const pressed = new Set(); // pressed since the last read, so quick taps count

  function onDown(e) {
    if (!SW.input.active || !GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
  }
  function onUp(e) {
    held.delete(e.code);
  }

  function any(codes, set) {
    return codes.some((c) => set.has(c));
  }

  function read(mapName) {
    const m = MAPS[mapName];
    const out = {
      left: any(m.left, held),
      right: any(m.right, held),
      down: any(m.down, held),
      jumpPressed: any(m.jump, pressed),
      attackPressed: any(m.attack, pressed),
      specialPressed: any(m.special, pressed),
    };
    return out;
  }

  // Touch buttons press the same virtual keys as the keyboard.
  function bindTouch(root) {
    root.querySelectorAll('[data-key]').forEach((btn) => {
      const code = btn.dataset.key;
      const down = (e) => {
        e.preventDefault();
        if (!held.has(code)) pressed.add(code);
        held.add(code);
        btn.classList.add('is-down');
        // Keep the press even if the finger slides off; some browsers throw if the pointer is already gone.
        try {
          if (btn.setPointerCapture && e.pointerId !== undefined) btn.setPointerCapture(e.pointerId);
        } catch (err) {
          /* capture is a nicety, the press still counts */
        }
      };
      const up = (e) => {
        e.preventDefault();
        held.delete(code);
        btn.classList.remove('is-down');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  SW.input = {
    active: false,
    MAPS,
    attach(target) {
      target.addEventListener('keydown', onDown);
      target.addEventListener('keyup', onUp);
      target.addEventListener('blur', () => held.clear());
    },
    bindTouch,
    read,
    // Call once per frame after all reads, so a press counts exactly once.
    endFrame() {
      pressed.clear();
    },
    reset() {
      held.clear();
      pressed.clear();
    },
  };
})((globalThis.SW = globalThis.SW || {}));
