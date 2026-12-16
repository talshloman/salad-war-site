// The daily challenge: one short quest a day, the same for everyone. The date
// alone decides the fighter, the boss and every offer, so no server is needed.
// Scores stay on this device. Pure: no DOM, no clock (the caller passes a Date).
(function (SW) {
  'use strict';

  const FIGHTS = 3;
  const LEVEL = 'normal';
  // Most points: three clean wins with full health, then the boss for double.
  const WIN = 100;
  const HEALTH = 100;
  const CLEAN = 50;
  const BOSS = 2;
  const MAX_SCORE = (WIN + HEALTH + CLEAN) * (FIGHTS + BOSS);

  // The player's own calendar day, as 2026-12-16.
  function key(d) {
    const two = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }

  // Days since 1970, or null if this is not a real date.
  function dayNumber(date) {
    if (typeof date !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(date)) return null;
    const ms = Date.parse(date + 'T00:00:00Z');
    if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return null;
    return ms / 86400000;
  }

  // Fighters and bosses take turns, so neighbouring days always differ. The boss moves
  // one extra step after every round of fighters, so everyone gets to meet every boss.
  function plan(date) {
    const day = dayNumber(date);
    if (day === null) return null;
    let seed = 2166136261;
    for (const c of 'salad ' + date) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const bosses = Object.keys(SW.BOSSES);
    return {
      date,
      seed: seed >>> 0,
      level: LEVEL,
      fights: FIGHTS,
      fighter: SW.FIGHTER_IDS[day % SW.FIGHTER_IDS.length],
      boss: bosses[(day + Math.floor(day / SW.FIGHTER_IDS.length)) % bosses.length],
    };
  }

  // Points for one fight that was won. health: share left at the end, 0 to 1.
  function fightScore({ health, lostRounds, boss }) {
    const left = Math.max(0, Math.min(1, health));
    return (WIN + Math.round(left * HEALTH) + (lostRounds ? 0 : CLEAN)) * (boss ? BOSS : 1);
  }

  const fresh = (date) => ({ date, tries: 0, best: 0, wins: 0, run: null });

  // Keep the best try of the day. wins counts the boss too: FIGHTS + 1 is a full win.
  function record(day, run) {
    const wins = run.history.filter((h) => h.won).length;
    if (run.score > day.best || (run.score === day.best && wins > day.wins)) {
      day.best = run.score;
      day.wins = wins;
      return true;
    }
    return false;
  }

  // One mark per fight, the boss last: ✅✅✅👑, or ✅❌ for a loss in the second fight.
  function marks(wins) {
    if (wins > FIGHTS) return '✅'.repeat(FIGHTS) + '👑';
    return '✅'.repeat(wins) + '❌';
  }

  // Only well-formed data, so a damaged save cannot crash the game.
  function restore(obj) {
    if (!obj || typeof obj !== 'object' || !plan(obj.date)) return null;
    const num = (n, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : 0);
    const out = fresh(obj.date);
    out.tries = num(obj.tries, 9999);
    out.best = num(obj.best, MAX_SCORE);
    out.wins = num(obj.wins, FIGHTS + 1);
    const run = obj.run && SW.run ? SW.run.restore(obj.run) : null;
    if (run && run.daily === out.date) out.run = run;
    return out;
  }

  SW.daily = { FIGHTS, MAX_SCORE, key, plan, fightScore, fresh, record, marks, restore };
})((globalThis.SW = globalThis.SW || {}));
