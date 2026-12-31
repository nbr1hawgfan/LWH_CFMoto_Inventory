/* Caches the app shell only. Inventory and count data always come live from the server. */
const CACHE = "cfmoto-inv-v5.4.0";
const SHELL = ["./", "index.html", "styles.css", "cfmoto.css", "cfmoto.js", "hub.css", "brain.js", "units.js", "hub.js", "voice.js", "dealers.js", "carriers.js", "locations.js", "geo/us-map.json", "geo/places.json", "training-core.js", "training.js", "training.html", "tools/tools.css", "tools/tools.js", "tools/distance.js", "tools/cube.js", "tools/forklift.js", "tools/loadplan.js", "assets/js/qrcode.js", "assets/js/pdf-lib.min.js", "assets/js/scanner.js", "assets/js/zxing/zxing-reader.js", "assets/js/zxing/zxing_reader.wasm", "assets/forms/vtta-form.pdf", "app.js", "counts.js", "print.js", "tags.js", "users.js", "history.js", "photos.js", "orders.js", "bols.js", "config.js", "manifest.json", "assets/js/JsBarcode.all.min.js", "assets/js/jszip.min.js",
               "assets/fonts/inter-latin-400-normal.woff2", "assets/fonts/inter-latin-500-normal.woff2", "assets/fonts/inter-latin-600-normal.woff2",
               "assets/fonts/inter-latin-700-normal.woff2", "assets/fonts/oswald-latin-600-normal.woff2",
               "assets/fonts/red-hat-display-latin-800-normal.woff2", "assets/fonts/red-hat-display-latin-900-normal.woff2", "assets/fonts/red-hat-display-latin-900-italic.woff2",
               "assets/fonts/red-hat-text-latin-400-normal.woff2", "assets/fonts/red-hat-text-latin-500-normal.woff2", "assets/fonts/red-hat-text-latin-700-normal.woff2",
               "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // API, weather + CDN go straight to network
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request)));
});
