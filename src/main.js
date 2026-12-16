// Screens, the run, match flow and the game loop.
(function (SW) {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const t = SW.i18n.t;
  const R = SW.run;
  const DT = 1 / 60;

  let ls = null;
  try {
    ls = globalThis.localStorage;
  } catch (e) {
    ls = null; // storage blocked: play without saving
  }
  const state = SW.storage.load(ls);
  // First visit: use the language of the page (the site also has /en/). After that, the saved choice.
  if (!SW.storage.exists(ls) && SW.i18n.LANGS.includes(document.documentElement.lang)) state.settings.lang = document.documentElement.lang;
  const stats = SW.analytics.create({
    config: SW.config,
    protocol: () => location.protocol,
    enabled: () => state.settings.analytics,
    lang: () => SW.i18n.lang,
    screen: () => `${screen.width}x${screen.height}`,
    hostname: () => location.hostname || 'file',
  });
  const log = SW.logs.create(ls, null, stats.event);
  const persist = () => SW.storage.save(ls, state);

  const app = {
    mode: '1p', // '1p' | '2p' | 'run'
    level: state.settings.level,
    picks: [],
    match: null,
    matchOpts: null,
    cpu: null,
    paused: false,
    running: false,
    lastT: 0,
    acc: 0,
    state,
    log,
    daily: false, // the quest on screen is today's challenge, not the player's own
    news: [], // recipes the last salad added to the book
  };

  // The player's own quest and today's challenge are saved side by side.
  const current = () => (app.daily ? state.daily && state.daily.run : state.run);
  function setCurrent(run) {
    if (app.daily) state.daily.run = run;
    else state.run = run;
  }

  const screens = ['menu', 'select', 'run', 'daily', 'book', 'help', 'game'];
  let currentScreen = 'menu';

  function show(name) {
    currentScreen = name;
    for (const s of screens) $('#screen-' + s).hidden = s !== name;
    document.body.classList.toggle('in-game', name === 'game');
    SW.input.active = name === 'game';
    const first = $('#screen-' + name).querySelector('button:not([hidden]), [tabindex]');
    if (first && name !== 'game') first.focus({ preventScroll: true });
  }

  function announce(msg) {
    const el = $('#announcer');
    el.textContent = el.textContent === msg ? msg + '\u00A0' : msg; // the same words twice must be read twice
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const name = (id) => SW.i18n.name(id);
  const female = (id) => ({ female: SW.i18n.female(id) });

  // ---------- language and static text ----------
  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
    setMuted(SW.audio.isMuted(), true);
    setStats(state.settings.analytics, true);
    gfxLabel();
    speedLabel();
    document.querySelector('[data-action="lang"]').lang = SW.i18n.lang === 'he' ? 'en' : 'he'; // read it in its own language
    refreshMenu();
  }

  function setLang(l) {
    SW.i18n.setLang(l);
    state.settings.lang = SW.i18n.lang;
    persist();
    applyStatic();
    // Rebuild whatever dynamic screen is showing.
    if (currentScreen === 'select') {
      buildRoster();
      selectPrompt();
    } else if (currentScreen === 'run') renderRun();
    else if (currentScreen === 'daily') renderDaily();
    else if (currentScreen === 'book') buildBook();
    else if (currentScreen === 'help') buildHelp();
  }

  // ---------- menu ----------
  function buildMenu() {
    $('#menu-hero').innerHTML = SW.FIGHTER_IDS.map((id) => SW.art.portraitSvg(SW.FIGHTERS[id])).join('');
    const radio = document.querySelector(`input[name="level"][value="${app.level}"]`);
    if (radio) radio.checked = true;
    document.querySelectorAll('input[name="level"]').forEach((r) =>
      r.addEventListener('change', () => {
        app.level = r.value;
        state.settings.level = r.value;
        persist();
      }),
    );
    SW.audio.setMuted(state.settings.muted);
  }

  function refreshMenu() {
    const cont = $('#btn-continue');
    const r = state.run;
    const live = r && r.phase !== 'won' && r.phase !== 'lost';
    cont.hidden = !live;
    if (live) cont.textContent = `${t('menu.continue')} · ${name(r.fighter)} · ${t('run.progress', { n: Math.min(r.fightsWon + 1, r.fightsTotal), total: r.fightsTotal })}`;
    const day = today();
    $('#btn-daily').textContent = day.best ? t('menu.dailyBest', { n: day.best }) : t('daily.title');
    $('#btn-book').textContent = t('menu.book', bookCount());
    const rec = $('#menu-record');
    document.querySelector('[data-action="mode-2p"]').hidden = touchOnly(); // two players need a keyboard
    rec.hidden = !state.stats.runsWon;
    rec.textContent = t('menu.record', { n: state.stats.runsWon });
  }

  // 2D or 3D drawing ('auto' picks, see graphics.js). Three.js is loaded only for 3D; if it
  // cannot load (file://, no WebGL) the game stays in 2D. Never changes in the middle of a fight.
  let r3d = null;
  let lost3d = false; // the graphics chip gave up in this visit
  let asked = 0;
  let waiting = null; // what to draw with from the next fight on
  let watch = SW.graphics.speedWatch();

  async function load3d() {
    if (lost3d) return null;
    try {
      if (!globalThis.THREE) globalThis.THREE = await import(new URL('vendor/three/three.module.js', document.baseURI).href);
      if (!r3d && SW.render3d.available()) r3d = SW.render3d.create($('#game3d'), $('#game'), { onLost });
    } catch (e) {
      console.warn('3D unavailable, using 2D', e && e.message);
    }
    return r3d;
  }

  function drawWith(next) {
    waiting = null;
    renderer = next || SW.render.create($('#game'));
    $('#stage').classList.toggle('is-3d', !!renderer.is3d);
    gfxLabel();
  }

  let installer = null;
  let installWay = null; // 'prompt' | 'ios' | null: not possible, or done already

  function offerInstall(way) {
    const b = $('#btn-install');
    if (!way && document.activeElement === b) $('#screen-menu button:not([hidden])').focus();
    installWay = way;
    b.hidden = !way;
  }

  async function setGraphics(mode, quiet) {
    const me = ++asked;
    if (!quiet) {
      state.settings.graphics = mode;
      persist();
    }
    const want = mode === 'auto' ? SW.graphics.auto({ ...SW.graphics.device(), slow: state.settings.slow3d }) : mode;
    const next = want === '3d' ? await load3d() : null;
    if (me !== asked) return; // changed again while loading
    if (next && installer) installer.keep3d();
    if (!quiet) log.event('graphics_set', { mode, used: next ? '3d' : '2d' });
    if (currentScreen === 'game') waiting = { next };
    else drawWith(next);
  }

  // The 3D picture is gone for good: go on in 2D at once, even in a fight.
  function onLost() {
    lost3d = true;
    r3d = null;
    asked++;
    drawWith(null);
  }

  function watchSpeed(secs) {
    if (!renderer.is3d || app.paused || app.match.phase !== 'fight') return;
    const verdict = watch.frame(secs);
    if (verdict === 'lower') renderer.lower();
    else if (verdict === 'leave' && state.settings.graphics === 'auto') {
      state.settings.slow3d = true;
      persist();
      waiting = { next: null };
    }
  }

  function gfxLabel() {
    const on = $('#stage').classList.contains('is-3d');
    const b = document.querySelector('[data-action="gfx"]');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = t(on ? 'gfx.3d' : 'gfx.2d');
  }

  // Slower fights, for anyone who needs more time to react. Not sent to the
  // anonymous statistics: it can say something about a person's health.
  function nextSpeed() {
    const all = SW.storage.SPEEDS;
    state.settings.speed = all[(all.indexOf(state.settings.speed) + 1) % all.length];
    persist();
    speedLabel();
  }

  function speedLabel() {
    document.querySelector('[data-action="speed"]').textContent = t('speed.' + state.settings.speed * 100);
  }

  function setStats(on, quiet) {
    if (!quiet) {
      // Say it once on the way out, never after the player turned it off.
      if (!on) log.event('stats_off');
      state.settings.analytics = on;
      persist();
    }
    const b = document.querySelector('[data-action="stats"]');
    b.hidden = !stats.configured;
    b.setAttribute('aria-pressed', String(on));
    b.textContent = t(on ? 'stats.on' : 'stats.off');
    b.title = t('stats.aria'); // the explanation, read after the name
  }

  function setMuted(m, quiet) {
    SW.audio.setMuted(m);
    if (!quiet) {
      state.settings.muted = m;
      persist();
    }
    const b = document.querySelector('[data-action="mute"]');
    b.setAttribute('aria-pressed', String(m));
    b.textContent = t(m ? 'sound.off' : 'sound.on');
  }

  // ---------- fighter cards ----------
  function dots(n) {
    let s = '';
    for (let i = 1; i <= 5; i++) s += `<i class="${i <= n ? 'on' : ''}"></i>`;
    return `<span class="dots" aria-hidden="true">${s}</span>`;
  }

  // No aria-label: the card reads itself, so what is heard (and what voice
  // control listens for) is always what is on screen.
  function fighterCard(id, attr, extra) {
    const d = SW.FIGHTERS[id];
    const f = (k) => esc(SW.i18n.fighter(id, k));
    const stop = '<span class="sr-only">. </span>';
    const stat = (k) => `<span class="stat"><span>${t('stat.' + k)}</span><span class="sr-only"> ${t('card.of5', { n: d.stats[k] })}</span>${dots(d.stats[k])}</span>`;
    return `<button type="button" class="fighter" ${attr}>
      ${SW.art.portraitSvg(d)}
      <span class="name">${f('name')}</span>${stop}
      <span class="tag">${f('tagline')}</span>${stop}
      <span class="ability">${f('ability')}</span>${stop}
      <span class="taste" style="background:${d.chip}">${esc(extra || t('card.taste', { taste: t('flavor.' + d.flavor) }))}</span>${stop}
      <span class="stats">${['hp', 'speed', 'power'].map(stat).join(' ')}</span>
    </button>`;
  }

  // ---------- fighter select ----------
  function buildRoster() {
    $('#roster').innerHTML = SW.FIGHTER_IDS.map((id) => fighterCard(id, `data-pick="${id}"`)).join('');
  }

  function selectPrompt() {
    const i = app.picks.length;
    let title;
    let hint;
    if (app.mode === 'run') {
      title = 'select.pick';
      hint = 'select.hintRun';
    } else if (app.mode === '1p') {
      title = i === 0 ? 'select.pick' : 'select.pickCpu';
      hint = i === 0 ? 'select.hintMe' : 'select.hintCpu';
    } else {
      title = i === 0 ? 'select.p1' : 'select.p2';
      hint = i === 0 ? 'select.hintP1' : 'select.hintP2';
    }
    $('#select-title').textContent = t(title);
    $('#select-hint').textContent = t(hint);
    document.querySelectorAll('.fighter').forEach((b) => b.classList.toggle('is-taken', app.picks[0] === b.dataset.pick));
  }

  function openSelect(mode) {
    app.mode = mode;
    app.picks = [];
    buildRoster();
    selectPrompt();
    show('select');
  }

  function pick(id) {
    SW.audio.play('click');
    if (app.mode === 'run') {
      newRun(id);
      return;
    }
    app.picks.push(id);
    if (app.picks.length < 2) {
      selectPrompt();
      const first = document.querySelector('.fighter');
      if (first) first.focus();
      return;
    }
    startMatch({ p1: app.picks[0], p2: app.picks[1], ai: app.mode === '1p' ? app.level : null, arena: pickArena() });
  }

  // Quick fights get a random arena, not the same one twice in a row. Worlds need 3D;
  // the look-only arenas are 2D drawings, and in 3D they are all the garden.
  // ?worlds=fridge always picks that one.
  let lastArena = null;
  function pickArena() {
    const worlds = renderer.is3d && SW.feature('worlds') ? Object.keys(SW.engine.WORLDS) : [];
    const asked = new URLSearchParams(location.search).get('worlds');
    if (worlds.includes(asked)) return asked;
    const all = (worlds.length ? ['garden', ...worlds] : SW.engine.ARENAS).filter((a) => a !== lastArena);
    lastArena = all[Math.floor(Math.random() * all.length)];
    return lastArena;
  }

  // ---------- the run ----------
  function newRun(fighter) {
    const seed = Math.floor(Math.random() * 0xffffffff);
    app.daily = false;
    state.run = R.createRun({ fighter, level: app.level, seed });
    state.stats.runsStarted++;
    persist();
    log.event('run_start', { fighter, level: app.level });
    openRun();
  }

  function openRun() {
    app.mode = 'run';
    abandonArmed = false;
    renderRun();
    show('run');
  }

  // ---------- today's challenge ----------
  // Yesterday's result makes room for today's the first time anything asks.
  function today() {
    if (app.daily && (currentScreen === 'run' || currentScreen === 'game')) return state.daily; // past midnight: finish it first
    const date = SW.daily.key(new Date());
    if (!state.daily || state.daily.date !== date) state.daily = SW.daily.fresh(date);
    return state.daily;
  }

  const liveDaily = (day) => day.run && day.run.phase !== 'won' && day.run.phase !== 'lost';

  function renderDaily() {
    const day = today();
    const plan = SW.daily.plan(day.date);
    const side = (def, role) => `<div class="duel-side" style="background:${def.chip}">${SW.art.portraitSvg(def)}<span class="name">${esc(name(def.id))}</span><span class="role">${t(role)}</span></div>`;
    $('#daily-date').textContent = dateText(day.date);
    $('#daily-duel').innerHTML = side(SW.FIGHTERS[plan.fighter], 'daily.you') + side(SW.BOSSES[plan.boss], 'daily.boss');
    $('#daily-best').textContent = day.best ? `${t('daily.best', { n: day.best, max: SW.daily.MAX_SCORE })} ${SW.daily.marks(day.wins)}` : t('daily.noBest');
    $('#daily-play').textContent = t(liveDaily(day) ? 'common.continue' : day.tries ? 'daily.again' : 'daily.start');
    const share = $('#daily-share');
    share.hidden = !day.best;
    share.textContent = t('daily.share');
  }

  // 16.12.2026 in Hebrew, 16 December 2026 in English.
  const dateText = (date) => {
    const [y, m, d] = date.split('-').map(Number);
    if (SW.i18n.lang === 'he') return `${d}.${m}.${y}`;
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d));
  };

  function openDaily() {
    app.match = null;
    renderDaily();
    show('daily');
  }

  function playDaily() {
    const day = today();
    app.daily = true;
    if (!liveDaily(day)) {
      day.run = R.createRun({ daily: day.date });
      day.tries++;
      persist();
      log.event('run_start', { fighter: day.run.fighter, level: day.run.level, daily: true });
    }
    openRun();
  }

  // Text only, and only when asked: the day, the score, a link to the game.
  async function shareDaily(button) {
    const day = app.daily && currentScreen === 'run' ? state.daily : today();
    const url = SW.config.siteUrl + (SW.i18n.lang === 'en' ? 'en/' : '');
    const text = `${t('daily.shareText', { date: dateText(day.date), n: day.best })}\n${SW.daily.marks(day.wins)}\n${url}`;
    const say = (key) => {
      button.textContent = t(key);
      announce(t(key));
    };
    // The share sheet on a phone; on a computer, copying is what people expect.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return; // closed without sending
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      say('daily.copied');
    } catch (e) {
      say('daily.copyFailed');
    }
  }

  // ---------- the recipe book ----------
  const bookCount = () => ({ n: Object.keys(state.book).length, total: SW.recipes.IDS.length });

  function buildBook() {
    $('#book-title').textContent = t('book.title', bookCount());
    $('#book-list').innerHTML = SW.recipes.IDS.map((id) => {
      const n = state.book[id];
      return `<li class="recipe${n ? '' : ' is-locked'}">
        <span class="icon" aria-hidden="true">${n ? SW.recipes.RECIPES[id].icon : '?'}</span>
        <span><b>${esc(t('recipe.' + id + '.name'))}</b><span class="how">${esc(t('recipe.' + id + '.how'))}</span>
        <span class="times">${n ? t('book.times', { n }) : t('book.locked')}</span></span>
      </li>`;
    }).join('');
  }

  // Under the portrait at the end of a quest: points, new recipes and where to go next.
  function endCard(run, def) {
    const won = run.phase === 'won';
    const news = won && app.news.length ? `<p class="news">${esc(t('book.news', { list: app.news.map((id) => t('recipe.' + id + '.name')).join(', ') }))}</p>` : '';
    const points = run.daily ? `<p class="points">${t('daily.points.now', { n: run.score })}</p>` : '';
    const next = run.daily
      ? `<button type="button" class="btn btn-primary" data-action="share">${t('daily.share')}</button><button type="button" class="btn" data-action="daily">${t('daily.back')}</button>`
      : `<button type="button" class="btn btn-primary" data-action="run-new">${t('run.new')}</button>`;
    return `<div class="end-card">${SW.art.portraitSvg(def)}${points}${news}<div class="row">${next}</div></div>`;
  }

  function bowlHtml(run) {
    if (!run.bowl.length) return `<span class="muted">${t('run.bowlEmpty')}</span>`;
    return run.bowl.map((id) => `<span class="bowl-item" title="${esc(name(id))}">${SW.art.portraitSvg(SW.FIGHTERS[id], name(id))}</span>`).join('');
  }

  function flavorsHtml(run) {
    const p = R.saladProfile(run);
    return SW.FLAVOR_IDS.filter((f) => p.counts[f] > 0)
      .map((f) => `<span class="flavor" style="background:${SW.FLAVORS[f].color}">${t('flavor.' + f)} ×${p.counts[f]}</span>`)
      .join('');
  }

  function seasoningsHtml(run) {
    if (!run.seasonings.length) return `<span class="muted">${t('run.none')}</span>`;
    return run.seasonings
      .map((id) => `<span class="seasoning-chip" title="${esc(t('season.' + id + '.desc'))}">${SW.SEASONINGS[id].icon} ${esc(t('season.' + id + '.name'))}</span>`)
      .join('');
  }

  function bossCard(run) {
    const b = SW.BOSSES[run.boss];
    const mult = R.bossMultiplier(run);
    const quote = t(`boss.${run.boss}.${R.verdict(mult)}`);
    return `<div class="boss-card" style="background:${b.chip}">
      ${SW.art.portraitSvg(b, name(run.boss))}
      <h3>${esc(name(run.boss))}</h3>
      <p>${esc(t('boss.' + run.boss + '.tagline'))}</p>
      <p class="quote">${esc(quote)}</p>
      <p class="mult mult-${R.verdict(mult)}">${esc(t('bossIntro.mult', { mult }))}</p>
      <button type="button" class="btn btn-primary" data-action="run-boss">${t('bossIntro.serve')}</button>
    </div>`;
  }

  function renderRun() {
    const run = current();
    if (!run) return;
    const progress = Math.min(run.fightsWon + 1, run.fightsTotal);
    const where = run.phase === 'won' || run.phase === 'lost' ? '' : ` · ${t('run.arena', { arena: t('arena.' + R.arena(run)) })}`;
    const what = run.daily ? `${t('daily.title')} · ${t('daily.points.now', { n: run.score })}` : `${t('run.title')} · ${t('levelName.' + run.level)}`;
    $('#run-progress').textContent = `${what} · ${t('run.progress', { n: progress, total: run.fightsTotal })}${where}`;
    let title = '';
    let hint = '';
    let choices = '';
    switch (run.phase) {
      case 'chooseOpponent':
        title = t('run.chooseNext');
        hint = t('run.chooseHint');
        choices = run.offer
          .map((id) => fighterCard(id, `data-run-pick="${id}"`, t('run.adds', { taste: t('flavor.' + SW.FIGHTERS[id].flavor) })))
          .join('');
        break;
      case 'chooseSeasoning':
        title = t('season.title');
        hint = t('season.hint');
        choices = run.offer
          .map((id) => {
            const s = SW.SEASONINGS[id];
            const nm = t('season.' + id + '.name');
            const desc = t('season.' + id + '.desc');
            return `<button type="button" class="seasoning" data-run-season="${id}" aria-label="${esc(nm + '. ' + desc)}">
              <span class="icon" aria-hidden="true">${s.icon}</span>
              <span class="name">${esc(nm)}</span>
              <span class="tag">${esc(desc)}</span>
            </button>`;
          })
          .join('');
        break;
      case 'bossIntro':
        title = t('bossIntro.title', { boss: name(run.boss) });
        choices = bossCard(run);
        break;
      case 'won':
        title = t('run.wonTitle', null, female(run.boss));
        hint = run.daily ? t('daily.won') : t('run.wonSub', { level: t('levelName.' + run.level) });
        choices = endCard(run, SW.FIGHTERS[run.fighter]);
        break;
      case 'lost': {
        const last = run.history[run.history.length - 1];
        const foe = last ? last.opponent : run.boss;
        title = t('run.lostTitle');
        hint = t(SW.BOSSES[foe] ? 'run.lostBoss' : 'run.lostFight', { name: name(foe) }, female(foe));
        choices = endCard(run, SW.engine.lookup(foe));
        break;
      }
      default:
        break;
    }
    $('#run-title').textContent = title;
    $('#run-hint').textContent = hint;
    $('#run-choices').innerHTML = choices;
    $('#run-bowl').innerHTML = bowlHtml(run);
    $('#run-flavors').innerHTML = flavorsHtml(run);
    $('#run-seasonings').innerHTML = seasoningsHtml(run);
    $('#run-boss').textContent = t('run.bossAtEnd', { boss: name(run.boss) });
    $('#run-mult').textContent = t('run.saladNow', { mult: R.bossMultiplier(run) });
    const over = run.phase === 'won' || run.phase === 'lost';
    $('#btn-abandon').hidden = over;
    $('#btn-abandon').textContent = t(abandonArmed ? 'run.abandonSure' : 'run.abandon');
    const first = $('#run-choices button');
    if (first && currentScreen === 'run') first.focus({ preventScroll: true });
  }

  let abandonArmed = false;

  function abandonRun() {
    if (!abandonArmed) {
      abandonArmed = true;
      renderRun();
      $('#btn-abandon').focus();
      return;
    }
    const run = current();
    log.event('run_end', { won: false, abandoned: true, level: run.level, fights: run.fightsWon, daily: app.daily });
    if (app.daily) SW.daily.record(state.daily, run); // points already made still count
    else state.stats.runsLost++;
    setCurrent(null);
    persist();
    toMenu();
  }

  function startRunFight() {
    const run = current();
    const boss = run.phase === 'boss';
    app.mode = 'run';
    startMatch({
      p1: run.fighter,
      p2: boss ? run.boss : run.current,
      ai: R.aiLevel(run),
      mods: [R.playerMods(run), {}],
      arena: R.arena(run),
    });
    log.event(boss ? 'boss_start' : 'fight_start', { opponent: boss ? run.boss : run.current, ai: R.aiLevel(run), mult: boss ? R.bossMultiplier(run) : 1 });
  }

  // The fight is over: update the run and say what happened.
  function runMatchEnd(winner) {
    const run = current();
    if (!run || (run.phase !== 'fight' && run.phase !== 'boss')) return null;
    if (winner === 'draw') return 'draw'; // same fight again
    const boss = run.phase === 'boss';
    const foe = boss ? run.boss : run.current;
    const me = app.match.fighters[0];
    const points = winner === 0 && run.daily ? SW.daily.fightScore({ health: me.hp / me.maxHp, lostRounds: app.match.scores[1], boss }) : 0;
    if (run.daily) run.score += points;
    if (winner === 0) {
      if (boss) {
        R.bossWon(run);
        app.news = SW.recipes.add(state.book, run);
        if (!run.daily) {
          state.stats.runsWon++;
          state.stats.bestLevel = SW.storage.rankLevel(state.stats.bestLevel, run.level);
        }
        log.event('run_end', { won: true, level: run.level, fights: run.fightsWon, mult: R.bossMultiplier(run), daily: app.daily });
      } else {
        R.fightWon(run);
        state.stats.fightsWon++;
      }
    } else {
      if (boss) R.bossLost(run);
      else R.fightLost(run);
      if (!run.daily) state.stats.runsLost++;
      log.event('run_end', { won: false, level: run.level, fights: run.fightsWon, lost_to: foe, daily: app.daily });
    }
    if (run.phase === 'won' || run.phase === 'lost') {
      if (run.daily) SW.daily.record(state.daily, run);
    }
    persist();
    return { won: winner === 0, boss, foe, points };
  }

  // ---------- match ----------
  function labels() {
    if (app.mode === '2p') return [t('who.p1'), t('who.p2')];
    if (app.mode === 'run' && current() && current().phase === 'boss') return [t('who.you'), t('who.boss')];
    return [t('who.you'), t('who.cpu')];
  }

  let renderer = null;

  function startMatch(opts) {
    if (opts) app.matchOpts = opts;
    const o = app.matchOpts;
    if (waiting) drawWith(waiting.next);
    if (!renderer.is3d && Object.hasOwn(SW.engine.WORLDS, o.arena || '')) o.arena = 'garden'; // a rematch after 3D was dropped
    watch.restart();
    app.picks = [o.p1, o.p2];
    app.match = SW.engine.createMatch({ p1: o.p1, p2: o.p2, mods: o.mods, arena: o.arena });
    app.cpu = o.ai ? SW.ai.create(o.ai) : null;
    app.paused = false;
    app.acc = 0;
    $('#overlay-result').hidden = true;
    $('#overlay-pause').hidden = true;
    $('#overlay-howto').hidden = true;
    syncDialogs();
    quarters = [4, 4];
    const touch = $('#touch');
    touch.hidden = !(app.mode !== '2p' && matchMedia('(pointer: coarse)').matches);
    SW.input.reset();
    show('game');
    $('#game').focus({ preventScroll: true });
    renderer.reset();
    renderer.onEvents([{ type: 'new' }], app.match);
    const vs = t('banner.vs', { a: name(o.p1), b: name(o.p2) });
    const hasRule = Object.hasOwn(SW.engine.WORLDS, app.match.arena);
    renderer.showBanner(t('banner.round', { n: 1 }), hasRule ? t('world.' + app.match.arena) : `${vs} · ${t('arena.' + app.match.arena)}`, 1.5);
    SW.audio.play('round');
    announce(`${t('banner.round', { n: 1 })}. ${vs}${hasRule ? '. ' + t('world.' + app.match.arena) : ''}`);
    if (!app.running) {
      app.running = true;
      app.lastT = performance.now();
      requestAnimationFrame(loop);
    }
  }

  // Health for screen readers: read out when someone loses another quarter,
  // and any time with the R key.
  let quarters = [4, 4];
  const quarter = (f) => Math.ceil((f.hp / f.maxHp) * 4);

  function sayHealth() {
    const [a, b] = app.match.fighters;
    const who = labels();
    const pct = (f) => Math.ceil((f.hp / f.maxHp) * 100);
    announce(t('say.health', { a: who[0], ha: pct(a), b: who[1], hb: pct(b) }));
  }

  function watchHealth(s) {
    const now = s.fighters.map(quarter);
    const dropped = now.some((q, i) => q < quarters[i]);
    quarters = now;
    if (dropped && s.phase === 'fight') sayHealth();
  }

  function handleEvents(events) {
    const s = app.match;
    renderer.onEvents(events, s);
    for (const e of events) {
      switch (e.type) {
        case 'fight':
          renderer.showBanner(t('banner.fight'), '', 0.9);
          SW.audio.play('fight');
          break;
        case 'roundStart':
          renderer.showBanner(t('banner.round', { n: e.round }), '', 1.4);
          SW.audio.play('round');
          announce(t('banner.round', { n: e.round }));
          break;
        case 'roundEnd': {
          const w = e.winner === null ? null : s.fighters[e.winner].id;
          const head = t(e.reason === 'ko' ? 'banner.ko' : 'banner.time');
          const sub = w ? t('banner.roundWin', { name: name(w) }, female(w)) : t('banner.roundDraw');
          renderer.showBanner(head, sub, 2);
          announce(`${head} ${sub}`);
          break;
        }
        case 'matchEnd':
          showResult(e.winner);
          break;
        case 'hit': {
          SW.audio.play(e.kind === 'finisher' ? 'finisher' : e.kind === 'kick' || e.kind === 'headbutt' ? 'kick' : 'hit');
          const by = 1 - e.target;
          if (e.kind === 'brine') renderer.callout(e.target, t('callout.sour'), '#DDEB8C');
          if (e.counter) {
            SW.audio.play('counter');
            renderer.callout(by, t('callout.counter'), '#FF9F1C');
          } else if (e.combo >= 2) {
            renderer.callout(by, t('callout.combo', { n: e.combo }), e.combo >= 3 ? '#FF6B6B' : '#FFE066');
          }
          break;
        }
        case 'armor':
          SW.audio.play('block');
          renderer.callout(e.target, t('callout.armor'), '#BFE3A0');
          break;
        case 'dodge':
          SW.audio.play('dodge');
          renderer.callout(e.target, t('callout.dodge'), '#B9F18C');
          break;
        case 'pinWarn':
          SW.audio.play('pin');
          renderer.callout(e.dir > 0 ? 0 : 1, t('callout.pin'), '#FFC98A');
          announce(t(e.dir > 0 ? 'say.pin.left' : 'say.pin.right'));
          break;
        case 'pinRoll':
          SW.audio.play('roll');
          break;
        case 'lemonWarn': {
          const third = e.x < SW.engine.C.W * 0.4 ? 'left' : e.x > SW.engine.C.W * 0.6 ? 'right' : 'middle';
          SW.audio.play('lemon');
          announce(t('say.lemon.' + third));
          break;
        }
        case 'lemonTake': {
          const n = Math.round(e.heal);
          SW.audio.play('heal');
          renderer.callout(e.target, n > 0 ? t('callout.lemon', { n }) : t('callout.lemonFull'), '#FFF07A');
          announce(t('say.lemon.took', { who: labels()[e.target] }));
          break;
        }
        case 'parry':
          SW.audio.play('parry');
          renderer.callout(e.target, t('callout.parry'), '#7FDBFF');
          break;
        case 'block':
          SW.audio.play('block');
          break;
        case 'ko':
          SW.audio.play('ko');
          break;
        case 'swing':
          SW.audio.play('swing');
          break;
        case 'jump':
          SW.audio.play('jump');
          break;
        case 'special':
          SW.audio.play(e.kind === 'flame' ? 'flame' : e.kind === 'roll' || e.kind === 'dig' ? 'roll' : 'shoot');
          break;
        case 'burn':
          SW.audio.play('burn');
          break;
        case 'clash':
          SW.audio.play('clash');
          break;
        default:
          break;
      }
    }
  }

  function showResult(winner) {
    const s = app.match;
    log.event('fight_end', {
      mode: app.mode,
      p1: s.fighters[0].id,
      p2: s.fighters[1].id,
      winner: winner === 'draw' ? 'draw' : 'p' + (winner + 1),
      secs: s.time,
      rounds: s.round,
    });
    let title;
    let sub;
    let art = '';
    let inRun = false;
    if (app.mode === 'run') {
      const r = runMatchEnd(winner);
      inRun = r && r !== 'draw';
      if (r === 'draw' || !r) {
        title = t('result.draw');
        sub = t('result.drawSub');
      } else if (r.won) {
        art = SW.art.portraitSvg(SW.engine.lookup(r.foe));
        title = t('result.youWin');
        sub = r.boss ? t('run.wonTitle', null, female(r.foe)) : t('run.squashed', { name: name(r.foe) }, female(r.foe));
        if (r.points) sub += ' ' + t('daily.points.add', { n: r.points });
        SW.audio.play('win');
      } else {
        art = SW.art.portraitSvg(SW.engine.lookup(r.foe));
        title = t('result.cpuWin');
        sub = t(r.boss ? 'run.lostBoss' : 'run.lostFight', { name: name(r.foe) }, female(r.foe));
      }
    } else if (winner === 'draw') {
      title = t('result.draw');
      sub = t('result.drawSub');
    } else {
      const id = s.fighters[winner].id;
      art = SW.art.portraitSvg(s.fighters[winner].def);
      const p = { name: name(id), n: winner + 1 };
      if (app.mode === '1p') {
        title = t(winner === 0 ? 'result.youWin' : 'result.cpuWin');
        sub = t(winner === 0 ? 'result.youWinSub' : 'result.cpuWinSub', p, female(id));
      } else {
        title = t('result.pWin', p);
        sub = t('result.pWinSub', p, female(id));
      }
      SW.audio.play('win');
    }
    $('#result-art').innerHTML = art;
    $('#result-title').textContent = title;
    $('#result-sub').textContent = `${sub} (${s.scores[0]}:${s.scores[1]})`;
    $('#res-continue').hidden = !inRun;
    $('#res-again').hidden = inRun;
    $('#res-reselect').hidden = app.mode === 'run';
    setTimeout(() => {
      if (app.match !== s) return;
      $('#overlay-result').hidden = false;
      syncDialogs();
      $('#overlay-result .btn-primary:not([hidden])').focus();
      announce(`${title} ${sub}`);
    }, 600);
  }

  // ---------- help ----------
  const KEY_ROWS = [
    ['keys.move', 'left', 'right'],
    ['keys.jump', 'jump'],
    ['keys.block', 'down'],
    ['keys.attack', 'attack'],
    ['keys.special', 'special'],
  ];
  const KEY_LABEL = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };

  function keyLabel(code) {
    if (code === 'Space') return t('keys.space');
    return KEY_LABEL[code] || code.replace(/^Key/, '');
  }

  function keysCell(map, actions) {
    // Group by position: first key of each action, then the alternatives.
    const groups = [];
    const n = Math.max(...actions.map((a) => map[a].length));
    for (let i = 0; i < n; i++) {
      const keys = actions.map((a) => map[a][i]).filter(Boolean);
      if (keys.length) groups.push(`<span dir="ltr">${keys.map((k) => `<kbd>${keyLabel(k)}</kbd>`).join(' ')}</span>`);
    }
    return groups.join(` ${t('keys.or')} `);
  }

  // A phone or tablet with no keyboard. One key press on a real keyboard is the proof that there is one.
  let sawKeyboard = false;
  const touchOnly = () => !sawKeyboard && matchMedia('(pointer: coarse)').matches;

  // The same buttons as on the screen during a fight.
  const TOUCH_ICONS = { left: '◀', right: '▶', jump: '⤒', down: '🛡', attack: '👊', special: '★' };
  function touchTable() {
    const rows = KEY_ROWS.map(([label, ...acts]) => `<tr><th scope="row">${t(label)}</th><td><span dir="ltr">${acts.map((a) => `<kbd class="touch-key">${TOUCH_ICONS[a]}</kbd>`).join(' ')}</span></td></tr>`).join('');
    return `<table>${rows}</table>`;
  }

  function keyTable(maps) {
    const head = maps.length > 1 ? `<tr><td></td>${maps.map(([n]) => `<th scope="col">${n}</th>`).join('')}</tr>` : '';
    const rows = KEY_ROWS.map(([label, ...acts]) => `<tr><th scope="row">${t(label)}</th>${maps.map(([, m]) => `<td>${keysCell(m, acts)}</td>`).join('')}</tr>`).join('');
    return `<table>${head}${rows}</table>`;
  }

  function tipsHtml() {
    const keys = t('help.tip.keys', { esc: '<kbd>Esc</kbd>', h: '<kbd>H</kbd>', m: '<kbd>M</kbd>' });
    return `<ul class="tips">
      <li>${t('help.tip.block')}</li>
      <li>${t('help.tip.combo')}</li>
      <li>${t('help.tip.parry')}</li>
      <li>${t('help.tip.dodge')}</li>
      <li>${t('help.tip.kick')}</li>
      <li>${t('help.tip.counter')}</li>
      <li>${t('help.tip.armor')}</li>
      <li>${t('help.tip.dig')}</li>
      <li>${t('help.tip.puddle')}</li>
      <li>${t('help.tip.special')}</li>
      <li>${t('help.tip.time')}</li>
      <li>${t('help.tip.worlds')}</li>
      ${touchOnly() ? '' : `<li>${keys}</li>`}
      <li>${t('help.tip.access', { r: '<kbd>R</kbd>' })}</li>
    </ul>`;
  }

  function buildHelp() {
    const M = SW.input.MAPS;
    $('#help-grid').innerHTML =
      `<div class="card"><h3>${t('help.solo')}</h3>${touchOnly() ? touchTable() : keyTable([['', M.solo]])}</div>` +
      (touchOnly() ? '' : `<div class="card"><h3>${t('help.duo')}</h3>${keyTable([[t('who.p1'), M.p1], [t('who.p2'), M.p2]])}</div>`) +
      `<div class="card"><h3>${t('help.runTitle')}</h3><ul>${[1, 2, 3, 4].map((i) => `<li>${t('help.run.' + i)}</li>`).join('')}</ul></div>` +
      `<div class="card"><h3>${t('help.tips')}</h3>${tipsHtml()}</div>` +
      `<div class="card card-wide"><h3>${t('help.privacyTitle')}</h3><p>${t('help.privacy')}</p></div>`;
  }

  function howtoHtml() {
    const s = app.match;
    const M = SW.input.MAPS;
    const maps = app.mode === '2p' ? [[t('who.p1'), M.p1], [t('who.p2'), M.p2]] : [['', M.solo]];
    const who = labels();
    const ability = (id) => (SW.FIGHTERS[id] ? SW.i18n.fighter(id, 'ability') : t('help.run.4'));
    const specials = s
      ? `<div class="specials">${s.fighters
          .map((f, i) => `<div class="special-card" style="background:${f.def.chip}"><b>${esc(name(f.id))} (${who[i]})</b>${esc(ability(f.id))}</div>`)
          .join('')}</div>`
      : '';
    return (touchOnly() ? touchTable() : keyTable(maps)) + specials + tipsHtml();
  }

  // While a dialog is open, everything behind it is out of reach (Tab, touch, screen readers).
  function syncDialogs() {
    const parts = [...$('#stage').children];
    const open = parts.some((el) => el.classList.contains('overlay') && !el.hidden);
    for (const el of parts) if (!el.classList.contains('overlay')) el.inert = open;
  }

  // panel: 'pause' or 'howto'. Either one stops the fight while it is open.
  function setPaused(p, panel) {
    if (!app.match || app.match.phase === 'matchEnd') return;
    const which = panel || 'pause';
    app.paused = p;
    if (p && which === 'howto') $('#howto-body').innerHTML = howtoHtml();
    $('#overlay-pause').hidden = !(p && which === 'pause');
    $('#overlay-howto').hidden = !(p && which === 'howto');
    syncDialogs();
    SW.input.reset();
    if (p) $(`#overlay-${which} .btn-primary`).focus({ preventScroll: true });
    else $('#game').focus({ preventScroll: true });
    $('#overlay-howto .dialog').scrollTop = 0; // the button is at the end, the keys are at the start
  }

  function loop(now) {
    if (currentScreen !== 'game') {
      app.running = false;
      return;
    }
    watchSpeed((now - app.lastT) / 1000);
    const frame = Math.min(0.1, (now - app.lastT) / 1000) * state.settings.speed;
    app.lastT = now;
    const s = app.match;
    if (!app.paused) {
      app.acc += frame;
      let first = true;
      while (app.acc >= DT) {
        app.acc -= DT;
        const p1 = SW.input.read(app.mode === '2p' ? 'p1' : 'solo');
        const p2 = app.cpu ? app.cpu.think(s, 1, DT) : SW.input.read('p2');
        if (!first) {
          // A press counts on the first simulation step of this frame only.
          p1.jumpPressed = p1.attackPressed = p1.specialPressed = false;
          if (!app.cpu) p2.jumpPressed = p2.attackPressed = p2.specialPressed = false;
        }
        handleEvents(SW.engine.step(s, [p1, p2], DT));
        watchHealth(s);
        first = false;
      }
      // Keep presses for the next frame if no step ran (high refresh rate screens).
      if (!first) SW.input.endFrame();
    }
    renderer.draw(s, labels(), app.paused ? 0 : frame);
    requestAnimationFrame(loop);
  }

  // ---------- wiring ----------
  function toMenu() {
    app.match = null;
    refreshMenu();
    show('menu');
    if (waiting) drawWith(waiting.next);
  }

  function onAction(action, el) {
    SW.audio.unlock();
    switch (action) {
      case 'mode-1p':
      case 'mode-2p':
        SW.audio.play('click');
        openSelect(action === 'mode-1p' ? '1p' : '2p');
        break;
      case 'run-new':
        SW.audio.play('click');
        openSelect('run');
        break;
      case 'run-continue-saved':
        SW.audio.play('click');
        app.daily = false;
        openRun();
        break;
      case 'run-next':
        app.match = null;
        openRun();
        break;
      case 'run-boss':
        SW.audio.play('click');
        R.startBoss(current());
        persist();
        startRunFight();
        break;
      case 'run-abandon':
        abandonRun();
        break;
      case 'daily':
        SW.audio.play('click');
        openDaily();
        break;
      case 'daily-play':
        SW.audio.play('click');
        playDaily();
        break;
      case 'share':
        shareDaily(el);
        break;
      case 'book':
        SW.audio.play('click');
        buildBook();
        show('book');
        break;
      case 'help':
        SW.audio.play('click');
        buildHelp();
        show('help');
        break;
      case 'back':
        if (currentScreen === 'select' && app.picks.length) {
          app.picks.pop();
          selectPrompt();
        } else toMenu();
        break;
      case 'random': {
        const ids = SW.FIGHTER_IDS;
        pick(ids[Math.floor(Math.random() * ids.length)]);
        break;
      }
      case 'gfx':
        setGraphics(renderer.is3d ? '2d' : '3d');
        break;
      case 'install':
        if (installWay === 'ios') $('#install-help').showModal();
        else installer.install();
        break;
      case 'install-close':
        $('#install-help').close();
        break;
      case 'speed':
        nextSpeed();
        break;
      case 'stats':
        setStats(!state.settings.analytics);
        break;
      case 'mute':
        setMuted(!SW.audio.isMuted());
        break;
      case 'lang': {
        const next = SW.i18n.lang === 'he' ? 'en' : 'he';
        setLang(next);
        log.event('lang_set', { lang: next });
        const b = document.querySelector('[data-action="lang"]');
        if (b) b.focus();
        break;
      }
      case 'pause':
        setPaused(true);
        break;
      case 'resume':
        setPaused(false);
        break;
      case 'howto':
        setPaused(true, 'howto');
        break;
      case 'restart':
        startMatch();
        break;
      case 'reselect':
        openSelect(app.mode);
        break;
      case 'menu':
        // Leaving a run fight midway: the run waits at the same opponent.
        if (app.mode === 'run' && current()) {
          const back = R.restore(JSON.parse(JSON.stringify(current())));
          if (back) setCurrent(back);
          persist();
        }
        toMenu();
        break;
      default:
        break;
    }
  }

  function init() {
    SW.i18n.setLang(state.settings.lang);
    renderer = SW.render.create($('#game'));
    installer = SW.install.start({ onChange: offerInstall, onInstalled: () => log.event('installed') });
    if (state.settings.graphics === '3d') setGraphics('3d', true);
    else if (state.settings.graphics === 'auto') {
      // After the menu is up, so the larger download does not delay it.
      const later = () => (globalThis.requestIdleCallback || setTimeout)(() => state.settings.graphics === 'auto' && setGraphics('auto', true));
      if (document.readyState === 'complete') later();
      else window.addEventListener('load', later, { once: true });
    }
    buildMenu();
    applyStatic();
    SW.input.attach(window);
    SW.input.bindTouch($('#touch'));

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-pick], [data-run-pick], [data-run-season], [data-action]');
      if (!el) return;
      SW.audio.unlock();
      if (el.dataset.pick) pick(el.dataset.pick);
      else if (el.dataset.runPick) {
        SW.audio.play('click');
        R.chooseOpponent(current(), el.dataset.runPick);
        persist();
        startRunFight();
      } else if (el.dataset.runSeason) {
        SW.audio.play('click');
        R.chooseSeasoning(current(), el.dataset.runSeason);
        persist();
        log.event('seasoning_pick', { id: el.dataset.runSeason });
        renderRun();
      } else onAction(el.dataset.action, el);
    });

    window.addEventListener('keydown', (e) => {
      if (!sawKeyboard && /^(Key|Arrow|Digit)/.test(e.code)) {
        sawKeyboard = true;
        refreshMenu();
      }
      if (e.code === 'KeyM' && !e.repeat) setMuted(!SW.audio.isMuted());
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && currentScreen === 'game' && app.match && $('#overlay-result').hidden) sayHealth();
      if (currentScreen === 'game' && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyH')) {
        if (!$('#overlay-result').hidden) return;
        const helpOpen = !$('#overlay-howto').hidden;
        if (e.code === 'KeyH') setPaused(!helpOpen, 'howto');
        else setPaused(!app.paused);
      } else if (e.code === 'Escape' && currentScreen !== 'menu') {
        onAction('back');
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && currentScreen === 'game' && !app.paused) setPaused(true);
    });

    // Android Back button (called from MainActivity). true = handled here,
    // false = we are on the main menu and the app may close.
    SW.onBack = () => {
      if (currentScreen === 'menu') return false;
      if (currentScreen === 'game') {
        if (!$('#overlay-result').hidden) onAction('menu');
        else setPaused(!app.paused);
        return true;
      }
      onAction('back');
      return true;
    };

    show('menu');
    stats.pageview();
    log.event('app_open', { lang: SW.i18n.lang });
    SW.debug = app; // read-only peek for testing from the console
    SW.log = log;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})((globalThis.SW = globalThis.SW || {}));
