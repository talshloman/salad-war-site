// Anonymous play statistics, sent to Umami Cloud.
// What goes out: the same cleaned events as the local log (event name, fighter
// and seasoning ids, numbers, won/lost), plus language, screen size, platform
// and game version. No player id, no cookies, nothing stored on the device for
// tracking, no free text. Umami derives a visit id from IP + browser with a
// monthly salt and keeps approximate country/city and browser/OS, not the IP.
// Off when there is no website id or the player turned it off in the menu.
(function (SW) {
  'use strict';

  const MAX_PER_LOAD = 200; // a runaway loop can never flood the account
  const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function platform() {
    const cap = globalThis.Capacitor;
    try {
      if (cap && typeof cap.getPlatform === 'function') return cap.getPlatform(); // 'android' | 'web'
    } catch (e) {
      /* fall through */
    }
    return 'web';
  }

  // deps: { config, fetch, protocol(): string, enabled(): bool, lang(): string, screen(): string, hostname(): string }
  function create(deps) {
    const cfg = deps.config || {};
    const secure = deps.protocol() === 'https:' || cfg.allowHttp === true; // allowHttp: browser tests only
    const configured = secure && ID.test(cfg.umamiWebsiteId || '') && /^https:\/\/[a-z0-9.-]+$/i.test(cfg.umamiHost || '');
    const send = deps.fetch || (globalThis.fetch && globalThis.fetch.bind(globalThis));
    let sent = 0;

    function post(extra) {
      if (!configured || !send || !deps.enabled() || sent >= MAX_PER_LOAD) return false;
      sent += 1;
      const payload = {
        website: cfg.umamiWebsiteId,
        hostname: deps.hostname(),
        language: deps.lang(),
        screen: deps.screen(),
        url: '/',
        title: 'Salad War',
        ...extra,
      };
      try {
        const p = send(cfg.umamiHost + '/api/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'event', payload }),
          keepalive: true,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (p && typeof p.catch === 'function') p.catch(() => {}); // offline: drop it, the game does not care
      } catch (e) {
        /* never let statistics break the game */
      }
      return true;
    }

    return {
      configured,
      // One visit (Umami counts visitors from page views).
      pageview: () => post({}),
      // Called with what the local log already cleaned.
      event(name, props) {
        return post({ name, data: { ...props, platform: platform(), v: cfg.version || '' } });
      },
    };
  }

  SW.analytics = { create, MAX_PER_LOAD };
})((globalThis.SW = globalThis.SW || {}));
