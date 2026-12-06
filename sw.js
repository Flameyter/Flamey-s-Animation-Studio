/* Flamey's Animation Studio as an app (v10.41): this keeps a copy of the studio so it opens without internet.
   The studio itself is fetched fresh every time there is internet (so updates from GitHub show right away) and the
   saved copy is only used when there isn't. Fonts and the libraries the studio loads are kept after the first time. */
const C = "fas-app-1"; /* v2 (v10.68): the studio page is always checked with GitHub, never taken from the browser's own cache */
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches
      .open(C)
      .then((c) => c.addAll(["./", "./icon.png", "./icon-192.png", "./manifest.webmanifest"]))
      .catch(() => {}),
  );
});
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
const keep = (r, res) => {
  if (res && (res.ok || res.type === "opaque")) {
    const cp = res.clone();
    caches.open(C).then((c) => c.put(r, cp));
  }
  return res;
};
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin === location.origin) {
    e.respondWith(
      fetch(r.mode === "navigate" || /\/(index\.html)?$/.test(u.pathname) ? new Request(r.url, { cache: "no-cache", credentials: "same-origin" }) : r)
        .then((res) => keep(r.mode === "navigate" ? new Request("./") : r, res))
        .catch(() => caches.match(r, { ignoreSearch: true }).then((m) => m || caches.match("./"))),
    );
  } else if (/^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)$/.test(u.host)) {
    e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => keep(r, res))));
  }
});
