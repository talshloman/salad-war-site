// CPU opponent. It only produces the same inputs a player would press, so it
// can never do anything a human cannot. A seeded RNG keeps tests repeatable.
(function (SW) {
  'use strict';

  const LEVELS = {
    // block: guarding against shots. parry: blocking a punch at the last moment,
    // which the engine turns into a perfect block. dodge: jumping over one instead, to the
    // other side. pin: clearing the rolling pin. lemon: going for it.
    // air: kicking on the way down from a jump. combo: pressing again when a punch lands.
    easy: { reaction: 0.5, aggression: 0.35, block: 0.15, parry: 0.04, combo: 0.15, special: 0.25, jump: 0.04, dodge: 0.03, pin: 0.5, lemon: 0.35, air: 0.25 },
    normal: { reaction: 0.3, aggression: 0.55, block: 0.4, parry: 0.14, combo: 0.5, special: 0.5, jump: 0.07, dodge: 0.08, pin: 0.75, lemon: 0.6, air: 0.5 },
    hard: { reaction: 0.16, aggression: 0.75, block: 0.7, parry: 0.3, combo: 0.85, special: 0.75, jump: 0.08, dodge: 0.15, pin: 0.92, lemon: 0.85, air: 0.8 },
  };

  function rng(seed) {
    let a = seed >>> 0 || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function create(level, seed) {
    const L = LEVELS[level] || LEVELS.normal;
    const rand = rng(seed === undefined ? Date.now() : seed);
    let timer = 0;
    let held = { left: false, right: false, down: false };
    let pinRolled = null; // the rolling pin we already decided about
    let airRolled = false; // already decided whether to kick in this jump
    let chainRolled = -1; // the chain link we already decided about

    function threatened(s, me, opp) {
      for (const p of s.projectiles) {
        if (p.owner === me.side || p.kind === 'puddle') continue;
        const toward = Math.sign(me.x - p.x) === Math.sign(p.vx);
        if (toward && Math.abs(me.x - p.x) < 260) return 'shot';
      }
      const dist = Math.abs(opp.x - me.x);
      if (SW.engine.under(opp) && dist < 180) return 'shot';
      if ((opp.action === 'attack' || opp.action === 'special') && opp.actionTime < 0.12 && dist < 200) return 'melee';
      return null;
    }

    function decide(s, me, opp) {
      const out = { left: false, right: false, down: false, jumpPressed: false, attackPressed: false, specialPressed: false };
      if (s.phase !== 'fight' || me.ko || opp.ko) return out;
      const dx = opp.x - me.x;
      const dist = Math.abs(dx);
      const toward = dx >= 0 ? 'right' : 'left';
      const away = dx >= 0 ? 'left' : 'right';
      const sp = me.def.special;
      const ready = me.specialCd <= 0;
      const contact = (me.def.box.w + opp.def.box.w) / 2 + me.def.punch.reach * 0.7;

      const threat = threatened(s, me, opp);
      // A reactive block against a punch starts just before it lands: a perfect block.
      if (threat && rand() < (threat === 'melee' ? L.parry : L.block)) {
        if (threat === 'shot' && rand() < 0.4) out.jumpPressed = true;
        else out.down = true;
        return out;
      }

      if (threat === 'melee' && me.onGround && rand() < L.dodge) {
        out.jumpPressed = true;
        out[toward] = true;
        return out;
      }

      // A puddle on the way: over it.
      const puddle = s.projectiles.find((p) => p.kind === 'puddle' && p.owner !== me.side && Math.sign(p.x - me.x) === Math.sign(dx) && Math.abs(p.x - me.x) < me.def.box.w / 2 + 90);
      if (puddle && me.onGround && dist > contact && rand() < L.block) {
        out.jumpPressed = true;
        out[toward] = true;
        return out;
      }

      if (s.lemon && rand() < L.lemon) {
        const there = s.lemon.x - me.x;
        const side = there >= 0 ? 'right' : 'left';
        if (Math.abs(there) > 30) {
          out[side] = true;
          // The opponent is in the way: over them.
          if (side === toward && dist < contact && Math.abs(there) > dist) out.jumpPressed = true;
          return out;
        }
      }

      if (ready && rand() < L.special) {
        const ranged = sp.kind === 'juice' || sp.kind === 'tears';
        if ((ranged && dist > 200) || (sp.kind === 'roll' && dist > 140 && dist < 520) || (sp.kind === 'flame' && dist < contact + 40) || (sp.kind === 'brine' && dist > 170 && dist < 470) || (sp.kind === 'dig' && dist > 130 && dist < 400)) {
          out.specialPressed = true;
          return out;
        }
      }

      if (dist <= contact) {
        if (rand() < L.aggression) out.attackPressed = true;
        else if (rand() < 0.5) out.down = true;
        else out[away] = true;
      } else {
        // Low on health: sometimes keep distance instead of charging in.
        const cautious = me.hp / me.maxHp < 0.3 && rand() < 0.3;
        out[cautious ? away : toward] = true;
        if (rand() < L.jump) out.jumpPressed = true;
      }
      return out;
    }

    return {
      level: level in LEVELS ? level : 'normal',
      think(s, side, dt) {
        const me = s.fighters[side];
        const opp = s.fighters[1 - side];
        timer -= dt;
        // Combos need a quick second press, faster than the normal reaction time.
        if (me.action !== 'attack') chainRolled = -1;
        else if (me.hitLanded && !me.chainQueued && chainRolled !== me.chain) {
          chainRolled = me.chain;
          if (rand() < L.combo) return { left: false, right: false, down: false, jumpPressed: false, attackPressed: true, specialPressed: false };
        }
        if (me.onGround) airRolled = false;
        else if (!airRolled && me.action === 'jump' && me.vy > 0 && !opp.ko && Math.abs(opp.x - me.x) < (me.def.box.w + opp.def.box.w) / 2 + me.def.punch.reach * 0.7) {
          airRolled = true;
          if (rand() < L.air) return { left: held.left, right: held.right, down: false, jumpPressed: false, attackPressed: true, specialPressed: false };
        }
        const pin = s.pin;
        const free = me.onGround && ['idle', 'walk', 'block'].includes(me.action);
        if (free && pin && !pin.done[side] && pin.warn <= 0 && pinRolled !== pin && (me.x - pin.x) * pin.dir > 0 && Math.abs(me.x - pin.x) < me.def.box.w * 0.3 + 90) {
          pinRolled = pin;
          if (rand() < L.pin) return { left: held.left, right: held.right, down: false, jumpPressed: true, attackPressed: false, specialPressed: false };
        }
        if (timer > 0) return { left: held.left, right: held.right, down: held.down, jumpPressed: false, attackPressed: false, specialPressed: false };
        timer = L.reaction * (0.7 + rand() * 0.6);
        const out = decide(s, me, opp);
        held = { left: out.left, right: out.right, down: out.down };
        return out;
      },
    };
  }

  SW.ai = { create, LEVELS };
})((globalThis.SW = globalThis.SW || {}));
