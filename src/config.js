// Build-time settings. umamiWebsiteId is public (it is visible in any page
// that uses Umami), not a secret. Empty = anonymous statistics are off.
// Umami Cloud, EU region (the region belongs to the website, the host is shared).
// Sent only from https pages (GitHub Pages, the Android app), never from local
// development or tests on http://localhost.
(function (SW) {
  'use strict';
  SW.config = Object.freeze({
    version: '0.1.0',
    umamiHost: 'https://cloud.umami.is',
    umamiWebsiteId: '3a2d3c02-2d85-4d75-89ab-e1fde1dded01',
  });
})((globalThis.SW = globalThis.SW || {}));
