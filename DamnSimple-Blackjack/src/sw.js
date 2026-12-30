const CACHE_NAME = "ds-blackjack-__BUILD_ID__";
const APP_SHELL = [
    "./",
    "./index.html",
    "./bundle.js",
    "./manifest.webmanifest",
    "./assets/icons/icon.svg",
    "./assets/lib/elements.cardmeister.full.js",
    "./assets/font/Rye-Regular.ttf",
    "./assets/font/Limelight-Regular.ttf",
    "./assets/font/Monoton-Regular.ttf",
    "./assets/font/Chango-Regular.ttf",
    "./assets/font/Yellowtail-Regular.ttf",
    "./assets/font/Righteous-Regular.ttf",
    /* __GAME_FILES__ */
];

// Live service traffic, also when the service sits under a subpath of the site.
function isMultiplayerRoute(pathname) {
    return pathname.includes("/api/") || pathname === "/ws" || pathname.endsWith("/ws") || pathname.includes("/ws/");
}

function isNavigationOrIndexRequest(request, requestUrl) {
    return request.mode === "navigate" || requestUrl.pathname.endsWith("/index.html");
}

/** Finds a saved file, in this version if it is there. A page still running the version before asks for its files too. */
function findSaved(request) {
    return caches.match(request, { cacheName: CACHE_NAME }).then((saved) => saved || caches.match(request));
}

function fetchNavigation(request) {
    return fetch(request)
        .then((response) => {
            if (response.ok) {
                const copy = response.clone();
                // Wait for the cache update, but never let a cache error trigger the offline fallback.
                return caches
                    .open(CACHE_NAME)
                    .then((cache) => cache.put("./index.html", copy))
                    .catch(() => undefined)
                    .then(() => response);
            }
            return response;
        })
        .catch(() => findSaved("./index.html").then((cached) => cached || findSaved(request)));
}

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) =>
                Promise.all(
                    APP_SHELL.map((url) =>
                        fetch(new Request(url, { cache: "reload" })).then((response) => {
                            if (!response.ok) {
                                // Do not cache auth/error responses (such as 401 behind Basic Auth).
                                throw new Error(`Failed to cache ${url}: ${response.status}`);
                            }
                            return cache.put(url, response);
                        }),
                    ),
                ),
            )
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => {
                // Oldest first. The newest of them stays: a page opened before this update loads each game's file
                // only when its player goes to that game, and the site no longer has it.
                const earlier = keys.filter((key) => key !== CACHE_NAME);
                return Promise.all(earlier.slice(0, -1).map((key) => caches.delete(key)));
            })
            .then(() => self.clients.claim()),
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
    if (isMultiplayerRoute(requestUrl.pathname)) {
        return;
    }
    if (isNavigationOrIndexRequest(event.request, requestUrl)) {
        event.respondWith(fetchNavigation(event.request));
        return;
    }
    event.respondWith(findSaved(event.request).then((cached) => cached || fetch(event.request)));
});
