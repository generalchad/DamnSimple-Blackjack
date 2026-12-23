import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, Server } from "node:http";
import { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCasinoMap } from "../../floor/CasinoMap";
import shapes from "../../floor/__tests__/fixtures/map-shapes.json";
import { moveStation } from "../MapEdits";
import { writeCasinoMap } from "../MapWriter";

type Handler = Parameters<typeof createServer>[1];
// eslint-disable-next-line @typescript-eslint/no-require-imports -- The dev server is plain JavaScript.
const { createMapFileHandler } = require("../../../../scripts/map-file-server") as {
    createMapFileHandler(file: string, check: (text: string) => void): Handler;
};

const MAP = readCasinoMap(shapes);
const TEXT = writeCasinoMap(MAP);
const CHANGED = writeCasinoMap(moveStation(MAP, "blackjack-1", { x: 1, z: 1 }));

let folder: string;
let file: string;
let server: Server;
let host: string;

beforeEach(async () => {
    folder = mkdtempSync(join(tmpdir(), "dsb-map-"));
    file = join(folder, "map.json");
    writeFileSync(file, TEXT);
    server = createServer(createMapFileHandler(file, (text) => readCasinoMap(JSON.parse(text))));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
    await new Promise((done) => server.close(done));
    rmSync(folder, { recursive: true });
});

/** Sends exactly these headers, which a browser's `fetch` would not let a page do. */
function send(method: string, headers: Record<string, string> = {}, body = "") {
    return new Promise<{ status: number; answer: { text?: string; tag?: string; error?: string } }>((done, fail) => {
        const sent = request(`http://${host}/`, { method, headers, agent: false }, (response) => {
            let text = "";
            response.on("data", (chunk) => (text += chunk));
            response.on("end", () => done({ status: response.statusCode ?? 0, answer: JSON.parse(text) }));
        });
        sent.on("error", fail);
        sent.end(body);
    });
}

async function save(text: string, changes: Record<string, string> = {}) {
    const { answer } = await send("GET");
    const headers = { Origin: `http://${host}`, "Content-Type": "application/json", "If-Match": answer.tag! };
    return send("PUT", { ...headers, ...changes }, text);
}

const saved = () => readFileSync(file, "utf8");

describe("the map file behind the dev server", () => {
    it("gives the file, and replaces it", async () => {
        expect((await send("GET")).answer.text).toBe(TEXT);
        const { status, answer } = await save(CHANGED);
        expect(status).toBe(200);
        expect(saved()).toBe(CHANGED);
        expect((await send("GET")).answer.tag).toBe(answer.tag);
        expect(readdirSync(folder)).toEqual(["map.json"]);
    });

    it("does not replace a file that changed since it was opened, and gives the new one", async () => {
        const { status, answer } = await save(CHANGED, { "If-Match": "an older tag" });
        expect([status, answer.text]).toEqual([412, TEXT]);
        expect(saved()).toBe(TEXT);
    });

    it("lets only one of two saves at once replace the same file", async () => {
        const results = await Promise.all([save(CHANGED), save(CHANGED.replace('"x": 1,', '"x": 2,'))]);
        expect(results.map(({ status }) => status).sort()).toEqual([200, 412]);
    });

    it.each([
        ["a page from elsewhere", { Origin: "https://example.com" }, 403],
        ["another server on this computer", { Origin: "http://localhost:1" }, 403],
        ["a page that hides where it is from", { Origin: "null" }, 403],
        ["a plain form", { "Content-Type": "text/plain" }, 403],
        ["a name that points at this computer", { Host: "casino.example:80", Origin: "http://casino.example:80" }, 403],
    ])("refuses a save from %s", async (_who, headers, expected) => {
        expect((await save(CHANGED, headers)).status).toBe(expected);
        expect(saved()).toBe(TEXT);
    });

    it("does not show the file to a name that only points at this computer", async () => {
        expect((await send("GET", { Host: "localhost.example" })).status).toBe(403);
    });

    it.each([
        ["something that is not JSON", "{", 422],
        ["a map the game cannot read", TEXT.replace('"width": 2.4', '"width": -1'), 422],
        ["far too much", " ".repeat(1_000_001), 413],
    ])("refuses %s", async (_what, text, expected) => {
        const { status, answer } = await save(text);
        expect(status).toBe(expected);
        expect(answer.error).toBeTruthy();
        expect(saved()).toBe(TEXT);
    });

    it("does nothing but read and replace", async () => {
        expect((await send("DELETE")).status).toBe(405);
        expect(saved()).toBe(TEXT);
    });

    it("says so when the file is gone", async () => {
        rmSync(file);
        expect((await send("GET")).status).toBe(500);
    });
});
