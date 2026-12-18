const scope = new URL(self.registration.scope);
const cachePrefix = `american-immigration-history-${scope.pathname}-`;
const cacheName = `${cachePrefix}8`;
const shellFiles = [
  './',
  'year/',
  'state/',
  'sources/',
  'sources/guides/',
  'about/',
  'styles.css',
  'app.js',
  'year-data.js',
  'record-data.js',
  'sources.js',
  'archive-search.js',
  'pwa.js',
  'manifest.webmanifest',
  'assets/emblem.svg',
  'assets/app-icon-180.png',
  'assets/app-icon-192.png',
  'assets/app-icon-512.png',
  'assets/ellis-arrivals.jpg',
  'assets/camp-pendleton-1975.jpg',
  'assets/citizenship-ceremony.jpg',
  'assets/ellis-inspection.jpg',
  'assets/ellis-island-1907.jpg',
  'assets/fort-caroline.jpg',
  'assets/palace-governors.jpg',
  'assets/castle-garden.jpg',
  'assets/summit-tunnel.jpg',
  'assets/angel-island.jpg',
  'assets/mariel-boatlift.jpg',
  'assets/military-naturalization-2004.jpg',
  'assets/constitution-day.jpg',
  'assets/map-license.txt',
  'assets/records.json',
  'assets/contemporary-milestones.json',
  'assets/contemporary-state-links.json',
  'assets/source-register.json',
  'assets/us-state-labels.json',
  'assets/us-states.json',
];
const root = scope.href;
const shellURLs = new Set(shellFiles.map((path) => new URL(path, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...shellURLs]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  url.search = '';
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const isNavigation = request.mode === 'navigate';
  const relativePath = url.pathname.slice(scope.pathname.length);
  const isYearPage = isNavigation && /^year\/\d{4}\/(?:index\.html)?$/.test(relativePath);
  const isStatePage = isNavigation && /^state\/\d{4}\/(?:index\.html)?$/.test(relativePath);
  const isSourcePage = isNavigation && /^sources\/(?:[a-z0-9-]+\/)+$/.test(relativePath);
  const isSourceListing = isSourcePage && /^sources\/(?:(?:colonial|state)\/)?(?:page\/\d+\/)?$/.test(relativePath);
  const isHome = isNavigation && relativePath === 'index.html';
  const key = isHome ? root : url.href;
  if (!shellURLs.has(key) && !isYearPage && !isStatePage && !isSourcePage) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    let response;
    try {
      response = await fetch(request);
    } catch {
      const fallback = isYearPage || isStatePage ? root : isSourceListing ? new URL("sources/", scope).href : null;
      return (await cache.match(key)) || (fallback && await cache.match(fallback)) || Response.error();
    }

    if (response.status === 200 && !response.redirected) {
      await cache.put(key, response.clone()).catch(() => {});
    }
    return response;
  })());
});
