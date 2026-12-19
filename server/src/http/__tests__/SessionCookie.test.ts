import {
    formatClearedSessionCookie,
    formatSessionCookie,
    parseSessionCookie,
    SESSION_COOKIE_NAME,
} from "../SessionCookie";

describe("SessionCookie", () => {
    it("formats a host-only session cookie without Secure on http", () => {
        const cookie = formatSessionCookie("abc-123", { secure: false, maxAgeSeconds: 3600 });

        expect(SESSION_COOKIE_NAME).toBe("dsb_session");
        expect(cookie).toBe("dsb_session=abc-123; Max-Age=3600; Path=/; HttpOnly; SameSite=Strict");
        expect(cookie).not.toContain("Domain");
        expect(cookie).not.toContain("Secure");
    });

    it("appends Secure when configured", () => {
        expect(formatSessionCookie("abc-123", { secure: true, maxAgeSeconds: 60 })).toBe(
            "dsb_session=abc-123; Max-Age=60; Path=/; HttpOnly; SameSite=Strict; Secure",
        );
    });

    it("formats a cleared cookie with Max-Age=0", () => {
        expect(formatClearedSessionCookie(false)).toBe("dsb_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict");
        expect(formatClearedSessionCookie(true)).toBe(
            "dsb_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict; Secure",
        );
    });

    it("parses the session token from a Cookie header", () => {
        expect(parseSessionCookie(undefined)).toBeNull();
        expect(parseSessionCookie("")).toBeNull();
        expect(parseSessionCookie("other=value")).toBeNull();
        expect(parseSessionCookie("other=value; dsb_session=token-123; last=1")).toBe("token-123");
        expect(parseSessionCookie("dsb_session=token-123")).toBe("token-123");
        expect(parseSessionCookie("dsb_session=")).toBeNull();
    });

    it("rejects empty or unsafe tokens and invalid max ages", () => {
        expect(() => formatSessionCookie("", { secure: false, maxAgeSeconds: 1 })).toThrow(RangeError);
        expect(() => formatSessionCookie("bad;token", { secure: false, maxAgeSeconds: 1 })).toThrow(RangeError);
        expect(() => formatSessionCookie("token", { secure: false, maxAgeSeconds: -1 })).toThrow(RangeError);
    });
});
