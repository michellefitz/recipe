/**
 * Minimal service worker. It makes the app installable, shows something other
 * than the browser's offline page when there's no signal, and keeps recipe
 * photos so the book doesn't repaint from scratch every time you open it.
 *
 * Recipe data is deliberately never cached. A stale ingredient list is worse
 * than an error message when you're halfway through cooking from it — and the
 * whole point of the log is trusting what it says. Photos are the exception,
 * and a safe one: a photo is written once under an ID that never points at
 * anything else, so a cached copy can't go stale.
 */

const CACHE = "recipes-shell-v1";
const PHOTOS = "recipes-photos-v1";
const KEEP = [CACHE, PHOTOS];
const OFFLINE_URL = "/offline.html";

/** Roughly a few hundred photos — more than the book is likely to hold. */
const MAX_PHOTOS = 300;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !KEEP.includes(key)).map((key) => caches.delete(key))),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/photos/")) {
    event.respondWith(photoFromCache(request));
    return;
  }

  if (request.mode !== "navigate") return;

  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(OFFLINE_URL);
      return cached ?? Response.error();
    }),
  );
});

async function photoFromCache(request) {
  const cache = await caches.open(PHOTOS);

  const hit = await cache.match(request);
  if (hit) return hit;

  const response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone()).then(() => trimPhotos(cache));
  }
  return response;
}

/** Oldest-first eviction. Cache insertion order is stable, so keys() is enough. */
async function trimPhotos(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_PHOTOS) return;
  await Promise.all(keys.slice(0, keys.length - MAX_PHOTOS).map((key) => cache.delete(key)));
}
