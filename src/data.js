// Fighter definitions. Art coordinates are in a 200x220 SVG box, taken from the
// character design canvas. Index 1 of `arms`/`legs` is the limb on the side the
// fighter faces (x > 100), so it is the "front" limb in a fight.
(function (SW) {
  'use strict';

  const FIGHTERS = {
    tomato: {
      id: 'tomato',
      flavor: 'umami',
      female: true,
      color: '#E5412D',
      chip: '#F7C9B8',
      hp: 100,
      speed: 240,
      jump: 960,
      box: { w: 108, h: 140 },
      punch: { dmg: 7, startup: 0.08, active: 0.1, recovery: 0.18, reach: 58, knock: 240 },
      special: { kind: 'juice', cd: 2.4, startup: 0.16, total: 0.45, dmg: 11, speed: 560, r: 14, knock: 280 },
      stats: { hp: 3, speed: 3, power: 3 },
      baseY: 213,
      bodyCy: 120,
      bodyHalfW: 68,
      limbW: 8,
      legs: [{ hip: [80, 172], foot: [74, 205] }, { hip: [120, 172], foot: [126, 205] }],
      arms: [{ sh: [38, 122], hand: [14, 98] }, { sh: [162, 122], hand: [186, 98] }],
      body:
        '<ellipse cx="100" cy="120" rx="68" ry="62" fill="#E5412D" stroke="#2B2118" stroke-width="5"/>' +
        '<ellipse cx="66" cy="92" rx="14" ry="8" fill="#F58A78"/>' +
        '<rect x="95" y="38" width="10" height="20" rx="4" fill="#2F7A3D" stroke="#2B2118" stroke-width="4"/>' +
        '<polygon points="100,72 84,52 79,68 58,62 76,80 100,72 124,80 142,62 121,68 116,52" fill="#3E9B4F" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="78" cy="114" r="11"/><circle cx="122" cy="114" r="11"/></g>' +
        '<circle cx="81" cy="116" r="5" fill="#2B2118"/><circle cx="119" cy="116" r="5" fill="#2B2118"/>' +
        '<g fill="none" stroke="#2B2118" stroke-width="5" stroke-linecap="round"><path d="M64 98l24 8M136 98l-24 8"/><path d="M84 142q16 12 32 0"/></g>',
    },
    chili: {
      id: 'chili',
      flavor: 'spicy',
      color: '#D9291C',
      chip: '#F9B4A8',
      hp: 90, // still the lowest; 80 was too little once combos came in
      speed: 310,
      jump: 1000,
      box: { w: 76, h: 150 },
      punch: { dmg: 6, startup: 0.06, active: 0.09, recovery: 0.13, reach: 56, knock: 200, chain: 4 }, // fast hands: a longer chain
      special: { kind: 'flame', cd: 3.5, startup: 0.1, active: 0.3, total: 0.55, dmg: 5, reach: 100, knock: 160, burn: 3 },
      stats: { hp: 1, speed: 5, power: 3 },
      baseY: 210,
      bodyCy: 120,
      bodyHalfW: 42,
      limbW: 8,
      legs: [],
      arms: [{ sh: [72, 112], hand: [44, 97] }, { sh: [136, 122], hand: [166, 112] }],
      body:
        '<path d="M68 62C80 40 130 40 140 70C150 110 130 170 82 204C74 210 66 202 74 194C98 168 96 140 80 115C66 95 60 78 68 62Z" fill="#D9291C" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
        '<path d="M122 62C132 84 128 120 112 150" fill="none" stroke="#F0705F" stroke-width="6" stroke-linecap="round"/>' +
        '<path d="M102 46c0-14 8-22 20-24" fill="none" stroke="#2B2118" stroke-width="13" stroke-linecap="round"/>' +
        '<path d="M102 46c0-14 8-22 20-24" fill="none" stroke="#2F7A3D" stroke-width="7" stroke-linecap="round"/>' +
        '<ellipse cx="104" cy="54" rx="28" ry="10" fill="#3E9B4F" stroke="#2B2118" stroke-width="4"/>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="94" cy="88" r="9"/><circle cx="120" cy="90" r="9"/></g>' +
        '<circle cx="96" cy="90" r="4" fill="#2B2118"/><circle cx="118" cy="92" r="4" fill="#2B2118"/>' +
        '<g fill="none" stroke="#2B2118" stroke-width="5" stroke-linecap="round"><path d="M82 74l18 8M134 76l-16 8"/><path d="M96 112q12 7 22-3"/></g>',
    },
    watermelon: {
      id: 'watermelon',
      flavor: 'sweet',
      color: '#2E8B47',
      chip: '#F8C4D0',
      hp: 110,
      speed: 175,
      jump: 930,
      box: { w: 124, h: 142 },
      // armor: a plain punch does not stop the wind-up. A slow punch needs it against a good opponent.
      punch: { dmg: 8, startup: 0.14, active: 0.11, recovery: 0.3, reach: 60, knock: 300, armor: true },
      special: { kind: 'roll', cd: 5, startup: 0.2, active: 0.6, total: 1, dmg: 9, speed: 640, knock: 460 },
      stats: { hp: 5, speed: 1, power: 5 },
      baseY: 216,
      bodyCy: 116,
      bodyHalfW: 78,
      limbW: 9,
      legs: [{ hip: [80, 190], foot: [74, 208] }, { hip: [120, 190], foot: [126, 208] }],
      arms: [{ sh: [26, 124], hand: [14, 156] }, { sh: [174, 124], hand: [186, 156] }],
      body:
        '<circle cx="100" cy="116" r="78" fill="#2E8B47" stroke="#2B2118" stroke-width="5"/>' +
        '<g fill="none" stroke="#1F6B35" stroke-width="10" stroke-linecap="round"><path d="M58 56q-16 60 0 120"/><path d="M100 44q-10 72 0 144"/><path d="M142 56q16 60 0 120"/></g>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="76" cy="106" r="12"/><circle cx="124" cy="106" r="12"/></g>' +
        '<circle cx="78" cy="110" r="5" fill="#2B2118"/><circle cx="122" cy="110" r="5" fill="#2B2118"/>' +
        '<g fill="#2E8B47" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"><path d="M64 106a12 12 0 0 1 24 0z"/><path d="M112 106a12 12 0 0 1 24 0z"/></g>' +
        '<g fill="none" stroke="#2B2118" stroke-width="6" stroke-linecap="round"><path d="M60 88h30M110 88h30"/></g>' +
        '<path d="M74 136q26 26 52 0z" fill="#F0566A" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
        '<g fill="#2B2118"><circle cx="91" cy="142" r="2.5"/><circle cx="100" cy="145" r="2.5"/><circle cx="109" cy="142" r="2.5"/></g>',
    },
    onion: {
      id: 'onion',
      flavor: 'bitter',
      color: '#B4578F',
      chip: '#E6C3DA',
      hp: 100,
      speed: 245,
      jump: 960,
      box: { w: 100, h: 150 },
      punch: { dmg: 7, startup: 0.08, active: 0.1, recovery: 0.18, reach: 56, knock: 240 },
      special: { kind: 'tears', cd: 3, startup: 0.16, total: 0.4, dmg: 8, speed: 430, r: 12, knock: 120, slow: 3 },
      stats: { hp: 3, speed: 3, power: 2 },
      baseY: 216,
      bodyCy: 136,
      bodyHalfW: 60,
      limbW: 8,
      legs: [{ hip: [82, 192], foot: [76, 208] }, { hip: [118, 192], foot: [124, 208] }],
      arms: [{ sh: [44, 142], hand: [19, 165] }, { sh: [156, 142], hand: [178, 124] }],
      body:
        '<g fill="none" stroke-linecap="round"><path d="M100 52q-6-20-18-28M100 52q4-22 16-30" stroke="#2B2118" stroke-width="13"/><path d="M100 52q-6-20-18-28M100 52q4-22 16-30" stroke="#3E9B4F" stroke-width="7"/></g>' +
        '<path d="M100 48C108 70 160 86 160 136C160 176 130 198 100 198C70 198 40 176 40 136C40 86 92 70 100 48Z" fill="#B4578F" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
        '<g fill="none" stroke="#D896BF" stroke-width="5" stroke-linecap="round"><path d="M96 70C76 100 62 140 72 182"/><path d="M104 70C124 100 138 140 128 182"/></g>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><ellipse cx="80" cy="128" rx="11" ry="8"/><ellipse cx="120" cy="128" rx="11" ry="8"/></g>' +
        '<circle cx="85" cy="128" r="4.5" fill="#2B2118"/><circle cx="125" cy="128" r="4.5" fill="#2B2118"/>' +
        '<g fill="none" stroke="#2B2118" stroke-width="5" stroke-linecap="round"><path d="M68 112q12-9 24 0M108 112l24 4"/><path d="M88 154q14 8 26-5"/></g>',
    },
    carrot: {
      id: 'carrot',
      flavor: 'sweet',
      color: '#F08A24',
      chip: '#FBD9B0',
      hp: 95,
      speed: 270,
      jump: 980,
      box: { w: 82, h: 146 },
      punch: { dmg: 7, startup: 0.065, active: 0.1, recovery: 0.15, reach: 57, knock: 220 },
      // Under the ground nothing can touch it. It stops moving a moment (lock) before it
      // comes up, and the leaves show where: time to walk away, jump or block.
      special: { kind: 'dig', cd: 4, startup: 0.22, active: 0.75, lock: 0.26, strike: 0.14, total: 1.22, dmg: 12, speed: 620, reach: 48, knock: 420 },
      stats: { hp: 2, speed: 4, power: 3 },
      baseY: 213,
      bodyTop: 54, // what stays above this is leaves
      bodyCy: 112,
      bodyHalfW: 46,
      limbW: 8,
      legs: [{ hip: [88, 166], foot: [80, 205] }, { hip: [112, 166], foot: [120, 205] }],
      arms: [{ sh: [58, 112], hand: [34, 92] }, { sh: [142, 112], hand: [167, 96] }],
      body:
        '<g stroke="#2B2118" stroke-width="4" stroke-linejoin="round"><path d="M96 62C70 50 62 34 66 18C84 22 96 38 100 60Z" fill="#3E9B4F"/><path d="M104 62C130 50 138 34 134 18C116 22 104 38 100 60Z" fill="#3E9B4F"/><path d="M100 64C86 42 88 22 100 8C112 22 114 42 100 64Z" fill="#57B866"/></g>' +
        '<path d="M54 84C54 60 76 54 100 54C124 54 146 60 146 84C146 122 124 168 108 190C104 196 96 196 92 190C76 168 54 122 54 84Z" fill="#F08A24" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
        '<path d="M66 78q2-10 14-13" fill="none" stroke="#FFC078" stroke-width="7" stroke-linecap="round"/>' +
        '<g fill="none" stroke="#C4650F" stroke-width="4" stroke-linecap="round"><path d="M62 124q8 4 16 2M136 132q-8 4-16 2M80 156q7 4 14 2M116 170q-6 3-11 1"/></g>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="82" cy="94" r="10"/><circle cx="118" cy="94" r="10"/></g>' +
        '<circle cx="85" cy="96" r="4.5" fill="#2B2118"/><circle cx="121" cy="96" r="4.5" fill="#2B2118"/>' +
        '<g fill="none" stroke="#2B2118" stroke-width="5" stroke-linecap="round"><path d="M70 78l20 7M132 78l-20 7"/></g>' +
        '<path d="M84 116q16 12 32 0z" fill="#7A2E2E" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/><path d="M94 117v7h12v-7z" fill="#FFFFFF" stroke="#2B2118" stroke-width="3"/>',
    },
    pickle: {
      id: 'pickle',
      flavor: 'sour',
      color: '#7FA63B',
      chip: '#DDE9A8',
      hp: 100,
      speed: 225,
      jump: 950,
      box: { w: 88, h: 148 },
      punch: { dmg: 7, startup: 0.083, active: 0.1, recovery: 0.175, reach: 60, knock: 250 },
      // A splash in an arc. What misses stays on the floor as a puddle (stay). sour: seconds
      // added to the wait for the opponent's special.
      special: { kind: 'brine', cd: 3.6, startup: 0.18, total: 0.45, dmg: 8, speed: 450, up: 430, g: 1600, r: 13, stay: 4, puddle: 20, knock: 140, sour: 1.5 },
      stats: { hp: 3, speed: 2, power: 3 },
      baseY: 213,
      bodyCy: 116,
      bodyHalfW: 46,
      limbW: 8,
      legs: [{ hip: [84, 182], foot: [78, 205] }, { hip: [116, 182], foot: [122, 205] }],
      arms: [{ sh: [57, 124], hand: [32, 146] }, { sh: [143, 124], hand: [168, 106] }],
      body:
        '<path d="M54 92C54 60 72 44 100 44C128 44 146 60 146 92V142C146 174 128 192 100 192C72 192 54 174 54 142Z" fill="#7FA63B" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
        '<path d="M66 84V130" fill="none" stroke="#A9CB62" stroke-width="8" stroke-linecap="round"/>' +
        '<g fill="#5B7F24"><ellipse cx="82" cy="158" rx="6" ry="4.5"/><ellipse cx="112" cy="172" rx="6" ry="4.5"/><ellipse cx="130" cy="150" rx="5" ry="4"/><ellipse cx="134" cy="124" rx="4.5" ry="4"/><ellipse cx="74" cy="142" rx="4.5" ry="3.5"/><ellipse cx="102" cy="78" rx="4.5" ry="3.5"/></g>' +
        '<g stroke="#2B2118" stroke-width="4" stroke-linejoin="round"><rect x="60" y="34" width="80" height="24" rx="6" fill="#E5412D"/><rect x="66" y="24" width="68" height="13" rx="6" fill="#F0705F"/></g>' +
        '<path d="M76 40v12M92 40v12M108 40v12M124 40v12" stroke="#A82A1A" stroke-width="4" stroke-linecap="round"/>' +
        '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="82" cy="102" r="11"/><circle cx="120" cy="102" r="11"/></g>' +
        '<circle cx="85" cy="105" r="5" fill="#2B2118"/><circle cx="123" cy="105" r="5" fill="#2B2118"/>' +
        '<g fill="none" stroke="#2B2118" stroke-width="5" stroke-linecap="round"><path d="M70 86l20 3M132 84l-20 5"/><path d="M86 132q5-7 10 0t10 0t10 0"/></g>',
    },
  };

  // The five tastes a salad can have. Colours are for chips and the bowl.
  const FLAVORS = {
    sweet: { color: '#F8C4D0' },
    sour: { color: '#F7E58A' },
    bitter: { color: '#E6C3DA' },
    spicy: { color: '#F9B4A8' },
    umami: { color: '#F7C9B8' },
  };

  // Picked between fights in a run. mods feed the engine; flavor joins the salad.
  const SEASONINGS = {
    oil: { mods: { hp: 1.2 }, flavor: null, icon: '🫒' },
    lemon: { mods: { dmg: 1.15 }, flavor: 'sour', icon: '🍋' },
    salt: { mods: { cd: 0.8 }, flavor: null, icon: '🧂', salt: true },
    pepper: { mods: { speed: 1.1 }, flavor: 'spicy', icon: '🌶' },
    garlic: { mods: { taken: 0.85 }, flavor: 'umami', icon: '🧄' },
  };

  // Bosses: the person who eats the salad. Same fighter shape as the roster,
  // plus taste rules: likes (per flavor share), balance (rewards variety),
  // saltBonus (grandma: "it needs salt").
  function bossBody(skin, extras) {
    return (
      '<path d="M60 168 L100 206 L140 168 Z" fill="#FFFFFF" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M70 177 L130 177" stroke="#E5412D" stroke-width="5"/>' +
      `<ellipse cx="100" cy="116" rx="66" ry="68" fill="${skin}" stroke="#2B2118" stroke-width="5"/>` +
      (extras.under || '') +
      '<g fill="#FFFFFF" stroke="#2B2118" stroke-width="4"><circle cx="78" cy="112" r="11"/><circle cx="122" cy="112" r="11"/></g>' +
      '<circle cx="80" cy="114" r="5" fill="#2B2118"/><circle cx="120" cy="114" r="5" fill="#2B2118"/>' +
      '<path d="M78 146q22 24 44 0z" fill="#7A2E2E" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/>' +
      '<ellipse cx="108" cy="153" rx="10" ry="6" fill="#F0566A"/>' +
      (extras.over || '')
    );
  }

  // Bosses are people: drawn 25% bigger than the veggies, hit box to match.
  const BOSS_BASE = {
    scale: 1.25,
    box: { w: 155, h: 206 },
    baseY: 213,
    bodyCy: 116,
    bodyHalfW: 66,
    limbW: 8,
    weapon: 'fork',
    legs: [{ hip: [82, 182], foot: [76, 205] }, { hip: [118, 182], foot: [124, 205] }],
    arms: [{ sh: [36, 130], hand: [16, 150] }, { sh: [164, 130], hand: [186, 112] }],
  };

  const BOSSES = {
    kid: {
      ...BOSS_BASE,
      id: 'kid',
      level: 'easy',
      color: '#3B82C4',
      chip: '#CFE3F5',
      hp: 150,
      speed: 230,
      jump: 940,
      punch: { dmg: 8, startup: 0.14, active: 0.12, recovery: 0.24, reach: 78, knock: 260 },
      special: { kind: 'wave', cd: 4, startup: 0.25, total: 0.6, dmg: 10, speed: 360, r: 16, knock: 260 },
      stats: { hp: 3, speed: 3, power: 2 },
      likes: { sweet: 1, umami: 0.3, sour: -0.2, spicy: -0.4, bitter: -0.7 },
      body: bossBody('#F6C9A0', {
        under: '<g fill="#C9744A"><circle cx="66" cy="132" r="3"/><circle cx="74" cy="138" r="3"/><circle cx="126" cy="138" r="3"/><circle cx="134" cy="132" r="3"/></g>',
        over:
          '<path d="M38 92q62-80 124 0z" fill="#3B82C4" stroke="#2B2118" stroke-width="5" stroke-linejoin="round"/>' +
          '<path d="M150 88q26-2 38 10l-44 4z" fill="#3B82C4" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/>' +
          '<circle cx="100" cy="40" r="7" fill="#F2C94C" stroke="#2B2118" stroke-width="4"/>' +
          '<path d="M64 96l20 6M136 96l-20 6" stroke="#2B2118" stroke-width="5" stroke-linecap="round"/>',
      }),
    },
    grandma: {
      ...BOSS_BASE,
      id: 'grandma',
      female: true,
      level: 'normal',
      color: '#9C6ADE',
      chip: '#E4D6F7',
      hp: 140,
      speed: 205,
      jump: 930,
      punch: { dmg: 8, startup: 0.15, active: 0.12, recovery: 0.28, reach: 78, knock: 280 },
      special: { kind: 'wave', cd: 4, startup: 0.25, total: 0.6, dmg: 10, speed: 380, r: 17, knock: 280 },
      stats: { hp: 4, speed: 2, power: 3 },
      likes: { umami: 0.8, sweet: 0.3, bitter: 0.2, sour: 0.1, spicy: -0.5 },
      saltBonus: 0.35,
      body: bossBody('#F3D2B8', {
        under:
          '<path d="M40 104q4-64 60-64q56 0 60 64q-14-30-60-30q-46 0-60 30z" fill="#D9D9D9" stroke="#2B2118" stroke-width="4" stroke-linejoin="round"/>' +
          '<circle cx="100" cy="34" r="20" fill="#D9D9D9" stroke="#2B2118" stroke-width="4"/>' +
          '<g fill="#F4A6A6"><circle cx="64" cy="134" r="9"/><circle cx="136" cy="134" r="9"/></g>',
        over:
          '<g fill="none" stroke="#2B2118" stroke-width="4"><circle cx="78" cy="112" r="16"/><circle cx="122" cy="112" r="16"/><path d="M94 112h12"/></g>',
      }),
    },
    critic: {
      ...BOSS_BASE,
      id: 'critic',
      level: 'hard',
      color: '#3A3A3A',
      chip: '#D6D6D6',
      hp: 165,
      speed: 225,
      jump: 950,
      punch: { dmg: 8, startup: 0.13, active: 0.12, recovery: 0.26, reach: 80, knock: 300 },
      special: { kind: 'wave', cd: 3.6, startup: 0.22, total: 0.55, dmg: 11, speed: 420, r: 17, knock: 300 },
      stats: { hp: 5, speed: 3, power: 4 },
      likes: {},
      balance: true,
      body: bossBody('#EFC6A4', {
        over:
          '<ellipse cx="94" cy="54" rx="62" ry="18" fill="#3A3A3A" stroke="#2B2118" stroke-width="5"/>' +
          '<path d="M94 36v-8" stroke="#2B2118" stroke-width="6" stroke-linecap="round"/>' +
          '<path d="M70 140q15-12 30-2q15-10 30 2q-14 8-30 2q-16 6-30-2z" fill="#3A3A3A" stroke="#2B2118" stroke-width="3" stroke-linejoin="round"/>' +
          '<circle cx="122" cy="112" r="15" fill="none" stroke="#C9A227" stroke-width="4"/>' +
          '<path d="M136 118q10 20 4 44" fill="none" stroke="#C9A227" stroke-width="3"/>' +
          '<path d="M64 92l22 6M114 94l24-10" stroke="#2B2118" stroke-width="5" stroke-linecap="round"/>',
      }),
    },
  };

  SW.FLAVORS = FLAVORS;
  SW.FLAVOR_IDS = Object.keys(FLAVORS);
  SW.SEASONINGS = SEASONINGS;
  SW.SEASONING_IDS = Object.keys(SEASONINGS);
  SW.BOSSES = BOSSES;
  SW.BOSS_FOR_LEVEL = { easy: 'kid', normal: 'grandma', hard: 'critic' };
  SW.FIGHTS_FOR_LEVEL = { easy: 3, normal: 5, hard: 7 };

  SW.INK = '#2B2118';
  SW.HAND = '#F2C94C';
  SW.FIGHTERS = FIGHTERS;
  SW.FIGHTER_IDS = Object.keys(FIGHTERS);
})((globalThis.SW = globalThis.SW || {}));
