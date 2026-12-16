// The game moved to another address. Browsers keep records per address, so take
// them along in the part of the link that never reaches a server. The game
// stores them only if it has none of its own, after checking them.
'use strict';
(async (game) => {
  const { to: path, plays } = document.documentElement.dataset;
  let hash = location.hash;
  // Only the game itself can store records. Other pages, such as an invitation to a room, get the link as it is.
  if (plays !== undefined) {
    try {
      const save = JSON.parse(localStorage.getItem(game.key));
      if (save) hash = '#move=' + encodeURIComponent(JSON.stringify({ save, hash }));
    } catch {
      // Storage is blocked or damaged: nothing to take.
    }
  }
  // The stored copy of the game would keep opening here. Remove only what is ours.
  const clean = async () => {
    const registration = await navigator.serviceWorker?.getRegistration(game.base);
    if (registration && new URL(registration.scope).pathname === game.base) await registration.unregister();
    for (const name of await caches.keys()) if (name.startsWith(game.caches)) await caches.delete(name);
  };
  await Promise.race([clean().catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
  location.replace(game.to + path + location.search + hash);
})({"base":"/salad-war-site/","to":"https://salad.messylunch.com/","key":"salad-war:save","caches":"salad-war-"});
