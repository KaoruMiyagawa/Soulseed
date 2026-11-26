const prefix = "soulseed-mobile-";
const cacheName = prefix + "__CACHE_VERSION__";
const files = "__PRECACHE_FILES__";
const scope = self.registration.scope;
const shell = new URL("index.html", scope).href;
const assets = new Set(files.map((file) => new URL(file, scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...assets])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const path = new URL(scope).pathname;
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && (url.pathname === path || url.href === shell)) {
    event.respondWith(fetch(request).catch(() => caches.open(cacheName).then((cache) => cache.match(shell))));
  } else if (assets.has(url.href)) {
    // These exact URLs belong to the static app bundle. Preview hosts may add Vary: Origin.
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      (await cache.match(url.href, { ignoreVary: true })) ?? fetch(request)));
  }
});
