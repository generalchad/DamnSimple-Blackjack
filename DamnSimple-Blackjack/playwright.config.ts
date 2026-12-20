import { defineConfig } from "@playwright/test";

/** Installed Edge on Windows; Playwright's Chromium elsewhere. `DSB_E2E_BROWSER_CHANNEL=""` forces Chromium. */
function resolveChannel(): string | undefined {
    const override = process.env.DSB_E2E_BROWSER_CHANNEL;
    if (override !== undefined) {
        return override === "" ? undefined : override;
    }
    return process.platform === "win32" ? "msedge" : undefined;
}

export default defineConfig({
    testDir: "./e2e",
    workers: 1,
    fullyParallel: false,
    retries: 0,
    timeout: 90_000,
    expect: { timeout: 15_000 },
    outputDir: "../tmp/playwright-results",
    reporter: [["list"]],
    use: {
        viewport: { width: 1440, height: 810 },
        headless: process.env.DSB_E2E_HEADED !== "1",
        channel: resolveChannel(),
        launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
        // Traces and screenshots could capture cookies and recovery codes.
        trace: "off",
        video: "off",
        screenshot: "off",
    },
});
