// Install as an app, and play without internet. Only on the website: the page
// there links to a manifest, and the local and Android builds do not.
(function (SW) {
  'use strict';

  // 'installed' | 'ios' (only by hand, from the share menu) | 'other' (the browser offers it, or not)
  function platform({ ua, touchPoints, standalone }) {
    if (standalone) return 'installed';
    if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
    if (/Macintosh/.test(ua) && touchPoints > 1) return 'ios'; // an iPad says it is a Mac
    return 'other';
  }

  // onChange(way): 'prompt' | 'ios' | null - how the player can install now.
  function start({ onChange, onInstalled }) {
    const nav = navigator;
    if (!document.querySelector('link[rel="manifest"]')) return { install() {}, keep3d() {} };

    let offer = null;
    const standalone = nav.standalone === true || ['standalone', 'fullscreen'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
    const where = platform({ ua: nav.userAgent, touchPoints: nav.maxTouchPoints, standalone });
    if (where === 'ios') onChange('ios');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault(); // we show our own button
      offer = e;
      onChange('prompt');
    });
    window.addEventListener('appinstalled', () => {
      offer = null;
      onChange(null);
      onInstalled();
    });

    const worker = nav.serviceWorker; // missing in private windows of some browsers
    if (worker) {
      // A new version takes over only if the player has not touched anything yet.
      // Otherwise it waits for the next visit: never reload in the middle of a game.
      let touched = false;
      for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => (touched = true), { capture: true, once: true });
      // Chrome can take up to half a minute to let the old version go. If the player has started
      // by then, nothing happens, and the next visit gets the new one.
      const update = (reg) => reg && reg.waiting && !touched && reg.waiting.postMessage('update');
      const before = worker.controller;
      let reloaded = false;
      worker.addEventListener('controllerchange', () => {
        if (!before || touched || reloaded) return;
        reloaded = true;
        location.reload();
      });
      worker.getRegistration().then(update, () => {});
      const register = () =>
        worker.register(new URL('sw.js', document.baseURI).href).then(
          (reg) => {
            reg.addEventListener('updatefound', () => {
              const next = reg.installing;
              next.addEventListener('statechange', () => next.state === 'installed' && before && update(reg));
            });
          },
          () => {}, // blocked or no room: the game still plays online
        );
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    }

    return {
      install() {
        if (!offer) return;
        offer.prompt();
        offer = null; // each offer works once; the browser sends another if it wants to
        onChange(null);
      },
      // 3D works on this device: keep its library for offline play too.
      keep3d() {
        if (worker) worker.ready.then((reg) => reg.active.postMessage('save-3d'), () => {});
      },
    };
  }

  SW.install = { platform, start };
})((globalThis.SW = globalThis.SW || {}));
