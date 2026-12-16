// Pure fight simulation: no DOM, no canvas, no randomness. The same inputs and
// time steps always give the same result, which is what the tests rely on.
(function (SW) {
  'use strict';

  const C = Object.freeze({
    W: 960,
    H: 540,
    GROUND: 470,
    GRAVITY: 2400,
    WALL: 30,
    ROUND_TIME: 60,
    WINS_NEEDED: 2,
    MAX_ROUNDS: 5,
    INTRO_TIME: 1.6,
    ROUND_END_TIME: 2.4,
    HITSTUN: 0.3,
    HITSTOP: 0.06,
    BLOCK_FACTOR: 0.25,
    SLOW_FACTOR: 0.55,
    BURN_DPS: 4,
    BURN_TICK: 0.5,
    START_X: [260, 700],
    // Combat depth.
    CHAIN_MAX: 3, // punch, punch, finisher (a fighter's punch.chain can change it)
    CHAIN_KNOCK: 0.45, // the first two links push less, so the next one reaches
    FINISH_DMG: 1.5,
    FINISH_KNOCK: 440,
    COMBO_SCALE: 0.75, // each extra hit in a combo does a bit less
    COMBO_MIN: 0.4,
    COUNTER_DMG: 1.25, // hitting someone in the middle of starting an attack
    PARRY_WINDOW: 0.13, // block this soon before the blow: no damage, attacker stunned
    PARRY_STUN: 0.5,
    PARRY_LOCK: 0.4, // after letting go of block, the next block cannot parry (no mashing)
    // Attacking in the air: a kick, or a headbutt for whoever has no legs. Once per jump.
    AIR_ACTIVE: 0.34,
    AIR_RECOVERY: 0.12,
    AIR_DMG: 1.15,
    DODGE_WINDOW: 0.2, // this soon after leaving the ground, a blow goes under you
    // Jumping towards a nearby opponent carries you over to the other side.
    LEAP_RANGE: 170, // how near, beyond touching
    LEAP_CLEAR: 45, // how far above their head the feet pass
    LEAP_SPEED: 340, // at least this fast; from further away, faster
    PARRY_CD_BONUS: 1.5, // seconds off the special cooldown
  });

  const NO_INPUT = Object.freeze({
    left: false,
    right: false,
    down: false,
    jumpPressed: false,
    attackPressed: false,
    specialPressed: false,
  });

  const ARENAS = ['garden', 'field', 'desert']; // look only
  // Worlds with a rule. Kept out of ARENAS, so the quest and the random pick never use them by accident.
  // grip: how fast feet take hold, per second. Low = slides.
  // pin: a rolling pin crosses the table, from each side in turn. Jump over it.
  // lemon: a greengrocer throws in a lemon, at one spot after the other. Whoever gets to it first is healed.
  const WORLDS = Object.freeze({
    fridge: Object.freeze({ grip: 4 }),
    kitchen: Object.freeze({ pin: Object.freeze({ first: 6, every: 9, warn: 1.2, speed: 330, r: 20, dmg: 8 }) }),
    market: Object.freeze({
      lemon: Object.freeze({ first: 5, every: 8, warn: 1.2, speed: 420, r: 20, heal: 12, stay: 6, spots: Object.freeze([480, 250, 710]) }),
    }),
  });
  const NO_MODS = Object.freeze({ dmg: 1, taken: 1, hp: 1, speed: 1, cd: 1 });

  // Fighters come from the roster; bosses from SW.BOSSES (same shape).
  function lookup(id) {
    const def = (SW.FIGHTERS && SW.FIGHTERS[id]) || (SW.BOSSES && SW.BOSSES[id]);
    if (!def) throw new Error('Unknown fighter: ' + id);
    return def;
  }

  // mods: run upgrades and the salad bonus. Missing keys mean "no change".
  function normMods(m) {
    const out = { ...NO_MODS };
    if (m) for (const k of Object.keys(NO_MODS)) if (Number.isFinite(m[k]) && m[k] > 0) out[k] = m[k];
    return out;
  }

  function makeFighter(id, side, mods) {
    const def = lookup(id);
    const m = normMods(mods);
    const maxHp = Math.round(def.hp * m.hp);
    return {
      mods: m,
      maxHp,
      id,
      def,
      side,
      x: C.START_X[side],
      x0: C.START_X[side], // where this step started: what the opponent sees, whoever is updated first
      y: C.GROUND,
      vx: 0,
      vy: 0,
      facing: side === 0 ? 1 : -1,
      hp: maxHp,
      onGround: true,
      action: 'idle',
      actionTime: 0,
      hitDone: false,
      specialFired: false,
      specialCd: 0,
      hitstun: 0,
      chain: 0, // which punch of the chain (0, 1, 2)
      chainQueued: false,
      air: false, // this attack started in the air
      airDone: false, // already attacked in this jump
      hitLanded: false,
      combo: 0, // hits taken in a row without recovering
      blockTime: 0,
      parryLock: 0,
      dodge: 0, // time left in which a blow misses
      leap: 0, // in a jump near the opponent: the direction that goes over them
      leapSpeed: 0,
      stats: { maxCombo: 0, parries: 0, counters: 0 },
      flash: 0,
      burn: 0,
      burnTick: 0,
      slow: 0,
      ko: false,
      koTime: 0,
      anim: 0,
    };
  }

  function createMatch(opts) {
    const mods = opts.mods || [];
    const world = Object.hasOwn(WORLDS, opts.arena || '') ? WORLDS[opts.arena] : null;
    return {
      fighters: [makeFighter(opts.p1, 0, mods[0]), makeFighter(opts.p2, 1, mods[1])],
      mods: [normMods(mods[0]), normMods(mods[1])],
      arena: ARENAS.includes(opts.arena) || world ? opts.arena : 'garden',
      grip: (world && world.grip) || 0, // 0 = normal floor
      pinRule: (world && world.pin) || null,
      pin: null, // the rolling pin on the table now
      pinIn: world && world.pin ? world.pin.first : 0,
      pinDir: 1, // the first one comes from the left
      lemonRule: (world && world.lemon) || null,
      lemon: null, // the lemon in play now
      lemonIn: world && world.lemon ? world.lemon.first : 0,
      lemonNext: 0,
      winsNeeded: opts.winsNeeded || C.WINS_NEEDED,
      maxRounds: opts.maxRounds || C.MAX_ROUNDS,
      projectiles: [],
      strikes: [], // blows that may land in this step
      round: 1,
      scores: [0, 0],
      phase: 'intro',
      phaseTime: C.INTRO_TIME,
      roundTime: C.ROUND_TIME,
      roundWinner: null,
      roundReason: null,
      matchWinner: null,
      hitstop: 0,
      time: 0,
      events: [],
    };
  }

  // In the middle of a dig: below the floor, where nothing reaches.
  function under(f) {
    const sp = f.def.special;
    return f.action === 'special' && sp.kind === 'dig' && f.actionTime >= sp.startup && f.actionTime < sp.startup + sp.active;
  }

  function hurtbox(f) {
    const b = f.def.box;
    if (under(f)) return { x1: f.x, x2: f.x, y1: C.H * 2, y2: C.H * 2 };
    return { x1: f.x - b.w / 2, x2: f.x + b.w / 2, y1: f.y - b.h, y2: f.y };
  }

  // A strike zone in front of the fighter, at chest height.
  function strikebox(f, reach) {
    const b = f.def.box;
    const front = f.x + f.facing * (b.w / 2 - 12);
    const tip = front + f.facing * reach;
    return { x1: Math.min(front, tip), x2: Math.max(front, tip), y1: f.y - b.h * 0.8, y2: f.y - b.h * 0.2 };
  }

  // What the current attack looks like: 'punch', 'kick' or 'headbutt'.
  function blow(f) {
    const last = f.chain === (f.def.punch.chain || C.CHAIN_MAX) - 1;
    return !f.air && !last ? 'punch' : f.def.legs.length ? 'kick' : 'headbutt';
  }

  // In the air it reaches down to the feet, so it can hit someone standing.
  function airbox(f) {
    const b = strikebox(f, f.def.punch.reach);
    return { ...b, y1: f.y - f.def.box.h * 0.7, y2: f.y + (f.def.legs.length ? 20 : 0) };
  }

  function overlaps(a, b) {
    return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
  }

  function circleHitsBox(p, b) {
    const cx = Math.max(b.x1, Math.min(p.x, b.x2));
    const cy = Math.max(b.y1, Math.min(p.y, b.y2));
    return (p.x - cx) ** 2 + (p.y - cy) ** 2 <= p.r * p.r;
  }

  function clampToArena(f) {
    const half = f.def.box.w / 2;
    f.x = Math.max(C.WALL + half, Math.min(C.W - C.WALL - half, f.x));
  }

  function knockOut(s, f, dir) {
    if (f.ko) return;
    f.hp = 0;
    f.ko = true;
    f.koTime = 0;
    f.action = 'ko';
    f.hitstun = 0;
    f.burn = 0;
    f.vx = dir * 220;
    f.vy = -380;
    f.onGround = false;
    s.events.push({ type: 'ko', target: f.side, x: f.x, y: f.y - f.def.box.h / 2 });
  }

  // srcX: where the blow came from, to decide block direction and knockback.
  function applyHit(s, attacker, target, hit, srcX) {
    if (target.ko) return 'none';
    if (target.dodge > 0 && !hit.ranged) {
      target.dodge = 0;
      s.hitstop = C.HITSTOP;
      s.events.push({ type: 'dodge', target: target.side, x: target.x, y: target.y - target.def.box.h * 0.3 });
      return 'dodge';
    }
    const dmg = hit.dmg * attacker.mods.dmg * target.mods.taken;
    const dir = Math.sign(target.x - srcX) || attacker.facing;
    const facesSource = target.facing === -dir;
    const hx = target.x - dir * (target.def.box.w / 2);
    const hy = target.y - target.def.box.h * 0.55;

    if (target.action === 'block' && facesSource && target.blockTime <= C.PARRY_WINDOW) {
      // Perfect block: nothing gets through, and a melee attacker is left wide open.
      target.vx = dir * 60;
      target.specialCd = Math.max(0, target.specialCd - C.PARRY_CD_BONUS);
      target.stats.parries++;
      if (!hit.ranged && !attacker.ko) {
        attacker.hitstun = C.PARRY_STUN;
        attacker.action = 'hurt';
        attacker.actionTime = 0;
        attacker.chain = 0;
        attacker.vx = -dir * 140;
      }
      s.hitstop = C.HITSTOP * 1.5;
      s.events.push({ type: 'parry', target: target.side, x: hx, y: hy });
      return 'parry';
    }

    if (target.action === 'block' && facesSource) {
      target.hp = Math.max(0, target.hp - dmg * C.BLOCK_FACTOR);
      target.vx = dir * 160;
      s.events.push({ type: 'block', target: target.side, x: hx, y: hy });
      if (target.hp <= 0) knockOut(s, target, dir);
      return 'block';
    }

    // Armor: a plain punch hurts (as a counter hit would) but does not stop the wind-up.
    // Finishers and specials still do.
    if (target.def.punch.armor && hit.kind === 'punch' && target.action === 'attack' && target.actionTime < target.def.punch.startup) {
      const took = dmg * C.COUNTER_DMG;
      target.hp = Math.max(0, target.hp - took);
      target.flash = 0.14;
      s.events.push({ type: 'armor', target: target.side, dmg: took, x: hx, y: hy });
      if (target.hp <= 0) knockOut(s, target, dir);
      return 'armor';
    }

    // Combo: hits that land before the target recovers. Each one does a bit less.
    target.combo = target.hitstun > 0 ? target.combo + 1 : 1;
    const scale = Math.max(C.COMBO_MIN, Math.pow(C.COMBO_SCALE, target.combo - 1));
    const counter = (target.action === 'attack' || target.action === 'special') && target.actionTime < startupOf(target);
    const total = dmg * scale * (counter ? C.COUNTER_DMG : 1);
    attacker.stats.maxCombo = Math.max(attacker.stats.maxCombo, target.combo);
    if (counter) attacker.stats.counters++;
    target.hp = Math.max(0, target.hp - total);
    target.chain = 0;
    target.leap = 0;
    target.hitstun = C.HITSTUN;
    target.action = 'hurt';
    target.actionTime = 0;
    target.flash = 0.14;
    target.vx = dir * hit.knock;
    if (hit.knock >= 400) {
      target.vy = -300;
      target.onGround = false;
    }
    if (hit.burn) {
      target.burn = hit.burn;
      target.burnTick = 0;
    }
    if (hit.slow) target.slow = hit.slow;
    if (hit.sour) target.specialCd = Math.min(target.def.special.cd * target.mods.cd, target.specialCd + hit.sour);
    s.hitstop = C.HITSTOP;
    s.events.push({ type: 'hit', target: target.side, dmg: total, x: hx, y: hy, color: attacker.def.color, kind: hit.kind, combo: target.combo, counter });
    if (target.hp <= 0) knockOut(s, target, dir);
    return 'hit';
  }

  // How long an action takes before it can hurt: hitting inside it is a counter hit.
  function startupOf(f) {
    return f.action === 'special' ? f.def.special.startup : f.def.punch.startup;
  }

  function endAction(f) {
    f.action = f.onGround ? 'idle' : 'jump';
    f.actionTime = 0;
  }

  function updateAttack(s, f, o, input, dt, mul) {
    const p = f.def.punch;
    if (f.air) {
      updateAirAttack(s, f, o, dt * mul);
      return;
    }
    const finisher = f.chain === (p.chain || C.CHAIN_MAX) - 1;
    f.actionTime += dt * mul;
    const t = f.actionTime;
    if (input.attackPressed && t >= p.startup * 0.5) f.chainQueued = true;
    if (!f.hitDone && t >= p.startup && t < p.startup + p.active) {
      const hit = finisher
        ? { dmg: p.dmg * C.FINISH_DMG, knock: C.FINISH_KNOCK, kind: 'finisher' }
        : { dmg: p.dmg, knock: f.chain > 0 || f.chainQueued ? p.knock * C.CHAIN_KNOCK : p.knock, kind: 'punch' };
      s.strikes.push({ f, o, hit, box: () => strikebox(f, p.reach), then: (res) => (f.hitLanded = res === 'hit') });
    }
    // Chain: press again while a punch connects, and the next one skips the recovery.
    if (t >= p.startup + p.active && f.chainQueued && f.hitLanded && !finisher) {
      startAttack(s, f, f.chain + 1);
      return;
    }
    if (t >= p.startup + p.active + p.recovery) endAction(f);
  }

  function updateAirAttack(s, f, o, dt) {
    const p = f.def.punch;
    const end = p.startup + C.AIR_ACTIVE;
    f.actionTime += dt;
    if (f.onGround) f.actionTime = Math.max(f.actionTime, end); // landing ends it
    if (!f.hitDone && f.actionTime >= p.startup && f.actionTime < end) {
      s.strikes.push({ f, o, hit: { dmg: p.dmg * C.AIR_DMG, knock: p.knock, kind: blow(f) }, box: () => airbox(f) });
    }
    if (f.actionTime >= end + C.AIR_RECOVERY) endAction(f);
  }

  // Down, along under the floor to just in front of the opponent, and up with a blow.
  function updateDig(s, f, o, t, dt) {
    const sp = f.def.special;
    const up = sp.startup + sp.active;
    if (under(f)) {
      const there = o.x0 - f.facing * touching(f, o) - f.x;
      const speed = sp.speed * f.mods.speed;
      f.vx = t < up - sp.lock ? Math.max(-speed, Math.min(speed, there * 12)) : 0;
    } else if (t >= up) {
      if (!f.specialFired) {
        f.specialFired = true;
        s.events.push({ type: 'digOut', owner: f.side, x: f.x, y: f.y });
      }
      if (!f.hitDone && t < up + sp.strike) {
        s.strikes.push({ f, o, hit: { dmg: sp.dmg, knock: sp.knock, kind: 'dig' }, box: () => strikebox(f, sp.reach) });
      }
      brake(s, f, 10, dt);
    }
  }

  function updateSpecial(s, f, o, dt, mul) {
    const sp = f.def.special;
    f.actionTime += dt * mul;
    const t = f.actionTime;

    if (sp.kind === 'juice' || sp.kind === 'tears' || sp.kind === 'wave') {
      if (!f.specialFired && t >= sp.startup) {
        f.specialFired = true;
        s.projectiles.push({
          owner: f.side,
          kind: sp.kind,
          x: f.x + f.facing * (f.def.box.w / 2 + 8),
          // A wave rolls along the floor: jump over it.
          y: sp.kind === 'wave' ? C.GROUND - sp.r - 2 : f.y - f.def.box.h * 0.6,
          vx: f.facing * sp.speed,
          vy: 0,
          r: sp.r,
          life: 2.2,
          hit: { dmg: sp.dmg, knock: sp.knock, slow: sp.slow, kind: sp.kind, ranged: true },
        });
        s.events.push({ type: 'shoot', owner: f.side, kind: sp.kind });
      }
    } else if (sp.kind === 'flame') {
      if (!f.hitDone && t >= sp.startup && t < sp.startup + sp.active) {
        s.strikes.push({ f, o, hit: { dmg: sp.dmg, knock: sp.knock, burn: sp.burn, kind: 'flame' }, box: () => strikebox(f, sp.reach) });
      }
    } else if (sp.kind === 'brine') {
      if (!f.specialFired && t >= sp.startup) {
        f.specialFired = true;
        s.projectiles.push({
          owner: f.side,
          kind: 'brine',
          x: f.x + f.facing * (f.def.box.w / 2 + 8),
          y: f.y - f.def.box.h * 0.7,
          vx: f.facing * sp.speed,
          vy: -sp.up,
          g: sp.g,
          dir: f.facing,
          r: sp.r,
          life: 3,
          stay: sp.stay,
          puddle: sp.puddle,
          hit: { dmg: sp.dmg, knock: sp.knock, sour: sp.sour, kind: 'brine', ranged: true },
        });
        s.events.push({ type: 'shoot', owner: f.side, kind: 'brine' });
      }
    } else if (sp.kind === 'dig') {
      updateDig(s, f, o, t, dt);
    } else if (sp.kind === 'roll') {
      if (t >= sp.startup && t < sp.startup + sp.active) {
        f.vx = f.facing * sp.speed * mul * f.mods.speed;
        if (!f.hitDone) {
          const then = (res) => {
            // Bounce off, unless a blow at the same moment already threw us back.
            if (res !== 'none' && res !== 'dodge' && f.action === 'special') f.vx = -f.facing * 120;
          };
          s.strikes.push({ f, o, hit: { dmg: sp.dmg, knock: sp.knock, kind: 'roll' }, box: () => hurtbox(f), then });
        }
      } else if (t >= sp.startup + sp.active) {
        brake(s, f, 10, dt);
      }
    }
    if (t >= sp.total) endAction(f);
  }

  // Blows land only after both fighters have moved, and all that reach count, even if one
  // of them knocks out the other attacker. Otherwise whoever is updated first wins every tie.
  function landStrikes(s) {
    const landing = s.strikes.filter((k) => !k.f.ko && overlaps(k.box(), hurtbox(k.o)));
    s.strikes = [];
    for (const { f, o, hit, then } of landing) {
      f.hitDone = true;
      const res = applyHit(s, f, o, hit, f.x);
      if (then) then(res);
    }
  }

  // Friction: a slippery floor caps it.
  function brake(s, f, rate, dt) {
    const r = s.grip && f.onGround ? Math.min(rate, s.grip) : rate;
    f.vx -= f.vx * Math.min(1, r * dt);
  }

  function startAttack(s, f, chain) {
    f.action = 'attack';
    f.actionTime = 0;
    f.hitDone = false;
    f.hitLanded = false;
    f.chainQueued = false;
    f.chain = chain || 0;
    f.air = !f.onGround;
    if (f.air) f.airDone = true;
    if (f.onGround) {
      if (!s.grip) f.vx = f.chain > 0 ? f.facing * 90 : 0; // follow the opponent in
      else if (f.chain > 0) f.vx = f.facing * Math.max(90, f.vx * f.facing);
    }
    s.events.push({ type: 'swing', owner: f.side, chain: f.chain });
  }

  function startSpecial(s, f) {
    f.chain = 0;
    f.action = 'special';
    f.actionTime = 0;
    f.hitDone = false;
    f.specialFired = false;
    f.specialCd = f.def.special.cd * f.mods.cd;
    if (f.onGround && !s.grip) f.vx = 0;
    s.events.push({ type: 'special', owner: f.side, kind: f.def.special.kind });
  }

  function updateFighter(s, f, o, input, dt) {
    const d = f.def;
    f.anim += dt;
    if (f.flash > 0) f.flash = Math.max(0, f.flash - dt);
    if (f.specialCd > 0) f.specialCd = Math.max(0, f.specialCd - dt);
    if (f.slow > 0) f.slow = Math.max(0, f.slow - dt);
    if (f.parryLock > 0) f.parryLock = Math.max(0, f.parryLock - dt);
    if (f.dodge > 0) f.dodge = Math.max(0, f.dodge - dt);
    const mul = f.slow > 0 ? C.SLOW_FACTOR : 1;
    if (s.phase !== 'fight') input = NO_INPUT;

    if (f.ko) {
      f.koTime += dt;
      if (f.onGround) brake(s, f, 6, dt);
    } else if (f.hitstun > 0) {
      f.hitstun -= dt;
      brake(s, f, 6, dt);
      if (f.hitstun <= 0) {
        f.hitstun = 0;
        f.combo = 0;
        endAction(f);
      }
    } else if (f.action === 'attack') {
      if (s.grip && f.onGround) brake(s, f, s.grip, dt); // punches slide too
      updateAttack(s, f, o, input, dt, mul);
    } else if (f.action === 'special') {
      if (s.grip && f.onGround && d.special.kind !== 'roll' && d.special.kind !== 'dig') brake(s, f, s.grip, dt);
      updateSpecial(s, f, o, dt, mul);
    } else {
      // Before anything else: after someone jumped over, the first punch must go the right way.
      if ((f.onGround || f.leap) && !o.ko && o.x0 !== f.x) f.facing = o.x0 > f.x ? 1 : -1;
      if (input.down && f.onGround) {
        if (f.action !== 'block') f.blockTime = f.parryLock > 0 ? C.PARRY_WINDOW + 1 : 0;
        else f.blockTime += dt;
        f.action = 'block';
        brake(s, f, 10, dt);
      } else {
        if (f.action === 'block') f.parryLock = C.PARRY_LOCK;
        const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        const want = dir * d.speed * mul * f.mods.speed;
        if (f.leap && dir === f.leap) f.vx = dir * f.leapSpeed;
        else f.vx = s.grip ? f.vx + (want - f.vx) * Math.min(1, s.grip * dt) : want;
        if (input.jumpPressed && f.onGround) {
          f.vy = -d.jump; // slowed or not, a jump must clear the opponent
          const away = Math.abs(o.x0 - f.x);
          if (!o.ko && away < touching(f, o) + C.LEAP_RANGE) {
            // An arc whose top is right above the opponent, whoever they are.
            f.leap = o.x0 > f.x ? 1 : o.x0 < f.x ? -1 : f.facing;
            f.vy = -Math.max(d.jump, Math.sqrt(2 * C.GRAVITY * (o.def.box.h + C.LEAP_CLEAR)));
            f.leapSpeed = Math.max(C.LEAP_SPEED, (away * C.GRAVITY) / -f.vy);
          }
          f.onGround = false;
          f.dodge = C.DODGE_WINDOW;
          s.events.push({ type: 'jump', owner: f.side });
        }
        f.action = !f.onGround ? 'jump' : dir !== 0 ? 'walk' : 'idle';
        if (input.attackPressed && (f.onGround || !f.airDone)) startAttack(s, f);
        else if (input.specialPressed && f.specialCd <= 0 && (f.onGround || d.special.kind !== 'dig')) startSpecial(s, f);
      }
    }

    // Burn: damage over time, only while the round is live.
    if (f.burn > 0 && !f.ko && s.phase === 'fight') {
      f.burn = Math.max(0, f.burn - dt);
      f.burnTick += dt;
      if (f.burnTick >= C.BURN_TICK) {
        f.burnTick -= C.BURN_TICK;
        f.hp = Math.max(0, f.hp - C.BURN_DPS * C.BURN_TICK * f.mods.taken);
        s.events.push({ type: 'burn', target: f.side, x: f.x, y: f.y - d.box.h * 0.7 });
        if (f.hp <= 0) knockOut(s, f, -f.facing);
      }
    }

    // Physics.
    f.vy += C.GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y >= C.GROUND) {
      if (!f.onGround && f.vy > 0) s.events.push({ type: 'land', owner: f.side });
      f.y = C.GROUND;
      f.vy = 0;
      f.onGround = true;
      f.leap = 0;
      f.dodge = 0;
      f.airDone = false;
      if (f.action === 'jump') f.action = 'idle';
    } else {
      f.onGround = false;
    }
    clampToArena(f);
  }

  // How close two bodies can stand.
  const touching = (a, b) => ((a.def.box.w + b.def.box.w) / 2) * 0.86;

  // Bodies may not overlap; push both apart, then fix anyone shoved into a wall.
  function separate(a, b) {
    if (a.ko || b.ko || under(a) || under(b)) return;
    const minD = touching(a, b);
    const tall = Math.min(a.def.box.h, b.def.box.h) * 0.6; // higher than this: passing over
    for (let pass = 0; pass < 2; pass++) {
      const dx = b.x - a.x;
      if (Math.abs(dx) >= minD || Math.abs(a.y - b.y) >= tall) return;
      // Coming down on top of someone (in the corner, for example): count as past them.
      const over = Math.abs(dx) < minD * 0.5 ? (a.leap && a.vy > 0 ? -a.leap : b.leap && b.vy > 0 ? b.leap : 0) : 0;
      const sign = over || (dx > 0 ? 1 : dx < 0 ? -1 : a.side === 0 ? 1 : -1);
      const push = (minD - Math.abs(dx)) / 2;
      a.x -= sign * push;
      b.x += sign * push;
      clampToArena(a);
      clampToArena(b);
    }
  }

  // A puddle catches feet on the floor, not the width of the body: even the slow ones can jump it.
  function touches(p, f) {
    if (p.kind !== 'puddle') return circleHitsBox(p, hurtbox(f));
    return !under(f) && f.y > C.GROUND - 8 && Math.abs(f.x - p.x) < f.def.box.w * 0.3 + p.r;
  }

  function updateProjectiles(s, dt) {
    for (const p of s.projectiles) {
      if (p.g) p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.g && p.y >= C.GROUND - p.r) {
        // Splashed on the floor: a puddle to jump over, or not to step in.
        Object.assign(p, { kind: 'puddle', y: C.GROUND, vx: 0, vy: 0, g: 0, r: p.puddle, life: p.stay });
        s.events.push({ type: 'splash', x: p.x, y: p.y });
      }
      const target = s.fighters[1 - p.owner];
      if (!p.dead && !target.ko && touches(p, target)) {
        applyHit(s, s.fighters[p.owner], target, p.hit, p.x - (p.dir || Math.sign(p.vx)) * 100);
        p.dead = true;
      }
      if (p.life <= 0 || p.x < -60 || p.x > C.W + 60) p.dead = true;
    }
    // Opposing shots cancel each other out.
    for (const a of s.projectiles) {
      for (const b of s.projectiles) {
        if (a === b || a.dead || b.dead || a.owner === b.owner) continue;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= (a.r + b.r) ** 2) {
          a.dead = b.dead = true;
          s.events.push({ type: 'clash', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
    s.projectiles = s.projectiles.filter((p) => !p.dead);
  }

  function pinHits(s, f, pin) {
    const r = s.pinRule;
    // Forgiving: only the middle of the body counts, and the feet just have to clear most of it.
    if (f.ko || under(f) || Math.abs(f.x - pin.x) > f.def.box.w * 0.3 + r.r || f.y < C.GROUND - r.r * 1.7) return;
    pin.done[f.side] = true;
    const dmg = r.dmg * f.mods.taken;
    const x = pin.x;
    const y = C.GROUND - r.r;
    if (f.action === 'block' && f.facing === -pin.dir) {
      f.hp = Math.max(0, f.hp - dmg * C.BLOCK_FACTOR);
      f.vx = pin.dir * 160;
      s.events.push({ type: 'block', target: f.side, x, y });
    } else {
      f.hp = Math.max(0, f.hp - dmg);
      Object.assign(f, { hitstun: C.HITSTUN, action: 'hurt', actionTime: 0, chain: 0, combo: 0, leap: 0, dodge: 0, flash: 0.14, vx: pin.dir * 260, vy: -260, onGround: false });
      s.hitstop = C.HITSTOP;
      s.events.push({ type: 'hit', target: f.side, dmg, x, y, color: '#D9A15B', kind: 'pin', combo: 1, counter: false });
    }
    if (f.hp <= 0) knockOut(s, f, pin.dir);
  }

  function updatePin(s, dt) {
    const r = s.pinRule;
    if (!r || s.phase !== 'fight') return;
    if (!s.pin) {
      s.pinIn -= dt;
      if (s.pinIn > 0) return;
      const dir = s.pinDir;
      s.pinDir = -dir;
      s.pinIn = r.every;
      s.pin = { x: dir > 0 ? r.r : C.W - r.r, dir, warn: r.warn, done: [false, false] };
      s.events.push({ type: 'pinWarn', dir });
      return;
    }
    const pin = s.pin;
    if (pin.warn > 0) {
      pin.warn -= dt; // it waits at the edge, so everyone can see it coming
      if (pin.warn <= 0) s.events.push({ type: 'pinRoll', dir: pin.dir });
      return;
    }
    pin.x += pin.dir * r.speed * dt;
    for (const f of s.fighters) if (!pin.done[f.side]) pinHits(s, f, pin);
    if (pin.x < -r.r * 3 || pin.x > C.W + r.r * 3) s.pin = null;
  }

  function updateLemon(s, dt) {
    const r = s.lemonRule;
    if (!r || s.phase !== 'fight') return;
    if (!s.lemon) {
      s.lemonIn -= dt;
      if (s.lemonIn > 0) return;
      const spot = r.spots[s.lemonNext++ % r.spots.length];
      // Every other round is mirrored, so neither side gets the near one first each time.
      const x = s.round % 2 ? spot : C.W - spot;
      s.lemonIn = r.every;
      s.lemon = { x, y: -r.r, warn: r.warn, stay: r.stay };
      s.events.push({ type: 'lemonWarn', x });
      return;
    }
    const l = s.lemon;
    if (l.warn > 0) {
      l.warn -= dt; // only its mark on the ground, so both can run there
      return;
    }
    const floor = C.GROUND - r.r;
    if (l.y < floor) {
      l.y = Math.min(floor, l.y + r.speed * dt);
      if (l.y === floor) s.events.push({ type: 'lemonLand', x: l.x, y: l.y });
    } else l.stay -= dt;
    // Getting hit into it does not count. Both at once: the one who needs it more, then the nearer one.
    const ball = { x: l.x, y: l.y, r: r.r };
    const takers = s.fighters.filter((f) => !f.ko && f.hitstun <= 0 && circleHitsBox(ball, hurtbox(f)));
    if (takers.length) {
      const [a, b] = takers;
      const need = b ? b.hp / b.maxHp - a.hp / a.maxHp || Math.abs(b.x - l.x) - Math.abs(a.x - l.x) || (s.round % 2) - 0.5 : 1;
      const f = need < 0 ? b : a;
      const heal = Math.min(r.heal, f.maxHp - f.hp);
      f.hp += heal;
      f.specialCd = 0;
      s.events.push({ type: 'lemonTake', target: f.side, heal, x: l.x, y: l.y });
      s.lemon = null;
    } else if (l.stay <= 0) s.lemon = null;
  }

  function endRound(s, winner, reason) {
    s.phase = 'roundEnd';
    s.phaseTime = C.ROUND_END_TIME;
    s.roundWinner = winner;
    s.roundReason = reason;
    if (winner !== null) s.scores[winner]++;
    if (winner !== null && s.scores[winner] >= s.winsNeeded) s.matchWinner = winner;
    else if (s.round >= s.maxRounds) {
      s.matchWinner = s.scores[0] === s.scores[1] ? 'draw' : s.scores[0] > s.scores[1] ? 0 : 1;
    }
    s.events.push({ type: 'roundEnd', winner, reason });
  }

  function startRound(s) {
    s.round++;
    s.fighters = s.fighters.map((f) => makeFighter(f.id, f.side, s.mods[f.side]));
    s.projectiles = [];
    s.pin = null;
    if (s.pinRule) s.pinIn = s.pinRule.first;
    s.lemon = null;
    s.lemonNext = 0;
    if (s.lemonRule) s.lemonIn = s.lemonRule.first;
    s.phase = 'intro';
    s.phaseTime = C.INTRO_TIME;
    s.roundTime = C.ROUND_TIME;
    s.roundWinner = null;
    s.roundReason = null;
    s.events.push({ type: 'roundStart', round: s.round });
  }

  // inputs: [p1Input, p2Input]. Returns this step's events.
  function step(s, inputs, dt) {
    s.events = [];
    for (const f of s.fighters) f.x0 = f.x;
    if (s.phase === 'matchEnd') {
      for (const f of s.fighters) updateFighter(s, f, s.fighters[1 - f.side], NO_INPUT, dt);
      return s.events;
    }
    if (s.hitstop > 0) {
      s.hitstop = Math.max(0, s.hitstop - dt);
      return s.events;
    }
    s.time += dt;

    if (s.phase === 'intro') {
      s.phaseTime -= dt;
      if (s.phaseTime <= 0) {
        s.phase = 'fight';
        s.events.push({ type: 'fight', round: s.round });
      }
    }

    const [a, b] = s.fighters;
    updateFighter(s, a, b, inputs[0] || NO_INPUT, dt);
    updateFighter(s, b, a, inputs[1] || NO_INPUT, dt);
    landStrikes(s);
    separate(a, b);
    updateProjectiles(s, dt);
    updatePin(s, dt);
    updateLemon(s, dt);

    if (s.phase === 'fight') {
      s.roundTime = Math.max(0, s.roundTime - dt);
      const down0 = a.hp <= 0;
      const down1 = b.hp <= 0;
      if (down0 || down1) {
        endRound(s, down0 && down1 ? null : down0 ? 1 : 0, 'ko');
      } else if (s.roundTime <= 0) {
        const r0 = a.hp / a.maxHp;
        const r1 = b.hp / b.maxHp;
        endRound(s, Math.abs(r0 - r1) < 1e-9 ? null : r0 > r1 ? 0 : 1, 'time');
      }
    } else if (s.phase === 'roundEnd') {
      s.phaseTime -= dt;
      if (s.phaseTime <= 0) {
        if (s.matchWinner !== null) {
          s.phase = 'matchEnd';
          s.events.push({ type: 'matchEnd', winner: s.matchWinner });
        } else {
          startRound(s);
        }
      }
    }
    return s.events;
  }

  SW.engine = { C, ARENAS, WORLDS, NO_INPUT, NO_MODS, createMatch, step, under, hurtbox, strikebox, airbox, blow, overlaps, lookup };
})((globalThis.SW = globalThis.SW || {}));
