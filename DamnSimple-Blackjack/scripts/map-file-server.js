"use strict";

const { createHash, randomUUID } = require("node:crypto");
const { promises: fs } = require("node:fs");

const MAP_FILE_ADDRESS = "/editor/map";
/** Many times the size of the casino, and little enough to hold in memory. */
const MOST_BYTES = 1_000_000;

function isThisComputer(address) {
    return /^(::ffff:)?127\.|^::1$/.test(address ?? "");
}

/** A page elsewhere can point a name of its own at this computer, but not make the browser say `localhost`. */
function isLocalHost(host) {
    return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");
}

function tagOf(text) {
    return createHash("sha256").update(text).digest("hex");
}

async function readBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MOST_BYTES) {
            return null;
        }
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
}

/** Writes beside the file and then swaps the two, so that a crash cannot leave half a map. */
async function replaceFile(file, text) {
    const fresh = `${file}.${randomUUID()}.tmp`;
    try {
        await fs.writeFile(fresh, text, "utf8");
        await fs.rename(fresh, file);
    } catch (error) {
        await fs.rm(fresh, { force: true });
        throw error;
    }
}

/**
 * Lets the map editor read and replace the casino's map through the dev server. It touches that one file
 * only, and answers only a page that this server gave to a browser on this computer.
 *
 * GET answers with the text and its tag. PUT takes a new text and, in `If-Match`, the tag of the file it is
 * meant to replace. If the file has changed since, it answers 412 with the file as it is now.
 *
 * @param {string} file The map file.
 * @param {(text: string) => void} check Throws an error that says what is wrong if a text is not a map.
 */
function createMapFileHandler(file, check) {
    let lastSave = Promise.resolve();

    const answer = (response, status, body) => {
        response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        response.end(JSON.stringify(body));
    };
    const readFile = async () => {
        const text = await fs.readFile(file, "utf8");
        return { text, tag: tagOf(text) };
    };

    const save = async (request, response) => {
        const { origin, host, "content-type": type, "if-match": expected } = request.headers;
        if (origin !== `http://${host}` || type !== "application/json") {
            return answer(response, 403, { error: "Only the map editor can save a map." });
        }
        const text = await readBody(request);
        if (text === null) {
            return answer(response, 413, { error: "The map is too large." });
        }
        try {
            check(text);
        } catch (error) {
            return answer(response, 422, { error: error.message });
        }
        const current = await readFile();
        if (current.tag !== expected) {
            return answer(response, 412, current);
        }
        await replaceFile(file, text);
        return answer(response, 200, { tag: tagOf(text) });
    };

    return async (request, response) => {
        try {
            if (!isThisComputer(request.socket.remoteAddress) || !isLocalHost(request.headers.host)) {
                answer(response, 403, { error: "The map editor only works on the computer that runs the game." });
            } else if (request.method === "GET") {
                answer(response, 200, await readFile());
            } else if (request.method === "PUT") {
                // One at a time, so that two windows cannot both find the file unchanged.
                const turn = lastSave.then(() => save(request, response));
                lastSave = turn.catch(() => undefined);
                await turn;
            } else {
                answer(response, 405, { error: "Use GET or PUT." });
            }
        } catch (error) {
            answer(response, 500, { error: `The map file could not be used: ${error.message}` });
        }
    };
}

module.exports = { createMapFileHandler, MAP_FILE_ADDRESS };
