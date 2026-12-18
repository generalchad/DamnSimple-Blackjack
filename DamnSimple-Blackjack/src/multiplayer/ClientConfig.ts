// src/multiplayer/ClientConfig.ts
export const MULTIPLAYER_URL_META_NAME = "dsb-multiplayer-url";

function hasUnsafeCharacters(value: string): boolean {
    return /[\s\\?#]/.test(value) || Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
}

// Check the original path before URL can silently resolve dot segments.
function hasUnsafePathSegment(path: string): boolean {
    return path.split("/").some((segment) => {
        const decoded = decodeURIComponent(segment);
        return decoded === "." || decoded === ".." || decoded.includes("/") || hasUnsafeCharacters(decoded);
    });
}

/** A blank setting disables multiplayer. A single slash enables it at the site root. */
export function resolveMultiplayerServiceUrl(metaContent?: string | null, envFallback?: string): string | null {
    const candidate = metaContent?.trim() || envFallback?.trim();
    if (!candidate || hasUnsafeCharacters(candidate)) return null;

    try {
        if (candidate.startsWith("/")) {
            if (candidate.startsWith("//") || hasUnsafePathSegment(candidate)) return null;
            return candidate.replace(/\/+$/, "") || "/";
        }

        const authority = /^https?:\/\/[^/]+/i.exec(candidate);
        if (!authority || authority[0].includes("@") || hasUnsafePathSegment(candidate.slice(authority[0].length))) {
            return null;
        }
        const url = new URL(candidate);
        return url.origin + url.pathname.replace(/\/+$/, "");
    } catch {
        return null;
    }
}

/** Reads the browser meta tag, falling back to the build-time environment URL. */
export function getMultiplayerServiceUrl(): string | null {
    let metaContent: string | null = null;
    if (typeof document !== "undefined") {
        const metaTag = document.querySelector(`meta[name="${MULTIPLAYER_URL_META_NAME}"]`);
        metaContent = metaTag ? metaTag.getAttribute("content") : null;
    }
    return resolveMultiplayerServiceUrl(metaContent, process.env.DSB_MULTIPLAYER_URL);
}

/** Builds the matching ws/wss URL, placing /ws under any configured base path. */
export function buildWebSocketUrl(baseUrl: string, pageOrigin: string): string {
    const resolvedBase = resolveMultiplayerServiceUrl(baseUrl, "");
    if (resolvedBase === null) {
        throw new TypeError(`Invalid multiplayer service URL: ${baseUrl}`);
    }
    const url = resolvedBase.startsWith("/") ? new URL(resolvedBase, pageOrigin) : new URL(resolvedBase);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new TypeError("Expected an HTTP or HTTPS origin");
    }
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = url.pathname === "/" ? "/ws" : url.pathname + "/ws";
    return url.href;
}
