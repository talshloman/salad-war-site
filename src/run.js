// A run ("מסע"): pick a fighter and a level, win 3/5/7 fights, then face the
// boss. Every beaten opponent is squashed into the bowl, and the salad decides
// how much damage you do to the boss. Pure and serialisable: no DOM, no time,
// all randomness from the run's own seed, so a saved run resumes exactly.
(function (SW) {
  'use strict';

  const VERSION = 1;
  const OPPONENT_CHOICES = 2;
  const SEASONING_CHOICES = 3;
  const PHASES = ['chooseOpponent', 'fight', 'chooseSeasoning', 'bossIntro', 'boss', 'won', 'lost'];

  function draw(run) {
    let t = (run.rng = (run.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function pickDistinct(run, pool, n) {
    const left = pool.slice();
    const out = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(draw(run) * left.length), 1)[0]);
    return out;
  }

  function expectPhase(run, phase) {
    if (run.phase !== phase) throw new Error(`Run is in phase "${run.phase}", not "${phase}"`);
  }

  function offerOpponents(run) {
    const pool = SW.FIGHTER_IDS.filter((id) => id !== run.fighter);
    run.offer = pickDistinct(run, pool, OPPONENT_CHOICES);
    run.phase = 'chooseOpponent';
  }

  function offerSeasonings(run) {
    run.offer = pickDistinct(run, SW.SEASONING_IDS, SEASONING_CHOICES);
    run.phase = 'chooseSeasoning';
  }

  function createRun(opts) {
    // daily: a date. That day decides everything else (daily.js).
    const day = opts.daily ? SW.daily.plan(opts.daily) : null;
    if (opts.daily && !day) throw new Error('Not a date: ' + opts.daily);
    const { fighter, level } = day || opts;
    if (!SW.FIGHTERS[fighter]) throw new Error('Unknown fighter: ' + fighter);
    if (!SW.FIGHTS_FOR_LEVEL[level]) throw new Error('Unknown level: ' + level);
    const seed = (day ? day.seed : opts.seed === undefined ? Date.now() : opts.seed) >>> 0;
    const run = {
      v: VERSION,
      seed,
      rng: seed || 1,
      fighter,
      level,
      fightsTotal: day ? day.fights : SW.FIGHTS_FOR_LEVEL[level],
      fightsWon: 0,
      bowl: [],
      seasonings: [],
      boss: day ? day.boss : SW.BOSS_FOR_LEVEL[level],
      phase: 'chooseOpponent',
      offer: [],
      current: null,
      history: [],
    };
    if (day) Object.assign(run, { daily: day.date, score: 0 });
    offerOpponents(run);
    return run;
  }

  function chooseOpponent(run, id) {
    expectPhase(run, 'chooseOpponent');
    if (!run.offer.includes(id)) throw new Error('Not on offer: ' + id);
    run.current = id;
    run.offer = [];
    run.phase = 'fight';
  }

  function fightWon(run) {
    expectPhase(run, 'fight');
    run.fightsWon++;
    run.bowl.push(run.current);
    run.history.push({ opponent: run.current, won: true });
    run.current = null;
    offerSeasonings(run);
  }

  function fightLost(run) {
    expectPhase(run, 'fight');
    run.history.push({ opponent: run.current, won: false });
    run.phase = 'lost';
  }

  function chooseSeasoning(run, id) {
    expectPhase(run, 'chooseSeasoning');
    if (!run.offer.includes(id)) throw new Error('Not on offer: ' + id);
    run.seasonings.push(id);
    run.offer = [];
    if (run.fightsWon >= run.fightsTotal) run.phase = 'bossIntro';
    else offerOpponents(run);
  }

  function startBoss(run) {
    expectPhase(run, 'bossIntro');
    run.current = run.boss;
    run.phase = 'boss';
  }

  function bossWon(run) {
    expectPhase(run, 'boss');
    run.history.push({ opponent: run.boss, won: true });
    run.phase = 'won';
  }

  function bossLost(run) {
    expectPhase(run, 'boss');
    run.history.push({ opponent: run.boss, won: false });
    run.phase = 'lost';
  }

  // Opponents get tougher as the run goes on.
  function aiLevel(run) {
    const i = run.fightsWon;
    if (run.phase === 'boss' || run.phase === 'bossIntro') return run.level;
    if (run.level === 'easy') return 'easy';
    if (run.level === 'normal') return i < 2 ? 'easy' : 'normal';
    return i < 2 ? 'normal' : 'hard';
  }

  // Where the next fight happens: the quest travels garden -> field -> desert,
  // and the boss is served back in the garden, at the salad bowl.
  function arena(run) {
    if (run.phase === 'boss' || run.phase === 'bossIntro') return 'garden';
    const stage = Math.floor((Math.min(run.fightsWon, run.fightsTotal - 1) * 3) / run.fightsTotal);
    return SW.engine.ARENAS[stage];
  }

  // The salad: flavour counts from squashed opponents and flavoured seasonings.
  function saladProfile(run) {
    const counts = Object.fromEntries(SW.FLAVOR_IDS.map((f) => [f, 0]));
    for (const id of run.bowl) counts[SW.FIGHTERS[id].flavor]++;
    for (const id of run.seasonings) {
      const fl = SW.SEASONINGS[id].flavor;
      if (fl) counts[fl]++;
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const shares = Object.fromEntries(SW.FLAVOR_IDS.map((f) => [f, total ? counts[f] / total : 0]));
    return { counts, total, shares };
  }

  // How much the boss likes the salad, as a damage multiplier (0.5 to 2).
  function bossMultiplier(run) {
    const boss = SW.BOSSES[run.boss];
    const p = saladProfile(run);
    let m = 1;
    if (p.total > 0) {
      if (boss.balance) {
        const distinct = SW.FLAVOR_IDS.filter((f) => p.counts[f] > 0).length;
        const maxShare = Math.max(...Object.values(p.shares));
        m = 0.6 + 0.35 * distinct - (maxShare > 0.5 ? 0.25 : 0);
      } else {
        for (const f of SW.FLAVOR_IDS) m += (boss.likes[f] || 0) * p.shares[f];
      }
    }
    if (boss.saltBonus && run.seasonings.some((id) => SW.SEASONINGS[id].salt)) m += boss.saltBonus;
    return Math.round(Math.max(0.5, Math.min(2, m)) * 100) / 100;
  }

  // One word for the boss's opinion, used for the line he says.
  function verdict(mult) {
    if (mult < 0.8) return 'hate';
    if (mult < 1.2) return 'meh';
    if (mult < 1.6) return 'good';
    return 'love';
  }

  // Engine modifiers for the player: seasonings stack, the salad counts only vs the boss.
  function playerMods(run) {
    const m = { ...SW.engine.NO_MODS };
    for (const id of run.seasonings) {
      const s = SW.SEASONINGS[id].mods;
      for (const k of Object.keys(s)) m[k] *= s[k];
    }
    if (run.phase === 'boss' || run.phase === 'bossIntro') m.dmg *= bossMultiplier(run);
    return m;
  }

  // Accepts only a well-formed run, so a damaged save cannot crash the game.
  function restore(obj) {
    try {
      if (!obj || obj.v !== VERSION) return null;
      const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
      if (!own(SW.FIGHTERS, obj.fighter) || !own(SW.FIGHTS_FOR_LEVEL, obj.level)) return null;
      if (!PHASES.includes(obj.phase)) return null;
      if (!Array.isArray(obj.bowl) || obj.bowl.length > 10 || !obj.bowl.every((id) => own(SW.FIGHTERS, id))) return null;
      if (!Array.isArray(obj.seasonings) || obj.seasonings.length > 10 || !obj.seasonings.every((id) => own(SW.SEASONINGS, id))) return null;
      // Everything that can reach the page as HTML or text must be a known id.
      // (On github.io, other pages of the same account share this storage.)
      const known = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SW.FIGHTERS, id);
      const foe = (id) => known(id) || id === obj.boss;
      // offer holds opponents, or seasonings while choosing one.
      const offered = obj.phase === 'chooseSeasoning' ? (id) => own(SW.SEASONINGS, id) : known;
      if (!Array.isArray(obj.offer) || obj.offer.length > 5 || !obj.offer.every(offered)) return null;
      if (obj.current !== null && !foe(obj.current)) return null;
      if (!Array.isArray(obj.history) || obj.history.length > 50) return null;
      if (!obj.history.every((h) => h && foe(h.opponent) && typeof h.won === 'boolean')) return null;
      const day = obj.daily === undefined ? null : SW.daily.plan(obj.daily);
      if (obj.daily !== undefined && !(day && obj.fighter === day.fighter && obj.level === day.level && obj.seed === day.seed)) return null;
      if (day && !(Number.isInteger(obj.score) && obj.score >= 0 && obj.score <= SW.daily.MAX_SCORE)) return null;
      if (obj.fightsTotal !== (day ? day.fights : SW.FIGHTS_FOR_LEVEL[obj.level])) return null;
      if (!Number.isInteger(obj.seed) || !Number.isInteger(obj.rng)) return null;
      if (!Number.isInteger(obj.fightsWon) || obj.fightsWon < 0 || obj.fightsWon > obj.fightsTotal) return null;
      if (obj.boss !== (day ? day.boss : SW.BOSS_FOR_LEVEL[obj.level])) return null;
      const run = JSON.parse(JSON.stringify(obj));
      // A fight cannot be resumed mid-way: treat it as not started yet.
      if (run.phase === 'fight') {
        run.offer = [run.current];
        run.current = null;
        run.phase = 'chooseOpponent';
      } else if (run.phase === 'boss') {
        run.current = null;
        run.phase = 'bossIntro';
      }
      return run;
    } catch (e) {
      return null;
    }
  }

  SW.run = {
    VERSION,
    createRun,
    chooseOpponent,
    fightWon,
    fightLost,
    chooseSeasoning,
    startBoss,
    bossWon,
    bossLost,
    aiLevel,
    arena,
    saladProfile,
    bossMultiplier,
    verdict,
    playerMods,
    restore,
  };
})((globalThis.SW = globalThis.SW || {}));
