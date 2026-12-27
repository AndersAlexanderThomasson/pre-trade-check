/* Offline-Hülle für GitHub Pages. Netzwerk zuerst, sonst Cache. */
const CACHE = "pretrade-pages-v1";
const FILES = [
  "./",
  "index.html",
  "404/index.html",
  "404.html",
  "_next/static/chunks/151-fcf34c2f1aa61dfa.js",
  "_next/static/chunks/255-3be257b99a73197c.js",
  "_next/static/chunks/4bd1b696-c023c6e3521b1417.js",
  "_next/static/chunks/619-ba102abea3e3d0e4.js",
  "_next/static/chunks/733-1976e834de7a08f1.js",
  "_next/static/chunks/968-15565beed0baa764.js",
  "_next/static/chunks/app/_not-found/page-9a893390d6bfa00f.js",
  "_next/static/chunks/app/auswertung/page-4ad1d6859b3046ae.js",
  "_next/static/chunks/app/baseline/page-4312eaf405603aa9.js",
  "_next/static/chunks/app/check-in/page-af3706f2f6b70ca1.js",
  "_next/static/chunks/app/journal/page-d91266a0c0d7b985.js",
  "_next/static/chunks/app/layout-18e0a735c3f5b158.js",
  "_next/static/chunks/app/page-0020aede03b6a778.js",
  "_next/static/chunks/framework-acd67e14855de5a2.js",
  "_next/static/chunks/main-app-a6d81a97f1b34e52.js",
  "_next/static/chunks/main-b3069d3ebf702f24.js",
  "_next/static/chunks/pages/_app-7d307437aca18ad4.js",
  "_next/static/chunks/pages/_error-cb2a52f75f2162e2.js",
  "_next/static/chunks/polyfills-42372ed130431b0a.js",
  "_next/static/chunks/webpack-09676b4ff790adb6.js",
  "_next/static/css/1ea5c88d68a597b8.css",
  "_next/static/xt5RHaQJ4RG3ObvrZXzqn/_buildManifest.js",
  "_next/static/xt5RHaQJ4RG3ObvrZXzqn/_ssgManifest.js",
  "auswertung/index.html",
  "auswertung/index.txt",
  "baseline/index.html",
  "baseline/index.txt",
  "check-in/index.html",
  "check-in/index.txt",
  "favicon.ico",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "index.txt",
  "journal/index.html",
  "journal/index.txt",
  "manifest.json"
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match("./") || caches.match("index.html")),
      ),
  );
});
