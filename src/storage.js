// Saved state on this device: settings, the run in progress, today's challenge,
// the recipe book, simple stats.
// One versioned object, so a future update can migrate old saves instead of
// breaking them. Works with any localStorage-like object (tests pass a fake).
(function (SW) {
  'use strict';

  const KEY = 'salad-war:save';
  const VERSION = 1;
  const LEVELS = ['easy', 'normal', 'hard'];
  const SPEEDS = [1, 0.75, 0.5]; // how fast the fight runs

  function defaults() {
    return {
      v: VERSION,
      settings: { lang: 'he', muted: false, level: 'normal', analytics: true, graphics: 'auto', slow3d: false, speed: 1 },
      run: null,
      daily: null,
      book: {},
      stats: { runsStarted: 0, runsWon: 0, runsLost: 0, fightsWon: 0, bestLevel: null },
    };
  }

  function count(n) {
    return Number.isInteger(n) && n >= 0 ? n : 0;
  }

  // Build a clean state from whatever was stored. Unknown or damaged parts
  // fall back to defaults; nothing here can throw on bad input.
  function migrate(raw, legacy) {
    const out = defaults();
    let data = null;
    try {
      data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch (e) {
      data = null;
    }
    if (!data || typeof data !== 'object' || data.v !== VERSION) {
      // Version 0: the first release kept two loose keys.
      if (legacy) {
        if (LEVELS.includes(legacy.level)) out.settings.level = legacy.level;
        if (legacy.muted === '1') out.settings.muted = true;
      }
      return out;
    }
    const s = data.settings || {};
    if (SW.i18n && SW.i18n.LANGS.includes(s.lang)) out.settings.lang = s.lang;
    if (typeof s.muted === 'boolean') out.settings.muted = s.muted;
    if (typeof s.analytics === 'boolean') out.settings.analytics = s.analytics;
    // '2d' used to be saved for everyone, also without a choice. Since 'auto' exists, slow3d is saved too.
    if (s.graphics === '3d' || (s.graphics === '2d' && typeof s.slow3d === 'boolean')) out.settings.graphics = s.graphics;
    if (typeof s.slow3d === 'boolean') out.settings.slow3d = s.slow3d;
    if (SPEEDS.includes(s.speed)) out.settings.speed = s.speed;
    if (LEVELS.includes(s.level)) out.settings.level = s.level;
    out.run = data.run && SW.run ? SW.run.restore(data.run) : null;
    out.daily = data.daily && SW.daily ? SW.daily.restore(data.daily) : null;
    if (SW.recipes) out.book = SW.recipes.restore(data.book);
    const st = data.stats || {};
    for (const k of ['runsStarted', 'runsWon', 'runsLost', 'fightsWon']) out.stats[k] = count(st[k]);
    if (LEVELS.includes(st.bestLevel)) out.stats.bestLevel = st.bestLevel;
    return out;
  }

  function safeGet(store, key) {
    try {
      return store ? store.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function load(store) {
    const legacy = { level: safeGet(store, 'salad-war:level'), muted: safeGet(store, 'salad-war:muted') };
    return migrate(safeGet(store, KEY), legacy);
  }

  function exists(store) {
    return safeGet(store, KEY) !== null;
  }

  function save(store, state) {
    try {
      if (store) store.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false; // private mode or full storage: the game keeps running
    }
  }

  function rankLevel(a, b) {
    if (!a) return b;
    return LEVELS.indexOf(b) > LEVELS.indexOf(a) ? b : a;
  }

  SW.storage = { KEY, VERSION, SPEEDS, defaults, migrate, load, exists, save, rankLevel };
})((globalThis.SW = globalThis.SW || {}));
