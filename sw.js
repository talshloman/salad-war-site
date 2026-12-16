// Plays without internet. tools/offline.mjs fills in the file list and the version,
// and writes this to the root of the site. Never part of the Android app.
// Every version has its own cache with all its files, so an old page never meets a new script.
'use strict';

const VERSION = '24c5bf63c59f';
const CORE = {
  "apple-touch-icon.png": "2d69f60f7ea0373808208d9dbc407e997210028c62f027695137c5e49c314ffd",
  "en/guide.html": "40a45b490f967341942703d9eaa7c28bd67084a5a10ef92c70507b1451879e13",
  "en/index.html": "09b3c3743dcb15677d58b8db28284a048d03a9cd5cd886796733906c188442a1",
  "guide.css": "848d719a7d96e0d7417de405b9aa963386b9c501e8d65b6d406a7d0717508c38",
  "guide.html": "6cafc28edc3e865f064b4a8fe0c363e2ded1199fe847589b1e13a8bac88cf795",
  "icon-192.png": "14cac8fd0b808befd2aa0ca6810305e08513de2609c1368eae57caa1ba698408",
  "icon.svg": "fdfbb7f719782cff4472eb8fd8d0276264f43135fd8f6b5bfb61c0c4cbb233b0",
  "index.html": "7f75e23f1dcf86a2bcab1d3bba9dafe1f8331c4d7106372c112ddbb54a4915cf",
  "manifest-en.webmanifest": "cc69e52de28226de41e73bc1d78ae52cef0b24c56d74c8199200025d2a238fc4",
  "manifest.webmanifest": "82c621d2948d3d91150a4c6298fa95be1de1bd5b0927160b4aeb377a37e28e7c",
  "privacy.html": "a349e0417b3f49b7dc054a66ef8bd02513d67304510fa838b526931dd1e7106c",
  "src/ai.js": "76b71e6e103ec4eb9572d9ae2d17a8b5d6433b81cbbd64aa11e9ada6fa5af5f3",
  "src/analytics.js": "54711664f8f94cd5ab169087f302cd0a7fd53907f1e52e2081e4c5351f92ede1",
  "src/art.js": "4245d63f2e7d492e0a011131e63de88c522958b846db6e4fe27ef1ac98e8eba6",
  "src/audio.js": "59e92a7d1f73cec98f591a85ee2bdfb890fd4202fcd6d22b54d29d6fdd05f28b",
  "src/config.js": "f16e7bcd942c1b014bc4684d1cb5ae0e11b80c240e6a60201f93851aa8786a32",
  "src/daily.js": "a997a8cae67c56d28ec61ae884208ff79166822f197e4b0f2423dd9fe8dbcca4",
  "src/data.js": "556330d209e8476ba913b1a9b0c9374d06ef81ffe8697674c18e6ad3c82bd782",
  "src/engine.js": "5846f8391eb07a9824e453909fc557cdff8e174674661fdea5ab82081ccc2dc1",
  "src/graphics.js": "bdd15f2d26da8e93027f8f84b76bfebbd4a8ad4de694337497ff84ac8cecf4f3",
  "src/i18n.js": "1f001172b906aee17cab783f8f7a00e95657faa66c27e7e5489a771f3e3aa051",
  "src/input.js": "1394142950ed1c8fadfcde400eda38644287bd112dd6aa5c5d544b961fdae43f",
  "src/install.js": "a0247c8b09e0935bee0dde3f1be87e4f32a2bc59c3afaf2f77309bff4cc39118",
  "src/log.js": "29f036d61f3d42c5a157614863c657510ea48a72b520d00fd34b35f1f5fa43e3",
  "src/main.js": "0e8c4a3eaebf4358d1d945218e95897e50611320365a9d481d3d5fb83e768cf5",
  "src/recipes.js": "00afeaf61fd9499dd29f2fef0865307ba56ade916fd67be0d600a7f69a2bacf8",
  "src/render.js": "e36a52c44fe1f187ebe4c23e74cd74e59e72aacebd978962a565001c81feb14a",
  "src/render3d.js": "e11c743a1144f5673257e66b7775218bded53d1dceb7b07449686f85085885db",
  "src/run.js": "8f2d40e0405af4298f6898d6418b20f044ceea70aac4ea11828b31ee9e335375",
  "src/storage.js": "3123477a0eda012dba2d2c76da090de9685af8b08eca7386335ef02f98a241e0",
  "src/worlds3d.js": "3a6c2af55bcbca624bd8e8d157bfdf1af8cdbafd7464dfa7e2cf18a22c945fc4",
  "styles.css": "8fc0266250bcfc3899ab77a9d14a426aeec6dc7ecbfe70375d3c4bdab31eed46"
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
