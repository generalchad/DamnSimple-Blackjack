import { Browser, Page, expect, test } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import { FlatMotion } from "../src/casino/motion/FlatMotion";
import { fingerprintOfShots, poolBreak } from "../src/casino/motion/__tests__/fixtures/RandomShots";

const SOURCE = path.resolve(__dirname, "../src");
const SHOTS = "casino/motion/__tests__/fixtures/RandomShots";
const MOTION = "casino/motion/FlatMotion";
const SHOT_COUNT = 2000;

interface MotionModules {
    readonly fingerprintOfShots: typeof fingerprintOfShots;
    readonly poolBreak: typeof poolBreak;
    readonly FlatMotion: typeof FlatMotion;
}

/** The compiled code of a module and of all it imports, by its path in `src/`. */
function compile(name: string, compiled = new Map<string, string>()): Map<string, string> {
    if (!compiled.has(name)) {
        const { outputText } = ts.transpileModule(fs.readFileSync(path.join(SOURCE, `${name}.ts`), "utf8"), {
            compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
        });
        const code = outputText.replace(/require\("(\.[^"]+)"\)/g, (_call, relative: string) => {
            return `require("${path.posix.join(path.posix.dirname(name), relative)}")`;
        });
        compiled.set(name, code);
        for (const [, imported] of code.matchAll(/require\("([^"]+)"\)/g)) {
            compile(imported, compiled);
        }
    }
    return compiled;
}

/** Puts the simulator into an empty page as `flatMotion`. */
async function loadSimulator(page: Page): Promise<void> {
    const modules = [...compile(SHOTS)].map(
        ([name, code]) => `${JSON.stringify(name)}: (require, exports) => {${code}\n}`,
    );
    await page.addScriptTag({
        content: `{
            const modules = {${modules.join(",\n")}};
            const loaded = {};
            const load = (name) => {
                if (loaded[name] === undefined) {
                    loaded[name] = {};
                    modules[name](load, loaded[name]);
                }
                return loaded[name];
            };
            window.flatMotion = { ...load("${SHOTS}"), ...load("${MOTION}") };
        }`,
    });
}

/** Plays the shots in the page, and times the fastest of a few pool breaks. */
const playShots = (page: Page): Promise<{ fingerprint: number; breakMs: number }> =>
    page.evaluate((count) => {
        const { flatMotion } = window as unknown as { flatMotion: MotionModules };
        const { surface, pieces } = flatMotion.poolBreak();
        const times = Array.from({ length: 10 }, () => {
            const start = performance.now();
            new flatMotion.FlatMotion(surface, pieces).run(60);
            return performance.now() - start;
        });
        return { fingerprint: flatMotion.fingerprintOfShots(count, 1), breakMs: Math.min(...times) };
    }, SHOT_COUNT);

async function expectSameShots(page: Page): Promise<void> {
    await loadSimulator(page);
    const { fingerprint, breakMs } = await playShots(page);
    console.log(`A pool break took ${breakMs.toFixed(1)} ms.`);
    expect(fingerprint).toBe(fingerprintOfShots(SHOT_COUNT, 1));
    expect(breakMs).toBeLessThan(50);
}

test("Edge or Chromium plays every shot as Node does", async ({ page }) => {
    await expectSameShots(page);
});

for (const name of ["firefox", "webkit"] as const) {
    test(`${name} plays every shot as Node does`, async ({ playwright }) => {
        const engine = playwright[name];
        test.skip(!fs.existsSync(engine.executablePath()), `Run "npx playwright install ${name}" to include it.`);
        // Without the options that the configuration has for Edge.
        const browser: Browser = await engine.launch({ channel: "", args: [] });
        try {
            await expectSameShots(await browser.newPage());
        } finally {
            await browser.close();
        }
    });
}
