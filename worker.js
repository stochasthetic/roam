const embeddedShell = null;
const name = "roam-BUILD";
const fontsCache = "roam-fonts-v1";
const lazyCache = "roam-lazy-v1";
const files = new Map(
  ASSETS.map(([path, integrity]) => [
    new URL(path, self.registration.scope).href,
    integrity,
  ]),
);
const lazyFiles = new Map(
  LAZY_ASSETS.map(([path, integrity]) => [
    new URL(path, self.registration.scope).href,
    integrity,
  ]),
);
const scopeUrl = new URL(self.registration.scope);
const fontPrefix = new URL("./maps/fonts/", self.registration.scope).pathname;
const bypassPaths = new Set([
  new URL("./events", self.registration.scope).pathname,
  new URL("./health", self.registration.scope).pathname,
  new URL("./hub-manifest.json", self.registration.scope).pathname,
  new URL("./import", self.registration.scope).pathname,
  new URL("./maps/status", self.registration.scope).pathname,
]);

// Never promote an incomplete release or reuse an HTTP-cached response from an old build.
const request = (url, integrity) =>
  new Request(url, { cache: "reload", integrity });

async function matchesIntegrity(response, integrity) {
  if (!integrity.startsWith("sha256-")) return false;
  const expected = integrity.slice(7);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await response.clone().arrayBuffer(),
  );
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (let i = 0; i < bytes.length; i++)
    binary += String.fromCharCode(bytes[i]);
  return btoa(binary) === expected;
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);
      const prevKeys = (await caches.keys()).filter(
        (key) =>
          key.startsWith("roam-") &&
          key !== name &&
          key !== fontsCache &&
          key !== lazyCache,
      );
      const prevCaches = await Promise.all(prevKeys.map((k) => caches.open(k)));
      await Promise.all(
        Array.from(files, async ([url, integrity]) => {
          const existing = await cache.match(url);
          if (existing && (await matchesIntegrity(existing, integrity))) return;
          for (const prev of prevCaches) {
            const hit = await prev.match(url);
            if (hit && hit.ok && (await matchesIntegrity(hit, integrity))) {
              await cache.put(url, hit.clone());
              return;
            }
          }
          const response =
            embeddedShell && url === scopeUrl.href
              ? new Response(embeddedShell.html, {
                  headers: {
                    "Content-Type": "text/html; charset=utf-8",
                    "Content-Security-Policy": embeddedShell.policy,
                    "Referrer-Policy": "no-referrer",
                  },
                })
              : await fetch(request(url, integrity));
          if (!response.ok) throw new Error("Precache failed: " + url);
          await cache.put(url, response);
        }),
      );
      await self.skipWaiting();
    })(),
  ),
);

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith("roam-") &&
              key !== name &&
              key !== fontsCache &&
              key !== lazyCache,
          )
          .map((key) => caches.delete(key)),
      );
      if (keys.includes(lazyCache)) {
        const lCache = await caches.open(lazyCache);
        const lKeys = await lCache.keys();
        await Promise.all(
          lKeys
            .filter((req) => !lazyFiles.has(req.url))
            .map((req) => lCache.delete(req)),
        );
      }
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (event.request.headers.has("range")) return;
  const url = new URL(event.request.url);
  if (url.origin !== scopeUrl.origin) return;
  if (bypassPaths.has(url.pathname) || url.pathname.endsWith(".pmtiles"))
    return;

  if (url.pathname.startsWith(fontPrefix) && url.pathname.endsWith(".pbf")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(fontsCache);
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const response = await fetch(event.request);
        if (response.ok && response.status === 200) {
          await cache.put(event.request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  if (event.request.mode === "navigate" && url.pathname === scopeUrl.pathname) {
    url.search = "";
  }

  const integrity = files.get(url.href);
  if (integrity) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(name);
        const hit = await cache.match(url.href);
        if (hit) return hit;
        const response = await fetch(request(url.href, integrity));
        if (response.ok && response.status === 200) {
          await cache.put(url.href, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  const lazyIntegrity = lazyFiles.get(url.href);
  if (lazyIntegrity) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(lazyCache);
        const hit = await cache.match(url.href);
        if (hit) return hit;
        const response = await fetch(request(url.href, lazyIntegrity));
        if (response.ok && response.status === 200) {
          await cache.put(url.href, response.clone());
        }
        return response;
      })(),
    );
  }
});
