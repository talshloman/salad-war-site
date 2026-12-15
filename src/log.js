// Local game event log: what was picked, who won, how long fights took.
// Kept on this device (last 300 events) and holds no personal data: event
// names, fighter ids, numbers. An optional sink (src/analytics.js) receives
// the same cleaned events. Read it from the
// browser console with SW.log.all(), or SW.log.download() for a JSON file.
(function (SW) {
  'use strict';

  const KEY = 'salad-war:log';
  const MAX = 300;
  const ALLOWED = /^[a-z][a-z0-9_]{1,40}$/;

  // Keep only short plain values: no free text can end up in the log.
  function clean(props) {
    const out = {};
    if (!props) return out;
    for (const [k, v] of Object.entries(props)) {
      if (!ALLOWED.test(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
      else if (typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'string' && /^[a-z0-9_.:-]{1,32}$/i.test(v)) out[k] = v;
    }
    return out;
  }

  function create(store, now, sink) {
    const clock = now || (() => new Date().toISOString());
    let events = [];
    try {
      const raw = store && store.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) events = parsed.slice(-MAX);
    } catch (e) {
      events = [];
    }

    function persist() {
      try {
        if (store) store.setItem(KEY, JSON.stringify(events));
      } catch (e) {
        /* storage full or blocked: keep the in-memory log */
      }
    }

    return {
      event(name, props) {
        if (!ALLOWED.test(name)) return false;
        const data = clean(props);
        events.push({ t: clock(), e: name, ...data });
        if (events.length > MAX) events = events.slice(-MAX);
        persist();
        if (sink) {
          try {
            sink(name, data);
          } catch (e) {
            /* the sink must never break the game */
          }
        }
        return true;
      },
      all: () => events.slice(),
      clear() {
        events = [];
        persist();
      },
      download() {
        if (!globalThis.document) return;
        const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'salad-war-log.json';
        a.click();
        URL.revokeObjectURL(a.href);
      },
    };
  }

  SW.logs = { KEY, MAX, create, clean };
})((globalThis.SW = globalThis.SW || {}));
