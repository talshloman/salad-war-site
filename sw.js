// Plays without internet. tools/offline.mjs fills in the file list and the version,
// and writes this to the root of the site. Never part of the Android app.
// Every version has its own cache with all its files, so an old page never meets a new script.
'use strict';

const VERSION = '0430ac8a4929';
const CORE = {
  "apple-touch-icon.png": "2d69f60f7ea0373808208d9dbc407e997210028c62f027695137c5e49c314ffd",
  "en/guide.html": "534be3680eaaa04f41bc73ff324c04f57cbcd2f46d7a185be18cc132d1f7bb48",
  "en/index.html": "9b9378db056ef81abf34d1559cf7f6c2d714617a0470d21efdfaecabde987638",
  "guide.css": "848d719a7d96e0d7417de405b9aa963386b9c501e8d65b6d406a7d0717508c38",
  "guide.html": "8b59bd0629ab6c015fe7646700dca0bc17cb99edba1505cd39c8234a3589b90e",
  "icon-192.png": "14cac8fd0b808befd2aa0ca6810305e08513de2609c1368eae57caa1ba698408",
  "icon.svg": "fdfbb7f719782cff4472eb8fd8d0276264f43135fd8f6b5bfb61c0c4cbb233b0",
  "index.html": "b113a1210f344975b35b9afac4ecd2a59f80be553573d5f7930ea94e2c7d6075",
  "manifest-en.webmanifest": "7bf4a0445effdc82c5daddb82383b5e63b6dd6ebb3861a65442b68cdb8e56d71",
  "manifest.webmanifest": "73449439d7992aa6696728c0ea7e27834234f2cd7710778549b631d8d996f326",
  "privacy.html": "7756d1829ae35e927ac851f4caea3cba73f90ded06ab612b20b63a2c9d2ff94f",
  "src/ai.js": "dd3ffcc9dc5476922e580ff079a388a2efda8c5ecfcaf677249191a5cacc82d3",
  "src/analytics.js": "54711664f8f94cd5ab169087f302cd0a7fd53907f1e52e2081e4c5351f92ede1",
  "src/art.js": "4245d63f2e7d492e0a011131e63de88c522958b846db6e4fe27ef1ac98e8eba6",
  "src/audio.js": "59e92a7d1f73cec98f591a85ee2bdfb890fd4202fcd6d22b54d29d6fdd05f28b",
  "src/config.js": "d4b677d4a7504bf356fd19d56f54e5fda5fa2340914fbea7315b420bd81cc8bc",
  "src/data.js": "fbcf92a082976092908164fecbd5dc0c0374f4728f7eedfcac8ac33dc8d0027a",
  "src/engine.js": "a62979720f4c73868fa13cd59b397f2012ac01ea2fe0c63a5852b4eb667f9a2a",
  "src/graphics.js": "bdd15f2d26da8e93027f8f84b76bfebbd4a8ad4de694337497ff84ac8cecf4f3",
  "src/i18n.js": "fb2889be7213d6202b62f52a1e135ca6f0749c5eb675dda5c14cd57c46e12d40",
  "src/input.js": "1394142950ed1c8fadfcde400eda38644287bd112dd6aa5c5d544b961fdae43f",
  "src/install.js": "a0247c8b09e0935bee0dde3f1be87e4f32a2bc59c3afaf2f77309bff4cc39118",
  "src/log.js": "29f036d61f3d42c5a157614863c657510ea48a72b520d00fd34b35f1f5fa43e3",
  "src/main.js": "bc621b585eb78b42800960fa4cbe0c2a82e3ffbaa1d1be5a3b8dbcb53f9bc06c",
  "src/render.js": "21e14e7553145d4bf013f7932c30a8146177437afc7d7952582e1cba1e6dd959",
  "src/render3d.js": "f0caec07241287c712021b31fa6f3b3f06c9b61a695c1a8daa5bc06237d8288c",
  "src/run.js": "e6a5f11ece4435adbef52dbc10527eff15ed754ca95142591f485d97aff30468",
  "src/storage.js": "c571e9d355a3bc81f3e27c0423419582ad5a015c33029a0be5a7d7c700726ba4",
  "src/worlds3d.js": "3a6c2af55bcbca624bd8e8d157bfdf1af8cdbafd7464dfa7e2cf18a22c945fc4",
  "styles.css": "342e3f64c1001e3c6ac231c9a8cb2bd4378cae5888476d42d628fa007477fb6b"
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
