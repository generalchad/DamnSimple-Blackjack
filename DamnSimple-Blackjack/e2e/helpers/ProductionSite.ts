import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { Server, createServer } from "node:http";
import { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

const CLIENT_ROOT = resolve(__dirname, "..", "..");
const LOOPBACK = "127.0.0.1";
const CONTENT_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".webmanifest": "application/manifest+json",
};

export function makeScratchFolder(): string {
    return mkdtempSync(join(tmpdir(), "dsb-site-"));
}

export function removeScratchFolder(folder: string): void {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

export function buildProduction(folder: string): void {
    const webpack = join(CLIENT_ROOT, "node_modules", "webpack", "bin", "webpack.js");
    execFileSync(process.execPath, [webpack, "--config", "webpack.prod.js", "--output-path", folder], {
        cwd: CLIENT_ROOT,
        env: { ...process.env, DSB_MULTIPLAYER_URL: "" },
        stdio: "pipe",
    });
}

/** Serves a production build on a loopback port, standing in for the site players visit. */
export class ProductionSite {
    private server: Server | null = null;
    private port = 0;
    private readonly requests: string[] = [];
    /** How many more requests for the Blackjack file fail, as they would on a poor connection. */
    public blackjackFailures = 0;

    constructor(private folder: string) {}

    public get url(): string {
        return `http://${LOOPBACK}:${this.port}/`;
    }

    /** The current version's file for Blackjack, whose name changes with its content. */
    public get blackjackFile(): string {
        const file = readdirSync(this.folder).find((name) => name.startsWith("game-blackjack."));
        if (file === undefined) {
            throw new Error("The build has no Blackjack file.");
        }
        return file;
    }

    /**
     * Swaps in a copy whose Blackjack file has a new name, as an update does. The old file is gone at once.
     * @param updated An unused folder for the copy.
     */
    public publishUpdate(updated: string): void {
        cpSync(this.folder, updated, { recursive: true });
        const [oldHash, newHash] = [this.blackjackFile.split(".")[1], "0123456789abcdef0123"];
        renameSync(join(updated, this.blackjackFile), join(updated, this.blackjackFile.replace(oldHash, newHash)));
        for (const name of ["bundle.js", "sw.js"]) {
            const text = readFileSync(join(updated, name), "utf8");
            if (!text.includes(oldHash)) {
                throw new Error(`${name} does not name the Blackjack file.`);
            }
            const renamed = text.split(oldHash).join(newHash);
            writeFileSync(join(updated, name), renamed.replace(/ds-blackjack-\d+/, "ds-blackjack-updated"));
        }
        this.folder = updated;
    }

    public requestsFor(file: string): number {
        return this.requests.filter((name) => name === file).length;
    }

    public async start(): Promise<void> {
        const server = createServer((request, response) => {
            const name = new URL(request.url ?? "/", this.url).pathname.slice(1) || "index.html";
            this.requests.push(name);
            const refused = name.startsWith("game-blackjack.") && this.blackjackFailures-- > 0;
            const path = join(this.folder, name);
            if (refused || !existsSync(path)) {
                response.writeHead(404).end();
                return;
            }
            const type = CONTENT_TYPES[extname(name)] ?? "application/octet-stream";
            response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" }).end(readFileSync(path));
        });
        await new Promise<void>((listening) => server.listen(this.port, LOOPBACK, listening));
        this.port = (server.address() as AddressInfo).port;
        this.server = server;
    }

    public async stop(): Promise<void> {
        const server = this.server;
        this.server = null;
        if (server !== null) {
            server.closeAllConnections();
            await new Promise((closed) => server.close(closed));
        }
    }
}
