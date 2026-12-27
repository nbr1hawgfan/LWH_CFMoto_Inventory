/* Lets the phone version open with no signal. Keeps the app's own files only; inventory is kept separately by mobile.js.
   Raise V with every release, along with the ?v= numbers in index.html and below. */
const V = "1.2.1", CACHE = "cfmoto-m-" + V, WAIT = 4000;
const SHELL = ["./", "manifest.json", "mobile.css?v=" + V, "mobile.js?v=" + V, "../config.js", "../brain.js", "../units.js", "../voice.js", "../training-core.js", "../geo/us-map.json",
  "../assets/js/scanner.js", "../assets/js/zxing/zxing-reader.js", "../assets/js/zxing/zxing_reader.wasm", "../icons/icon-192.png",
  ...["display-latin-800-normal", "display-latin-900-normal", "display-latin-900-italic", "text-latin-400-normal", "text-latin-700-normal"].map((f) => `../assets/fonts/red-hat-${f}.woff2`)];
let slow = 0;   // after one request hangs, use the saved files straight away for a while
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("cfmoto-m-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const r = e.request, page = r.mode === "navigate"; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const box = await caches.open(CACHE), saved = await box.match(page ? "./" : r), net = fetch(r).then((x) => { slow = 0; if (x.ok && x.status === 200) box.put(page ? "./" : r, x.clone()).catch(() => {}); return x; });
    if (!saved) return net; net.catch(() => {}); if (Date.now() < slow) return saved;
    return Promise.race([net.then((x) => (x.ok ? x : saved)).catch(() => saved), new Promise((ok) => setTimeout(() => { slow = Date.now() + 20000; ok(saved); }, WAIT))]);
  })());
});
