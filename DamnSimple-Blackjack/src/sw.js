const CACHE_NAME = "ds-blackjack-v2";
const APP_SHELL = [
    "./",
    "./index.html",
    "./bundle.js",
    "./manifest.webmanifest",
    "./assets/icons/icon.svg",
    "./assets/lib/elements.cardmeister.full.js",
    "./assets/font/Rye-Regular.ttf",
    "./assets/font/Yellowtail-Regular.ttf",
    "./assets/font/Righteous-Regular.ttf",
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key !== CACHE_NAME)
                        .map((key) => caches.delete(key))
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") {
        return;
    }
    let requestUrl;
    try {
        requestUrl = new URL(event.request.url);
    } catch {
        return;
    }
    if (requestUrl.origin !== self.location.origin) {
        return;
    }
    if (requestUrl.pathname.startsWith("/api/") || requestUrl.pathname.startsWith("/ws")) {
        return;
    }
    event.respondWith(
        caches
            .match(event.request)
            .then((cached) => cached || fetch(event.request))
    );
});
