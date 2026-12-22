"use strict";

const fs = require("node:fs");

const NAME = "ServiceWorkerPlugin";

/** Writes `sw.js` with this build's id and the name of every game file, so all of them play offline. */
class ServiceWorkerPlugin {
    constructor(sourcePath) {
        this.sourcePath = sourcePath;
        this.buildId = String(Date.now());
    }

    apply(compiler) {
        const { Compilation, sources } = compiler.webpack;
        compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
            compilation.fileDependencies.add(this.sourcePath);
            // File names are final only after webpack has hashed the finished files.
            const stage = Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_HASH + 1;
            compilation.hooks.processAssets.tap({ name: NAME, stage }, () => {
                const gameFiles = [...compilation.chunks]
                    .flatMap((chunk) => [...chunk.files])
                    .filter((file) => /^game-.+\.js$/.test(file))
                    .sort();
                compilation.emitAsset("sw.js", new sources.RawSource(this.render(gameFiles)));
            });
        });
    }

    render(gameFiles) {
        const values = {
            __BUILD_ID__: this.buildId,
            "/* __GAME_FILES__ */": gameFiles.map((file) => `${JSON.stringify(`./${file}`)},`).join("\n    "),
        };
        return Object.entries(values).reduce(
            (text, [marker, value]) => {
                if (!text.includes(marker)) {
                    throw new Error(`${this.sourcePath} no longer holds ${marker}.`);
                }
                return text.replaceAll(marker, value);
            },
            fs.readFileSync(this.sourcePath, "utf8"),
        );
    }
}

module.exports = ServiceWorkerPlugin;
