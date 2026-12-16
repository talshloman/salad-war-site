// Replaces the stored copy of the game at its old address. A game that is open
// keeps its files until it ends; the next page comes from the network and leads
// to the new address. Without a connection the stored game still opens.
'use strict';
const game = {"base":"/salad-war-site/","to":"https://salad.messylunch.com/","key":"salad-war:save","caches":"salad-war-"};

self.addEventListener('install', () => self.skipWaiting());
// The eggs page asks for the version, and reloads when it is not its own and nobody is playing.
self.addEventListener('message', (event) => event.data === 'version' && event.ports[0]?.postMessage('moved'));

async function stored(url) {
  const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
  for (const name of await caches.keys()) {
    if (!name.startsWith(game.caches)) continue;
    const hit = await (await caches.open(name)).match(new URL(file, url.origin).href);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(game.base)) return;
  if (request.mode === 'navigate') event.respondWith(fetch(url.href, { cache: 'no-cache' }).catch(async () => (await stored(url)) ?? Response.error()));
  else event.respondWith(stored(url).then((hit) => hit ?? fetch(request)));
});
