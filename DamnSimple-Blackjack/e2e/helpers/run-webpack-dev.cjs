"use strict";
// Starts the webpack dev server for the E2E stack: the game on one loopback port, with /api and
// /ws proxied to the service on another. Mirrors Terminal B of docs/LOCAL-MULTIPLAYER-TESTING.md.

const path = require("path");

process.env.NODE_ENV = "development";
const clientPort = Number(process.env.DSB_E2E_CLIENT_PORT);
const serverPort = Number(process.env.DSB_E2E_SERVER_PORT);
if (!Number.isInteger(clientPort) || !Number.isInteger(serverPort)) {
    console.error("DSB_E2E_CLIENT_PORT and DSB_E2E_SERVER_PORT are required.");
    process.exit(1);
}

const root = path.resolve(__dirname, "..", "..");
const webpack = require(path.join(root, "node_modules", "webpack"));
const DevServer = require(path.join(root, "node_modules", "webpack-dev-server"));
const { devServer, ...config } = require(path.join(root, "webpack.dev.js"));

const proxy = devServer.proxy.map((entry) => ({ ...entry, target: `http://127.0.0.1:${serverPort}` }));
const options = { ...devServer, proxy, host: "127.0.0.1", port: clientPort, open: false, static: false };
const compiler = webpack(config);
const server = new DevServer(options, compiler);

let announced = false;
compiler.hooks.done.tap("dsb-e2e-ready", (stats) => {
    if (stats.hasErrors()) {
        console.error(stats.toString({ all: false, errors: true }));
        return;
    }
    if (!announced) {
        announced = true;
        console.log("DSB_WEBPACK_READY");
    }
});

const stop = () => {
    server.stop().finally(() => process.exit(0));
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

server.start().catch((error) => {
    console.error(error);
    process.exit(1);
});
