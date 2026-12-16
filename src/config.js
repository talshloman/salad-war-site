// Build-time settings. umamiWebsiteId is public (it is visible in any page
// that uses Umami), not a secret. Empty = anonymous statistics are off.
// Umami Cloud, EU region (the region belongs to the website, the host is shared).
// Sent only from https pages (GitHub Pages, the Android app), never from local
// development or tests on http://localhost.
(function (SW) {
  'use strict';
  SW.config = Object.freeze({
    version: '0.1.0',
    siteUrl: 'https://talshloman.github.io/salad-war-site/', // in the text a player chooses to share
    umamiHost: 'https://cloud.umami.is',
    umamiWebsiteId: '3a2d3c02-2d85-4d75-89ab-e1fde1dded01',
    // Unfinished features. false = players never see them.
    features: Object.freeze({
      worlds: true, // 3D worlds with their own rule
    }),
  });

  // To try one that is off: npm start, then add ?worlds to the address.
  // Only on http://localhost. The site and the Android app (https://localhost) ignore it.
  SW.feature = (name, loc = globalThis.location) => {
    if (SW.config.features[name] === true) return true;
    if (!loc || loc.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(loc.hostname)) return false;
    return Object.hasOwn(SW.config.features, name) && new URLSearchParams(loc.search).has(name);
  };
})((globalThis.SW = globalThis.SW || {}));
