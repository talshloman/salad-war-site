// The recipe book: every salad that beats a boss is checked against these
// rules, and each one it fits goes into the book. Pure: no DOM.
(function (SW) {
  'use strict';

  const THREE = 3; // this many of one seasoning makes it the point of the salad
  const times = (run, id) => run.seasonings.filter((s) => s === id).length;
  const half = (flavor) => (run, p) => p.shares[flavor] >= 0.5;

  const RECIPES = {
    house: { icon: '🥗', fits: () => true },
    sweet: { icon: '🍉', fits: half('sweet') },
    bitter: { icon: '🧅', fits: half('bitter') },
    fire: { icon: '🔥', fits: half('spicy') },
    umami: { icon: '🍅', fits: half('umami') },
    lemon: { icon: '🍋', fits: (run) => times(run, 'lemon') >= THREE },
    sea: { icon: '🧂', fits: (run) => times(run, 'salt') >= THREE },
    garlic: { icon: '🧄', fits: (run) => times(run, 'garlic') >= THREE },
    oil: { icon: '🫒', fits: (run) => times(run, 'oil') >= THREE },
    rainbow: { icon: '🌈', fits: (run, p) => SW.FLAVOR_IDS.every((f) => p.counts[f] > 0) },
    israeli: { icon: '🥒', fits: (run) => ['tomato', 'pickle', 'onion'].every((id) => run.bowl.includes(id)) },
    copy: { icon: '👯', fits: (run) => new Set(run.bowl).size === 1 },
    loved: { icon: '❤️', fits: (run) => SW.run.verdict(SW.run.bossMultiplier(run)) === 'love' },
    against: { icon: '🙈', fits: (run) => SW.run.verdict(SW.run.bossMultiplier(run)) === 'hate' },
    stars: { icon: '⭐', fits: (run) => run.boss === 'critic' },
  };
  const IDS = Object.keys(RECIPES);

  // Which recipes a served salad makes.
  function match(run) {
    const p = SW.run.saladProfile(run);
    return IDS.filter((id) => RECIPES[id].fits(run, p));
  }

  // Add a winning salad to the book. Returns the recipes that were not there before.
  function add(book, run) {
    const made = match(run);
    const news = made.filter((id) => !book[id]);
    for (const id of made) book[id] = (book[id] || 0) + 1;
    return news;
  }

  function restore(obj) {
    const book = {};
    if (!obj || typeof obj !== 'object') return book;
    for (const id of IDS) {
      const n = Object.hasOwn(obj, id) ? obj[id] : 0;
      if (Number.isInteger(n) && n > 0) book[id] = n;
    }
    return book;
  }

  SW.recipes = { RECIPES, IDS, match, add, restore };
})((globalThis.SW = globalThis.SW || {}));
