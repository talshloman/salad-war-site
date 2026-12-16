// Plays without internet. tools/offline.mjs fills in the file list and the version,
// and writes this to the root of the site. Never part of the Android app.
// Every version has its own cache with all its files, so an old page never meets a new script.
'use strict';

const VERSION = 'b89aeb7e3b7f';
const CORE = {
  "apple-touch-icon.png": "2d69f60f7ea0373808208d9dbc407e997210028c62f027695137c5e49c314ffd",
  "en/guide.html": "b4cda2cd9ef2a19a306213bf6db5a469cc6c9fb7e1d495a758189bada639ffe9",
  "en/index.html": "09b3c3743dcb15677d58b8db28284a048d03a9cd5cd886796733906c188442a1",
  "guide.css": "848d719a7d96e0d7417de405b9aa963386b9c501e8d65b6d406a7d0717508c38",
  "guide.html": "cf92ec8968b25626b45e0addff9f272c497c82e204a8ae6b015a8c3e9299ce72",
  "icon-192.png": "14cac8fd0b808befd2aa0ca6810305e08513de2609c1368eae57caa1ba698408",
  "icon.svg": "fdfbb7f719782cff4472eb8fd8d0276264f43135fd8f6b5bfb61c0c4cbb233b0",
  "index.html": "7f75e23f1dcf86a2bcab1d3bba9dafe1f8331c4d7106372c112ddbb54a4915cf",
  "manifest-en.webmanifest": "cc69e52de28226de41e73bc1d78ae52cef0b24c56d74c8199200025d2a238fc4",
  "manifest.webmanifest": "82c621d2948d3d91150a4c6298fa95be1de1bd5b0927160b4aeb377a37e28e7c",
  "privacy.html": "a349e0417b3f49b7dc054a66ef8bd02513d67304510fa838b526931dd1e7106c",
  "src/ai.js": "4ecb5d70f8a266feb5cd98c6c50ec7966a67bc90a32e1fcf1224de979be1fbdc",
  "src/analytics.js": "55eec677d3e5d390016d55d8a45966ada78728a9134a07e2864555d92a90cd2a",
  "src/art.js": "7a55efbe6f8ef9dd1c639763618922f62cba3e0ebcf61aca212766e07d10675a",
  "src/audio.js": "16c4fa28c1b347ac11fa938d88e2f4e742dcd27e9802180384b590a1b1adfc48",
  "src/config.js": "a4d3f3a4c8f90f64a10176485d59c6d36a9c1a8e40e63dd4d8ad9eaaf69ed1a1",
  "src/daily.js": "8dcd89c4dd746323e1d12d8514deba6c1328d8fdbcdcd59bb5d83d6703cfc3c8",
  "src/data.js": "30e9bf3c582645a963780e5b4e8aa3de2f585c0dc459bdea42389b1ed037e996",
  "src/engine.js": "032846ad4e3df31a34bc49ea0917d88274b0994f3b7146263e3cf8395b4afb09",
  "src/graphics.js": "501e2b6e0683c4fb8c910005bca10043bf318ef4d33da6db16abf75868a97c3d",
  "src/i18n.js": "78bdca3ea16caef0d1e1d1152350ed171748cc2435e1889c37a45690677e6234",
  "src/input.js": "c3506e66a13bb0a1f9a19b32957f01a1b6731a3ee5223cd4521b5330b3178952",
  "src/install.js": "c9921de48d2e557377f7b5d01c6849b7bdd70239358097a0c249d600aad07e98",
  "src/log.js": "77bba0b61a9f4670287ee9315863b79b3fe42640bf7677d3160463129dd62467",
  "src/main.js": "7a63b08bd0b55256af796d246590d7978d07516de9e0187d526ba5a80fd658a0",
  "src/recipes.js": "c0febc94751b8689f91d386fd5f254fe4e3213b88d5f9907b434c9312a2434e0",
  "src/render.js": "f3498d869f27bcbd09344411984d1c92a6c569df82527623d06975f4fd79b5c6",
  "src/render3d.js": "d3cbdc13a1c50c77a447ca420e59b17017a50077e022669754cfd0498ca3713d",
  "src/run.js": "7a63ac8e4af0b75143f2f1bbc4e23450497480c8376861a560b44a6a56d88632",
  "src/storage.js": "be48e66977ee5966d1e11be040a4b34ca07c6bcfebcc1726bd777ccd6b014421",
  "src/worlds3d.js": "486cfafa8d8a6b3ece62de8a738fb82dbe80689e864b55776db7bd804f3c6fba",
  "styles.css": "a18d61789021d520158d4851a6f127e5b63a11e92ab29df8e954a676cfa4375d"
}; // path -> SHA-256: saved on the first visit
const EXTRA = {
  "vendor/three/three.core.js": "613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578",
  "vendor/three/three.module.js": "104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341"
}; // the 3D library: saved only on devices that use it

const PREFIX = 'salad-war-'; // other games share this address, so never touch their caches
const CACHE = PREFIX + VERSION;
const ROOT = new URL('./', self.location.href);
const ALL = { ...CORE, ...EXTRA };
const address = (path) => new URL(path, ROOT).href;

async function matches(res, hash) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') === hash;
}

// The same file from an earlier version, so an update downloads only what changed.
async function saved(path) {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) continue;
    const res = await (await caches.open(name)).match(address(path));
    if (res && (await matches(res, ALL[path]))) return res;
  }
  return null;
}

async function save(path) {
  let res = await saved(path);
  if (!res) {
    res = await fetch(address(path), { cache: 'no-cache' });
    // In the middle of a release the server can still hand out an old file: try again next time.
    if (!res.ok || !(await matches(res, ALL[path]))) throw new Error('not this version: ' + path);
  }
  await (await caches.open(CACHE)).put(address(path), res);
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      await Promise.all(Object.keys(CORE).map(save));
      for (const path of Object.keys(EXTRA)) {
        const res = await saved(path);
        if (res) await (await caches.open(CACHE)).put(address(path), res);
      }
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    })(),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
  if (e.data === 'save-3d') e.waitUntil(Promise.all(Object.keys(EXTRA).map(save)).catch(() => {}));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  let path = url.pathname.slice(ROOT.pathname.length);
  if (path === '' || path.endsWith('/')) path += 'index.html';
  if (!Object.hasOwn(ALL, path)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(address(path))) || fetch(e.request);
    })(),
  );
});
