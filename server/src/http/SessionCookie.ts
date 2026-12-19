/** Name of the host-only session cookie. */
export const SESSION_COOKIE_NAME = "dsb_session";

export interface SessionCookieOptions {
    readonly secure: boolean;
    readonly maxAgeSeconds: number;
}

function isInvalidCookieCharacter(character: string): boolean {
    const code = character.charCodeAt(0);
    return character === ";" || character === "," || code <= 0x20 || code === 0x7f;
}

function assertCookieValue(value: string): void {
    if (value.length === 0 || [...value].some(isInvalidCookieCharacter)) {
        throw new RangeError("Session token contains invalid cookie characters.");
    }
}

function assertMaxAgeSeconds(maxAgeSeconds: number): void {
    if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 0) {
        throw new RangeError("maxAgeSeconds must be a non-negative safe integer.");
    }
}

function buildSessionCookie(value: string, maxAgeSeconds: number, secure: boolean): string {
    const parts = [
        `${SESSION_COOKIE_NAME}=${value}`,
        `Max-Age=${maxAgeSeconds}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Strict",
    ];
    if (secure) {
        parts.push("Secure");
    }
    return parts.join("; ");
}

/**
 * Formats the session cookie. It deliberately has no Domain attribute so the browser keeps it
 * host-only and does not share it with subdomains.
 */
export function formatSessionCookie(token: string, options: SessionCookieOptions): string {
    assertCookieValue(token);
    assertMaxAgeSeconds(options.maxAgeSeconds);
    return buildSessionCookie(token, options.maxAgeSeconds, options.secure);
}

/** Formats a cookie that instructs the browser to delete the session cookie immediately. */
export function formatClearedSessionCookie(secure: boolean): string {
    return buildSessionCookie("", 0, secure);
}

/** Reads the session token from a Cookie header, or returns null when it is absent or empty. */
export function parseSessionCookie(cookieHeader: string | undefined): string | null {
    if (cookieHeader === undefined || cookieHeader.length === 0) {
        return null;
    }
    for (const segment of cookieHeader.split(";")) {
        const trimmed = segment.trim();
        const equalsIndex = trimmed.indexOf("=");
        if (equalsIndex === -1) {
            continue;
        }
        const name = trimmed.slice(0, equalsIndex).trim();
        if (name !== SESSION_COOKIE_NAME) {
            continue;
        }
        const value = trimmed.slice(equalsIndex + 1).trim();
        return value.length > 0 ? value : null;
    }
    return null;
}
