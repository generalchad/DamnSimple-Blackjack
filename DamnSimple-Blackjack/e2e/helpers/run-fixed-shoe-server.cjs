"use strict";
// Starts the compiled multiplayer service with a scripted shoe and, if asked, a longer turn. This is a test
// launcher only: production code has no way to choose the cards. Card codes follow server/src/__tests__/e2eHelpers.ts.

const path = require("path");

const outDir = process.env.DSB_E2E_SERVER_OUT_DIR;
if (!outDir) {
    console.error("DSB_E2E_SERVER_OUT_DIR is required.");
    process.exit(1);
}
const codes = (process.env.DSB_E2E_SHOE_CARDS || "").split(",").filter((code) => code.length > 0);

const turnTimeoutMs = Number(process.env.DSB_E2E_TURN_TIMEOUT_MS) || undefined;

const { loadConfig } = require(path.join(outDir, "server", "src", "config.js"));
const { startMultiplayerServer } = require(path.join(outDir, "server", "src", "index.js"));
const { RedactedLogger } = require(path.join(outDir, "server", "src", "RedactedLogger.js"));
const { ServerShoe } = require(path.join(outDir, "DamnSimple-Blackjack", "src", "multiplayer", "ServerShoe.js"));
const { Suit } = require(path.join(outDir, "DamnSimple-Blackjack", "src", "game", "Card.js"));

const SUITS = { h: Suit.Hearts, d: Suit.Diamonds, c: Suit.Clubs, s: Suit.Spades };
const FILLER_CARDS = 120;

function parseCard(code) {
    const suit = SUITS[code.slice(-1)];
    if (suit === undefined) {
        throw new Error(`Unknown card suit in "${code}".`);
    }
    return { suit, rank: code.slice(0, -1) };
}

function createShoe() {
    const filler = Array.from({ length: FILLER_CARDS }, () => parseCard("2c"));
    return ServerShoe.fromFixedDraws([...codes.map(parseCard), ...filler]);
}

async function main() {
    const config = loadConfig();
    const logger = new RedactedLogger(config.logLevel);
    const tableTiming = turnTimeoutMs && { turnTimeoutMs };
    const server = await startMultiplayerServer({ config, logger, createShoe, tableTiming });
    console.log(`DSB_SERVER_READY ${server.port}`);
    const stop = () => {
        server.shutdown().finally(() => process.exit(0));
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
