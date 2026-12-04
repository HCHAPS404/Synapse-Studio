// Service worker of SYNAPSE Studio: the IDE and the virtual lab work offline after the
// first visit (web rule "the virtual lab must work offline"). Static assets are served
// cache-first; pages network-first with the cached copy as the fallback. The Core API is
// never cached.
const VERSION = "synapse-v2";
const PAGES = ["/projects", "/ide", "/lab", "/login"];
const STATIC = [/^\/_next\/static\//, /^\/(engine|compiler|monaco|models|targets|scenes)\//, /\.(woff2|png|svg|ico|webmanifest)$/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(PAGES))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (STATIC.some((re) => re.test(url.pathname))) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit ?? caches.match("/projects"))),
    );
  }
});
