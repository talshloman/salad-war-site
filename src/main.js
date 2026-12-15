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
  };

  const screens = ['menu', 'select', 'run', 'help', 'game'];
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
    $('#announcer').textContent = msg;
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
    const rec = $('#menu-record');
    rec.hidden = !state.stats.runsWon;
    rec.textContent = t('menu.record', { n: state.stats.runsWon });
  }

  // 2D or 3D drawing. Three.js is loaded only when 3D is on; if it cannot load
  // (file://, no WebGL) the game stays in 2D.
  let r3d = null;
  async function setGraphics(mode, quiet) {
    let used = '2d';
    if (mode === '3d') {
      try {
        if (!globalThis.THREE) globalThis.THREE = await import(new URL('vendor/three/three.module.js', document.baseURI).href);
        if (!r3d && SW.render3d.available()) r3d = SW.render3d.create($('#game3d'), $('#game'));
        if (r3d) {
          renderer = r3d;
          used = '3d';
        }
      } catch (e) {
        console.warn('3D unavailable, using 2D', e && e.message);
      }
    }
    if (used === '2d') renderer = SW.render.create($('#game'));
    $('#stage').classList.toggle('is-3d', used === '3d');
    if (!quiet) {
      state.settings.graphics = mode;
      persist();
      log.event('graphics_set', { mode, used });
    }
    gfxLabel();
    return used;
  }

  function gfxLabel() {
    const on = $('#stage').classList.contains('is-3d');
    const b = document.querySelector('[data-action="gfx"]');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = t(on ? 'gfx.3d' : 'gfx.2d');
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

  function fighterCard(id, attr, extra) {
    const d = SW.FIGHTERS[id];
    const f = (k) => SW.i18n.fighter(id, k);
    const taste = t('flavor.' + d.flavor);
    const label = t('card.aria', { name: f('name'), tagline: f('tagline'), ability: f('ability'), ...d.stats });
    return `<button type="button" class="fighter" ${attr} aria-label="${esc(label + (extra ? ' ' + extra : ''))}">
      ${SW.art.portraitSvg(d)}
      <span class="name">${esc(f('name'))}</span>
      <span class="tag">${esc(f('tagline'))}</span>
      <span class="ability">${esc(f('ability'))}</span>
      <span class="taste" style="background:${d.chip}">${esc(extra || t('card.taste', { taste }))}</span>
      <span class="stats" aria-hidden="true">
        <span class="stat"><span>${t('stat.hp')}</span>${dots(d.stats.hp)}</span>
        <span class="stat"><span>${t('stat.speed')}</span>${dots(d.stats.speed)}</span>
        <span class="stat"><span>${t('stat.power')}</span>${dots(d.stats.power)}</span>
      </span>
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
    const arenas = SW.engine.ARENAS;
    startMatch({ p1: app.picks[0], p2: app.picks[1], ai: app.mode === '1p' ? app.level : null, arena: arenas[Math.floor(Math.random() * arenas.length)] });
  }

  // ---------- the run ----------
  function newRun(fighter) {
    const seed = Math.floor(Math.random() * 0xffffffff);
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
    const run = state.run;
    if (!run) return;
    const progress = Math.min(run.fightsWon + 1, run.fightsTotal);
    const where = run.phase === 'won' || run.phase === 'lost' ? '' : ` · ${t('run.arena', { arena: t('arena.' + R.arena(run)) })}`;
    $('#run-progress').textContent = `${t('run.title')} · ${t('levelName.' + run.level)} · ${t('run.progress', { n: progress, total: run.fightsTotal })}${where}`;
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
        hint = t('run.wonSub', { level: t('levelName.' + run.level) });
        choices = `<div class="end-card">${SW.art.portraitSvg(SW.FIGHTERS[run.fighter])}<button type="button" class="btn btn-primary" data-action="run-new">${t('run.new')}</button></div>`;
        break;
      case 'lost': {
        const last = run.history[run.history.length - 1];
        const foe = last ? last.opponent : run.boss;
        title = t('run.lostTitle');
        hint = t(SW.BOSSES[foe] ? 'run.lostBoss' : 'run.lostFight', { name: name(foe) }, female(foe));
        choices = `<div class="end-card">${SW.art.portraitSvg(SW.engine.lookup(foe))}<button type="button" class="btn btn-primary" data-action="run-new">${t('run.new')}</button></div>`;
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
    const run = state.run;
    log.event('run_end', { won: false, abandoned: true, level: run.level, fights: run.fightsWon });
    state.stats.runsLost++;
    state.run = null;
    persist();
    app.match = null;
    show('menu');
  }

  function startRunFight() {
    const run = state.run;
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
    const run = state.run;
    if (!run || (run.phase !== 'fight' && run.phase !== 'boss')) return null;
    if (winner === 'draw') return 'draw'; // same fight again
    const boss = run.phase === 'boss';
    const foe = boss ? run.boss : run.current;
    if (winner === 0) {
      if (boss) {
        R.bossWon(run);
        state.stats.runsWon++;
        state.stats.bestLevel = SW.storage.rankLevel(state.stats.bestLevel, run.level);
        log.event('run_end', { won: true, level: run.level, fights: run.fightsWon, mult: R.bossMultiplier(run) });
      } else {
        R.fightWon(run);
        state.stats.fightsWon++;
      }
    } else {
      if (boss) R.bossLost(run);
      else R.fightLost(run);
      state.stats.runsLost++;
      log.event('run_end', { won: false, level: run.level, fights: run.fightsWon, lost_to: foe });
    }
    persist();
    return { won: winner === 0, boss, foe };
  }

  // ---------- match ----------
  function labels() {
    if (app.mode === '2p') return [t('who.p1'), t('who.p2')];
    if (app.mode === 'run' && state.run && state.run.phase === 'boss') return [t('who.you'), t('who.boss')];
    return [t('who.you'), t('who.cpu')];
  }

  let renderer = null;

  function startMatch(opts) {
    if (opts) app.matchOpts = opts;
    const o = app.matchOpts;
    app.picks = [o.p1, o.p2];
    app.match = SW.engine.createMatch({ p1: o.p1, p2: o.p2, mods: o.mods, arena: o.arena });
    app.cpu = o.ai ? SW.ai.create(o.ai) : null;
    app.paused = false;
    app.acc = 0;
    $('#overlay-result').hidden = true;
    $('#overlay-pause').hidden = true;
    $('#overlay-howto').hidden = true;
    const touch = $('#touch');
    touch.hidden = !(app.mode !== '2p' && matchMedia('(pointer: coarse)').matches);
    SW.input.reset();
    show('game');
    renderer.reset();
    renderer.onEvents([{ type: 'new' }], app.match);
    const vs = t('banner.vs', { a: name(o.p1), b: name(o.p2) });
    renderer.showBanner(t('banner.round', { n: 1 }), `${vs} · ${t('arena.' + app.match.arena)}`, 1.5);
    SW.audio.play('round');
    announce(`${t('banner.round', { n: 1 })}. ${vs}`);
    if (!app.running) {
      app.running = true;
      app.lastT = performance.now();
      requestAnimationFrame(loop);
    }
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
          SW.audio.play(e.kind === 'finisher' ? 'finisher' : 'hit');
          const by = 1 - e.target;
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
          SW.audio.play(e.kind === 'flame' ? 'flame' : e.kind === 'roll' ? 'roll' : 'shoot');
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

  function keyTable(maps) {
    const head = maps.length > 1 ? `<tr><th></th>${maps.map(([n]) => `<td><b>${n}</b></td>`).join('')}</tr>` : '';
    const rows = KEY_ROWS.map(([label, ...acts]) => `<tr><th>${t(label)}</th>${maps.map(([, m]) => `<td>${keysCell(m, acts)}</td>`).join('')}</tr>`).join('');
    return `<table>${head}${rows}</table>`;
  }

  function tipsHtml() {
    const keys = t('help.tip.keys', { esc: '<kbd>Esc</kbd>', h: '<kbd>H</kbd>', m: '<kbd>M</kbd>' });
    return `<ul class="tips">
      <li>${t('help.tip.block')}</li>
      <li>${t('help.tip.combo')}</li>
      <li>${t('help.tip.parry')}</li>
      <li>${t('help.tip.counter')}</li>
      <li>${t('help.tip.armor')}</li>
      <li>${t('help.tip.special')}</li>
      <li>${t('help.tip.time')}</li>
      <li>${keys}</li>
    </ul>`;
  }

  function buildHelp() {
    const M = SW.input.MAPS;
    $('#help-grid').innerHTML =
      `<div class="card"><h3>${t('help.solo')}</h3>${keyTable([['', M.solo]])}</div>` +
      `<div class="card"><h3>${t('help.duo')}</h3>${keyTable([[t('who.p1'), M.p1], [t('who.p2'), M.p2]])}</div>` +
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
    return keyTable(maps) + specials + tipsHtml();
  }

  // panel: 'pause' or 'howto'. Either one stops the fight while it is open.
  function setPaused(p, panel) {
    if (!app.match || app.match.phase === 'matchEnd') return;
    const which = panel || 'pause';
    app.paused = p;
    if (p && which === 'howto') $('#howto-body').innerHTML = howtoHtml();
    $('#overlay-pause').hidden = !(p && which === 'pause');
    $('#overlay-howto').hidden = !(p && which === 'howto');
    SW.input.reset();
    if (p) $(`#overlay-${which} .btn-primary`).focus();
    else $('#game').focus({ preventScroll: true });
  }

  function loop(now) {
    if (currentScreen !== 'game') {
      app.running = false;
      return;
    }
    const frame = Math.min(0.1, (now - app.lastT) / 1000);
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
  }

  function onAction(action) {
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
        openRun();
        break;
      case 'run-next':
        app.match = null;
        openRun();
        break;
      case 'run-boss':
        SW.audio.play('click');
        R.startBoss(state.run);
        persist();
        startRunFight();
        break;
      case 'run-abandon':
        abandonRun();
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
        setGraphics(state.settings.graphics === '3d' ? '2d' : '3d');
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
        if (app.mode === 'run' && state.run) {
          const back = R.restore(JSON.parse(JSON.stringify(state.run)));
          if (back) state.run = back;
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
    if (state.settings.graphics === '3d') setGraphics('3d', true);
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
        R.chooseOpponent(state.run, el.dataset.runPick);
        persist();
        startRunFight();
      } else if (el.dataset.runSeason) {
        SW.audio.play('click');
        R.chooseSeasoning(state.run, el.dataset.runSeason);
        persist();
        log.event('seasoning_pick', { id: el.dataset.runSeason });
        renderRun();
      } else onAction(el.dataset.action);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) setMuted(!SW.audio.isMuted());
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
