// Canvas drawing: arena, fighters with animated limbs, effects and HUD.
(function (SW) {
  'use strict';

  const INK = '#2B2118';
  const S = 0.8; // SVG units -> arena pixels
  const reduceMotion = !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function clamp01(t) {
    return Math.max(0, Math.min(1, t));
  }

  // Limb and body offsets for an action, in SVG units. Shared by the 2D and 3D renderers.
  function pose(f) {
    const d = f.def;
    const t = f.anim;
    const front = d.arms[1];
    const back = d.arms[0];
    const P = {
      bodyDy: 0,
      legs: d.legs.map(() => [0, 0]),
      hands: [back.hand.slice(), front.hand.slice()],
      rot: 0,
    };
    const still = reduceMotion ? 0 : 1;

    switch (f.action) {
      case 'idle': {
        P.bodyDy = Math.sin(t * 4) * 2 * still;
        P.hands[0][1] += Math.sin(t * 4) * 2 * still;
        P.hands[1][1] += Math.sin(t * 4 + 1) * 2 * still;
        break;
      }
      case 'walk': {
        const w = Math.sin(t * 14);
        P.legs = d.legs.map((_, i) => [w * (i ? -8 : 8), -Math.max(0, i ? -w : w) * 7]);
        P.bodyDy = -Math.abs(w) * 3;
        P.hands[0][1] += w * 6;
        P.hands[1][1] -= w * 6;
        break;
      }
      case 'jump': {
        P.legs = d.legs.map(() => [0, -10]);
        P.hands[0][1] -= 22;
        P.hands[1][1] -= 22;
        break;
      }
      case 'block': {
        P.hands[0] = [92, d.bodyCy - 22];
        P.hands[1] = [118, d.bodyCy - 28];
        P.bodyDy = 4;
        break;
      }
      case 'attack': {
        const p = d.punch;
        const at = f.actionTime;
        const blow = SW.engine.blow(f);
        if (blow !== 'punch') {
          const C = SW.engine.C;
          const end = p.startup + (f.air ? C.AIR_ACTIVE : p.active);
          const out = at < p.startup ? at / p.startup : 1 - clamp01((at - end) / (f.air ? C.AIR_RECOVERY : p.recovery));
          if (blow === 'kick') {
            // The front foot goes out past the body, which leans back.
            P.legs[1] = [(100 + d.bodyHalfW + 24 - d.legs[1].foot[0]) * out, (f.air ? -14 : -48) * out];
            P.legs[0] = f.air ? [4, -14 * out] : [0, 0];
            P.rot = -0.28 * out;
            P.hands[0][1] -= 20 * out;
            P.hands[1][1] -= 14 * out;
          } else {
            // Pull back, then the whole body tips forward.
            P.rot = at < p.startup ? -0.35 * out : (f.air ? 0.95 : 0.75) * out;
            P.hands[0][0] -= 8 * out;
            P.hands[1] = [lerp(front.hand[0], front.sh[0] - 4, out), lerp(front.hand[1], front.sh[1] + 34, out)];
          }
          break;
        }
        const sh = front.sh;
        const out = [sh[0] + 62 + p.reach * 0.4, sh[1] - 8];
        const back2 = [front.hand[0] - 14, front.hand[1] + 6];
        let k;
        if (at < p.startup) P.hands[1] = [lerp(front.hand[0], back2[0], at / p.startup), lerp(front.hand[1], back2[1], at / p.startup)];
        else if (at < p.startup + p.active) P.hands[1] = out;
        else {
          k = clamp01((at - p.startup - p.active) / p.recovery);
          P.hands[1] = [lerp(out[0], front.hand[0], k), lerp(out[1], front.hand[1], k)];
        }
        break;
      }
      case 'special': {
        const sp = d.special;
        if (sp.kind === 'roll') {
          const k = clamp01((f.actionTime - sp.startup) / sp.active);
          P.rot = f.actionTime < sp.startup ? -0.15 : k * Math.PI * 4;
          P.hands[0] = [70, d.bodyCy + 10];
          P.hands[1] = [130, d.bodyCy + 10];
        } else if (sp.kind === 'dig') {
          // Down into the ground until only the leaves show, and up in a leap.
          const up = sp.startup + sp.active;
          P.sink = f.actionTime < up ? clamp01(f.actionTime / sp.startup) : 1 - clamp01((f.actionTime - up) / 0.07);
          P.hands = [[back.sh[0] - 8, back.sh[1] - 62], [front.sh[0] + 18, front.sh[1] - 66]];
        } else {
          P.hands[1] = [front.sh[0] + 58, front.sh[1] - 26];
          P.hands[0] = [back.hand[0] + 10, back.hand[1] - 24];
        }
        break;
      }
      case 'hurt': {
        P.hands[0] = [back.hand[0] - 6, back.hand[1] - 30];
        P.hands[1] = [front.hand[0] + 6, front.hand[1] - 30];
        P.bodyDy = 2;
        break;
      }
      default:
        break;
    }
    return P;
  }

  function create(canvas, opts) {
    const hudOnly = !!(opts && opts.hud); // 3D renderer draws the world; this canvas only the HUD
    const C = SW.engine.C;
    const ctx = canvas.getContext('2d');
    const bodies = {};
    for (const def of [...Object.values(SW.FIGHTERS), ...Object.values(SW.BOSSES || {})]) {
      const img = new Image();
      img.src = SW.art.bodyDataUrl(def);
      bodies[def.id] = img;
    }

    let particles = [];
    let shake = 0;
    let shakeAmp = 0;
    let banner = null; // { text, sub, t, dur }
    const shownHp = [0, 0];
    let dpr = 1;

    function resize() {
      dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
      canvas.width = Math.round(C.W * dpr);
      canvas.height = Math.round(C.H * dpr);
    }
    resize();

    // ---------- effects ----------
    function burst(x, y, color, n, speed, size, gravity) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.6);
        particles.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - speed * 0.3,
          r: size * (0.5 + Math.random() * 0.6),
          color,
          life: 0.5 + Math.random() * 0.4,
          max: 0.9,
          g: gravity === undefined ? 900 : gravity,
        });
      }
    }

    function kick(amp, dur) {
      if (reduceMotion) return;
      shakeAmp = Math.max(shakeAmp, amp);
      shake = Math.max(shake, dur);
    }

    function onEvents(events, s) {
      for (const e of events) {
        if (e.type === 'hit') {
          const big = e.kind === 'roll' || e.kind === 'finisher';
          burst(e.x, e.y, e.color, big ? 20 : 12, big ? 380 : 320, 7);
          kick(big ? 10 : e.counter ? 7 : 5, big ? 0.2 : 0.15);
        } else if (e.type === 'armor') {
          burst(e.x, e.y, '#BFE3A0', 10, 240, 6);
          kick(3, 0.1);
        } else if (e.type === 'dodge') {
          burst(e.x, e.y, '#FFFFFF', 12, 260, 5, 0);
        } else if (e.type === 'parry') {
          burst(e.x, e.y, '#7FDBFF', 16, 340, 6, 0);
          burst(e.x, e.y, '#FFFFFF', 10, 220, 5, 0);
        } else if (e.type === 'block') {
          burst(e.x, e.y, '#FFFFFF', 8, 260, 5, 300);
        } else if (e.type === 'ko') {
          burst(e.x, e.y, s.fighters[e.target].def.color, 30, 480, 9);
          kick(14, 0.4);
        } else if (e.type === 'burn') {
          burst(e.x, e.y, '#FF9F1C', 3, 120, 5, -200);
        } else if (e.type === 'clash') {
          burst(e.x, e.y, '#FFFFFF', 14, 300, 6, 200);
        } else if (e.type === 'digOut') {
          burst(e.x, e.y, '#8A5A34', 18, 340, 7);
          kick(5, 0.15);
        } else if (e.type === 'splash') {
          burst(e.x, e.y, '#C3DA55', 10, 200, 5);
        } else if (e.type === 'roundStart' || e.type === 'new') {
          shownHp[0] = s.fighters[0].maxHp;
          shownHp[1] = s.fighters[1].maxHp;
        }
      }
    }

    // Short shouts under a fighter's health bar: "3 hits!", "Perfect block!".
    // One per side; a new one replaces the old.
    const callouts = [null, null];
    function callout(side, text, color) {
      callouts[side] = { text, color: color || '#FFE066', t: 0, dur: 1.1 };
    }
    function drawCallouts(dt) {
      for (let i = 0; i < 2; i++) {
        const c = callouts[i];
        if (!c) continue;
        c.t += dt;
        if (c.t > c.dur) {
          callouts[i] = null;
          continue;
        }
        const k = Math.min(clamp01(c.t / 0.1), clamp01((c.dur - c.t) / 0.25));
        const pop = reduceMotion ? 1 : 1 + 0.35 * (1 - clamp01(c.t / 0.15));
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(i === 0 ? 150 : C.W - 150, 178);
        ctx.scale(pop, pop);
        ctx.rotate(i === 0 ? -0.05 : 0.05);
        ctx.font = '800 34px Rubik, "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.direction = SW.i18n.dir();
        ctx.lineJoin = 'round';
        ctx.lineWidth = 9;
        ctx.strokeStyle = INK;
        ctx.strokeText(c.text, 0, 0);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
        ctx.restore();
      }
    }

    function showBanner(text, sub, dur) {
      banner = { text, sub: sub || '', t: 0, dur: dur || 1.4 };
    }

    // ---------- arena ----------
    function sky(top, bottom) {
      const g = ctx.createLinearGradient(0, 0, 0, C.GROUND);
      g.addColorStop(0, top);
      g.addColorStop(1, bottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, C.W, C.H);
    }

    // A rolling silhouette from the left edge to the right edge, filled down to the floor.
    function hills(base, amp, freq, phase, color) {
      ctx.fillStyle = color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-10, C.GROUND);
      for (let x = -10; x <= C.W + 10; x += 20) ctx.lineTo(x, base - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.3 + phase) * amp * 0.3);
      ctx.lineTo(C.W + 10, C.GROUND);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    function sun(x, y, r, color, t) {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      const spin = reduceMotion ? 0 : t * 0.2;
      for (let i = 0; i < 10; i++) {
        const a = spin + (i / 10) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (r + 10), Math.sin(a) * (r + 10));
        ctx.lineTo(Math.cos(a) * (r + 24), Math.sin(a) * (r + 24));
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Puffs: ink outline first (thick), colour on top, so no inner lines show.
    function cloud(x, y, k) {
      const puffs = [[-30, 6, 20], [-6, -8, 26], [24, 2, 22], [0, 10, 20]];
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      for (const [pass, color, grow] of [[0, INK, 5], [1, '#FFFFFF', 0]]) {
        ctx.fillStyle = color;
        for (const [px, py, r] of puffs) {
          ctx.beginPath();
          ctx.arc(px, py, r + grow / k, 0, Math.PI * 2);
          ctx.fill();
        }
        if (pass === 1) break;
      }
      ctx.restore();
    }

    // Floor: a flat colour with wavy lines, and the ink ground line.
    function floor(fill, line, extra) {
      ctx.fillStyle = fill;
      ctx.fillRect(0, C.GROUND, C.W, C.H - C.GROUND);
      ctx.strokeStyle = line;
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const y = C.GROUND + 16 + i * 16;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= C.W; x += 80) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3);
        ctx.stroke();
      }
      if (extra) extra();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, C.GROUND);
      ctx.lineTo(C.W, C.GROUND);
      ctx.stroke();
    }

    function drawField(t) {
      sky('#BFE6FF', '#EEF9FF');
      sun(480, 262, 34, '#FFD84D', t);
      const drift = reduceMotion ? 0 : t * 10;
      for (const [bx, by, k] of [[180, 250, 1], [640, 232, 1.2], [960, 284, 0.85]]) {
        cloud(((bx + drift) % (C.W + 200)) - 100, by, k);
      }
      hills(330, 26, 0.006, 1, '#9AD27A');
      hills(375, 18, 0.009, 3, '#6DBA55');
      // Crop rows on the near hill.
      ctx.strokeStyle = '#3F8A3A';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (let x = 20; x < C.W; x += 34) {
        const y = 375 - Math.sin(x * 0.009 + 3) * 18 - Math.sin(x * 0.0207 + 3) * 5.4 + 22;
        ctx.beginPath();
        ctx.moveTo(x, y + 14);
        ctx.lineTo(x, y);
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x - 6, y);
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x + 6, y);
        ctx.stroke();
      }
      // Sunflowers.
      for (const [fx, h, ph] of [[90, 120, 0], [830, 140, 1.7], [905, 104, 3.1]]) {
        const sway = reduceMotion ? 0 : Math.sin(t * 1.2 + ph) * 4;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(fx, C.GROUND);
        ctx.quadraticCurveTo(fx + 6, C.GROUND - h / 2, fx + sway, C.GROUND - h);
        ctx.stroke();
        ctx.fillStyle = '#6DBA55';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(fx + 14, C.GROUND - h / 2.4, 14, 7, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.translate(fx + sway, C.GROUND - h);
        ctx.fillStyle = '#FFC21A';
        for (let i = 0; i < 12; i++) {
          ctx.rotate(Math.PI / 6);
          ctx.beginPath();
          ctx.ellipse(0, -22, 7, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#7A4A2A';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      floor('#9A6A45', '#7A4F31', () => {
        // Little sprouts in the soil.
        ctx.strokeStyle = '#4F9A45';
        ctx.lineWidth = 3;
        for (let x = 40; x < C.W; x += 120) {
          const y = C.GROUND + 30 + ((x / 120) % 2) * 22;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x - 8, y - 10, x - 12, y - 8);
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + 8, y - 10, x + 12, y - 8);
          ctx.stroke();
        }
      });
    }

    // Trunk and arms as round-capped strokes: ink first (wider), green on top.
    function cactus(x, h, k) {
      ctx.save();
      ctx.translate(x, C.GROUND);
      ctx.scale(k, k);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const parts = [
        [[0, 0], [0, -h]],
        [[0, -h * 0.42], [-36, -h * 0.42], [-36, -h * 0.72]],
        [[0, -h * 0.58], [34, -h * 0.58], [34, -h * 0.82]],
      ];
      const path = (pts) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (const [px, py] of pts.slice(1)) ctx.lineTo(px, py);
        ctx.stroke();
      };
      ctx.strokeStyle = INK;
      ctx.lineWidth = 36 + 10 / k;
      path(parts[0]);
      ctx.lineWidth = 22 + 10 / k;
      path(parts[1]);
      path(parts[2]);
      ctx.strokeStyle = '#4FA35B';
      ctx.lineWidth = 22;
      path(parts[1]);
      path(parts[2]);
      ctx.lineWidth = 36;
      path(parts[0]);
      // Ribs.
      ctx.strokeStyle = 'rgba(43,33,24,0.3)';
      ctx.lineWidth = 3 / k;
      for (const dx of [-7, 7]) path([[dx, -4], [dx, -h + 4]]);
      ctx.restore();
    }

    function drawDesert(t) {
      sky('#FFCF96', '#FFF0D6');
      sun(690, 262, 44, '#FFB347', t);
      // A flat-topped rock far away.
      ctx.fillStyle = '#D98C5F';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(120, 340);
      ctx.lineTo(170, 230);
      ctx.lineTo(330, 222);
      ctx.lineTo(372, 340);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(43,33,24,0.25)';
      ctx.lineWidth = 3;
      for (const y of [262, 296]) {
        ctx.beginPath();
        ctx.moveTo(160 + (y - 230) * 0.3, y);
        ctx.lineTo(345, y);
        ctx.stroke();
      }
      hills(345, 22, 0.005, 2, '#F6CF8A');
      hills(395, 16, 0.008, 0.4, '#EDB868');
      cactus(110, 170, 1);
      cactus(870, 130, 0.9);
      cactus(560, 70, 0.55);
      // A tumbleweed rolling past now and then.
      if (!reduceMotion) {
        const x = ((t * 70) % (C.W + 600)) - 100;
        if (x < C.W + 40) {
          ctx.save();
          ctx.translate(x, C.GROUND - 22 - Math.abs(Math.sin(t * 4)) * 14);
          ctx.rotate(t * 3);
          ctx.strokeStyle = '#8A6239';
          ctx.lineWidth = 3;
          for (let i = 0; i < 6; i++) {
            ctx.rotate(Math.PI / 3);
            ctx.beginPath();
            ctx.ellipse(0, 0, 20, 9, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      floor('#F0C477', '#D9A456');
    }

    function drawArena(t, arena) {
      if (arena === 'field') return drawField(t);
      if (arena === 'desert') return drawDesert(t);
      return drawGarden(t);
    }

    function drawGarden(t) {
      const g = ctx.createLinearGradient(0, 0, 0, C.GROUND);
      g.addColorStop(0, '#F6FAE8');
      g.addColorStop(1, '#DCEBB2');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, C.W, C.H);

      // Big salad bowl in the back.
      ctx.save();
      ctx.lineWidth = 6;
      ctx.strokeStyle = INK;
      ctx.fillStyle = '#F3E3C3';
      ctx.beginPath();
      ctx.ellipse(C.W / 2, 330, 420, 70, 0, Math.PI, 0);
      ctx.lineTo(C.W / 2 + 420, 330);
      ctx.bezierCurveTo(C.W / 2 + 400, 470, C.W / 2 - 400, 470, C.W / 2 - 420, 330);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Leaves peeking out of the bowl.
      const leaves = [
        [-330, '#3E9B4F'],
        [-220, '#7BC15A'],
        [-110, '#3E9B4F'],
        [0, '#7BC15A'],
        [110, '#3E9B4F'],
        [220, '#7BC15A'],
        [330, '#3E9B4F'],
      ];
      for (const [dx, col] of leaves) {
        const sway = reduceMotion ? 0 : Math.sin(t * 1.5 + dx) * 3;
        // A lettuce leaf: wavy edge around an ellipse, with a pale vein.
        const lx = C.W / 2 + dx + sway;
        const ly = 272;
        const rot = (dx / 400) * 0.7;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const wob = 1 + 0.08 * Math.sin(a * 7);
          const px = Math.cos(a) * 52 * wob;
          const py = Math.sin(a) * 30 * wob;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-36, 6);
        ctx.quadraticCurveTo(0, -6, 36, 4);
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6;
      }
      // A few salad bits on the rim.
      const bits = [
        [-260, 250, '#E5412D', 20],
        [150, 246, '#E5412D', 18],
        [-40, 244, '#F2F7C8', 16],
        [300, 252, '#F2F7C8', 15],
      ];
      for (const [bx, by, bc, br] of bits) {
        ctx.fillStyle = bc;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(C.W / 2 + bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.lineWidth = 6;
      ctx.fillStyle = '#F3E3C3';
      ctx.beginPath();
      ctx.ellipse(C.W / 2, 300, 420, 46, 0, 0, Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(C.W / 2, 300, 420, 46, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();

      // Cutting board floor.
      floor('#E2AE72', '#C48A4E');
    }

    // ---------- fighters ----------
    function drawLimbs(d, P, which) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = d.limbW;
      if (which === 'legs') {
        d.legs.forEach((leg, i) => {
          const l = SW.art.legLine(leg, P.legs[i]);
          ctx.beginPath();
          ctx.moveTo(l.x1, l.y1);
          ctx.lineTo(l.x2, l.y2);
          ctx.stroke();
          ctx.fillStyle = SW.HAND;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(l.fx, l.fy, 15, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.lineWidth = d.limbW;
        });
        return;
      }
      const i = which === 'back' ? 0 : 1;
      const sh = d.arms[i].sh;
      const hand = P.hands[i];
      const a = SW.art.armCurve(sh, hand);
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1 + P.bodyDy);
      ctx.quadraticCurveTo(a.cx, a.cy + P.bodyDy, a.x2, a.y2 + P.bodyDy);
      ctx.stroke();
      ctx.fillStyle = SW.HAND;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(hand[0], hand[1] + P.bodyDy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Worlds are 3D, but if 3D dies in the middle of a fight their rule must stay visible.
    function drawWorldThings(s) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      if (s.pin) {
        ctx.fillStyle = '#D9A15B';
        ctx.beginPath();
        ctx.arc(s.pin.x, C.GROUND - s.pinRule.r, s.pinRule.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (s.lemon) {
        ctx.fillStyle = '#FFE23B';
        ctx.beginPath();
        ctx.ellipse(s.lemon.x, C.GROUND + 4, 34, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(s.lemon.x, s.lemon.y, s.lemonRule.r * 1.25, s.lemonRule.r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    function drawFighter(f) {
      const d = f.def;
      const P = pose(f);

      // Shadow.
      const lift = C.GROUND - f.y;
      ctx.fillStyle = 'rgba(43,33,24,0.18)';
      ctx.beginPath();
      ctx.ellipse(f.x, C.GROUND + 4, (d.box.w / 2) * Math.max(0.4, 1 - lift / 400), 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      if (P.sink) {
        // Dirt thrown up around the hole; whatever is below the floor is hidden.
        ctx.fillStyle = '#8A5A34';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(f.x, C.GROUND + 4, d.box.w * 0.6, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.rect(-100, -400, C.W + 200, C.GROUND + 404);
        ctx.clip();
      }
      ctx.translate(f.x, f.y + (P.sink || 0) * (d.baseY - d.bodyTop || 0) * S);
      const k = S * (d.scale || 1);
      ctx.scale(f.facing * k, k);
      ctx.translate(-100, -d.baseY);

      if (f.ko) {
        // Tip over onto the ground.
        const k = clamp01(f.koTime * 3);
        const drop = (d.baseY - d.bodyCy - d.bodyHalfW) * k;
        ctx.translate(100, d.bodyCy + drop);
        ctx.rotate((-Math.PI / 2) * k);
        ctx.translate(-100, -d.bodyCy);
      } else if (P.rot) {
        ctx.translate(100, d.bodyCy);
        ctx.rotate(P.rot);
        ctx.translate(-100, -d.bodyCy);
      }

      drawLimbs(d, P, 'back');
      drawLimbs(d, P, 'legs');
      const img = bodies[f.id];
      if (img.complete && img.naturalWidth) {
        if (f.flash > 0) ctx.filter = 'brightness(1.9)';
        ctx.drawImage(img, 0, P.bodyDy, 200, 220);
        ctx.filter = 'none';
      }
      drawLimbs(d, P, 'front');

      // Status effects, drawn on the fighter.
      if (f.slow > 0 && !f.ko) {
        ctx.fillStyle = '#7EC8F2';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        for (let i = 0; i < 2; i++) {
          const ph = (f.anim * 1.6 + i * 0.5) % 1;
          const x = i ? 126 : 74;
          const y = d.bodyCy + 10 + ph * 40;
          ctx.globalAlpha = 1 - ph;
          ctx.beginPath();
          ctx.moveTo(x, y - 9);
          ctx.quadraticCurveTo(x + 7, y + 2, x, y + 5);
          ctx.quadraticCurveTo(x - 7, y + 2, x, y - 9);
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (f.ko) {
        ctx.font = 'bold 28px sans-serif';
        ctx.fillStyle = INK;
        ctx.fillText('✦', 70 + Math.sin(f.koTime * 6) * 20, d.bodyCy - 70);
        ctx.fillText('✦', 120 + Math.cos(f.koTime * 6) * 20, d.bodyCy - 80);
      }
      ctx.restore();

      if (f.burn > 0 && !f.ko) {
        for (let i = 0; i < 3; i++) {
          const ph = (f.anim * 2 + i / 3) % 1;
          const x = f.x + (i - 1) * 22;
          const y = f.y - d.box.h * 0.4 - ph * 50;
          ctx.globalAlpha = 1 - ph;
          ctx.fillStyle = i === 1 ? '#FFD23F' : '#FF7A1A';
          ctx.beginPath();
          ctx.moveTo(x, y - 18);
          ctx.quadraticCurveTo(x + 10, y, x, y + 6);
          ctx.quadraticCurveTo(x - 10, y, x, y - 18);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    function drawFlame(f) {
      const sp = f.def.special;
      if (f.action !== 'special' || sp.kind !== 'flame') return;
      const t = f.actionTime;
      if (t < sp.startup || t > sp.startup + sp.active) return;
      const box = SW.engine.strikebox(f, sp.reach);
      const cy = (box.y1 + box.y2) / 2;
      const x0 = f.facing > 0 ? box.x1 : box.x2;
      const x1 = f.facing > 0 ? box.x2 : box.x1;
      for (let i = 0; i < 3; i++) {
        const w = 1 - i * 0.28;
        ctx.fillStyle = ['#FF5A1F', '#FF9F1C', '#FFE066'][i];
        ctx.beginPath();
        ctx.moveTo(x0, cy);
        ctx.quadraticCurveTo(lerp(x0, x1, 0.5), cy - 40 * w, x1 * w + x0 * (1 - w), cy + Math.sin(f.anim * 40) * 6);
        ctx.quadraticCurveTo(lerp(x0, x1, 0.5), cy + 40 * w, x0, cy);
        ctx.fill();
      }
    }

    function drawProjectile(p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      if (p.kind === 'wave') {
        // A stack of plates sliding along the floor.
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i % 2 ? '#F3E3C3' : '#FFFFFF';
          ctx.beginPath();
          ctx.ellipse(0, p.r * 0.6 - i * 9, p.r * 1.5, p.r * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(43,33,24,0.25)';
        for (let i = 1; i <= 3; i++) {
          ctx.beginPath();
          ctx.arc(-Math.sign(p.vx) * (p.r * 1.5 + i * 12), p.r * 0.7, 4 - i, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'juice') {
        ctx.fillStyle = '#E5412D';
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F58A78';
        ctx.beginPath();
        ctx.arc(-4, -4, p.r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        // Trail.
        ctx.fillStyle = 'rgba(229,65,45,0.45)';
        for (let i = 1; i <= 3; i++) {
          ctx.beginPath();
          ctx.arc(-Math.sign(p.vx) * i * 14, Math.sin(i) * 3, p.r * (0.7 - i * 0.15), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'puddle') {
        ctx.fillStyle = 'rgba(190,214,80,0.9)';
        ctx.beginPath();
        ctx.ellipse(0, 3, p.r * 1.8, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F2F8C4';
        ctx.beginPath();
        ctx.ellipse(-p.r * 0.4, 1, p.r * 0.45, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'brine') {
        ctx.fillStyle = '#C3DA55';
        for (const [x, y, r] of [[0, 0, p.r], [-p.dir * 16, -4, p.r * 0.5], [-p.dir * 8, 12, p.r * 0.35]]) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        ctx.rotate(Math.sign(p.vx) > 0 ? Math.PI / 2 : -Math.PI / 2);
        ctx.fillStyle = '#7EC8F2';
        ctx.beginPath();
        ctx.moveTo(0, -p.r * 1.6);
        ctx.quadraticCurveTo(p.r * 1.1, p.r * 0.2, 0, p.r);
        ctx.quadraticCurveTo(-p.r * 1.1, p.r * 0.2, 0, -p.r * 1.6);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawParticles(dt) {
      particles = particles.filter((p) => (p.life -= dt) > 0);
      for (const p of particles) {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = clamp01(p.life / 0.4);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // ---------- HUD ----------
    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function text(str, x, y, size, align, color, weight) {
      ctx.font = `${weight || 800} ${size}px Rubik, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = align || 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = SW.i18n.dir();
      ctx.fillStyle = color || INK;
      ctx.fillText(str, x, y);
    }

    function drawBar(f, i, labels, dt) {
      const W = 360;
      const H = 26;
      const x = i === 0 ? 30 : C.W - 30 - W;
      const y = 34;
      const max = f.maxHp;
      shownHp[i] = shownHp[i] > f.hp ? Math.max(f.hp, shownHp[i] - max * 0.6 * dt) : f.hp;
      const fill = (v) => (W - 8) * clamp01(v / max);
      // Health drains toward the middle of the screen, like the bars face each other.
      const fx = (v) => (i === 0 ? x + 4 + (W - 8) - fill(v) : x + 4);

      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.fillStyle = '#FFFFFF';
      roundRect(x, y, W, H, 13);
      ctx.fill();
      ctx.fillStyle = '#FFE066';
      roundRect(fx(shownHp[i]), y + 4, fill(shownHp[i]), H - 8, 9);
      if (fill(shownHp[i]) > 2) ctx.fill();
      ctx.fillStyle = f.hp / max < 0.25 ? '#E5412D' : f.def.color;
      roundRect(fx(f.hp), y + 4, fill(f.hp), H - 8, 9);
      if (fill(f.hp) > 2) ctx.fill();
      roundRect(x, y, W, H, 13);
      ctx.stroke();

      // Name and who is playing.
      const nameX = i === 0 ? x + 6 : x + W - 6;
      text(`${SW.i18n.name(f.id)} · ${labels[i]}`, nameX, y + H + 18, 18, i === 0 ? 'left' : 'right', INK, 700);

      // Special meter.
      const sp = f.def.special;
      const ready = f.specialCd <= 0;
      const mw = 120;
      const mx = i === 0 ? x : x + W - mw;
      const my = y + H + 34;
      ctx.lineWidth = 3;
      ctx.fillStyle = '#FFFFFF';
      roundRect(mx, my, mw, 12, 6);
      ctx.fill();
      ctx.fillStyle = ready ? '#FFC21A' : '#BDB3A6';
      const k = ready ? 1 : 1 - f.specialCd / (sp.cd * f.mods.cd);
      roundRect(mx + 2, my + 2, Math.max(0, (mw - 4) * k), 8, 4);
      if (k > 0.03) ctx.fill();
      roundRect(mx, my, mw, 12, 6);
      ctx.stroke();
      text(SW.i18n.t(ready ? 'hud.ready' : 'hud.special'), i === 0 ? mx + mw + 8 : mx - 8, my + 6, 14, i === 0 ? 'left' : 'right', ready ? INK : '#6B5F52', 700);
    }

    function drawHud(s, labels, dt) {
      s.fighters.forEach((f, i) => drawBar(f, i, labels, dt));
      // Timer.
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(C.W / 2, 47, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      const secs = Math.ceil(s.roundTime);
      text(String(secs), C.W / 2, 49, 30, 'center', secs <= 10 ? '#D9291C' : INK);
      // Round wins.
      for (let i = 0; i < 2; i++) {
        for (let k = 0; k < s.winsNeeded; k++) {
          const cx = i === 0 ? C.W / 2 - 52 - k * 22 : C.W / 2 + 52 + k * 22;
          ctx.fillStyle = s.scores[i] > k ? '#FFC21A' : '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, 92, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    function drawBanner(dt) {
      if (!banner) return;
      banner.t += dt;
      if (banner.t > banner.dur) {
        banner = null;
        return;
      }
      const inT = clamp01(banner.t / 0.18);
      const outT = clamp01((banner.dur - banner.t) / 0.2);
      const k = Math.min(inT, outT);
      const scale = reduceMotion ? 1 : 0.7 + 0.3 * k;
      ctx.save();
      ctx.globalAlpha = k;
      ctx.translate(C.W / 2, C.H / 2 - 40);
      ctx.scale(scale, scale);
      ctx.font = '800 86px Rubik, "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = SW.i18n.dir();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 14;
      ctx.strokeStyle = INK;
      ctx.strokeText(banner.text, 0, 0);
      ctx.fillStyle = '#FFE066';
      ctx.fillText(banner.text, 0, 0);
      if (banner.sub) {
        ctx.font = '700 30px Rubik, "Segoe UI", Arial, sans-serif';
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#FFFFFF';
        ctx.strokeText(banner.sub, 0, 70);
        ctx.fillStyle = INK;
        ctx.fillText(banner.sub, 0, 70);
      }
      ctx.restore();
    }

    function draw(s, labels, dt) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (hudOnly) {
        particles = []; // the 3D renderer draws the effects
        ctx.clearRect(0, 0, C.W, C.H);
        drawHud(s, labels, dt);
        drawCallouts(dt);
        drawBanner(dt);
        return;
      }
      if (shake > 0) {
        shake -= dt;
        const a = shakeAmp * clamp01(shake / 0.15);
        ctx.translate((Math.random() - 0.5) * a, (Math.random() - 0.5) * a);
        if (shake <= 0) shakeAmp = 0;
      }
      drawArena(s.time, s.arena);
      // The fighter who is acting is drawn on top.
      const order = s.fighters.slice().sort((a, b) => {
        const busy = (f) => (f.action === 'attack' || f.action === 'special' ? 1 : 0);
        return busy(a) - busy(b);
      });
      for (const f of order) drawFighter(f);
      for (const f of s.fighters) drawFlame(f);
      for (const p of s.projectiles) drawProjectile(p);
      drawWorldThings(s);
      if (s.fighters[0].id === s.fighters[1].id) {
        for (const f of s.fighters) if (!f.ko) nameTag(ctx, labels[f.side], f.side, f.x, f.y - f.def.box.h - 34);
      }
      drawParticles(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHud(s, labels, dt);
      drawCallouts(dt);
      drawBanner(dt);
    }

    return {
      draw,
      onEvents,
      showBanner,
      callout,
      resize,
      reset: () => {
        particles = [];
        callouts[0] = callouts[1] = null;
      },
    };
  }

  // Two of the same vegetable can swap sides: say who is who, over their heads.
  function nameTag(g, text, side, x, y) {
    g.save();
    g.font = '800 20px Rubik, "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.direction = SW.i18n.dir();
    const w = g.measureText(text).width + 22;
    g.fillStyle = side === 0 ? '#FFE066' : '#FFFFFF';
    g.strokeStyle = '#2B2118';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x - w / 2, y - 15, w, 30, 15);
    g.fill();
    g.stroke();
    g.fillStyle = '#2B2118';
    g.fillText(text, x, y + 1);
    g.restore();
  }

  SW.render = { create, pose, nameTag };
})((globalThis.SW = globalThis.SW || {}));
