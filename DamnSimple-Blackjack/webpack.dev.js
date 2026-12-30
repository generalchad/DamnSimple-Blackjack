const path = require("path");
const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");
const { BUILD_ID_ADDRESS, createBuildIdHandler } = require("./scripts/build-id-server.js");
const { createMapFileHandler, MAP_FILE_ADDRESS } = require("./scripts/map-file-server.js");
const { checkMapText } = require("./scripts/read-map.js");

// Tests edit a copy of the casino.
const mapFile = process.env.DSB_CASINO_MAP_FILE || path.join(__dirname, "src/casino/floor/casino-map.json");

module.exports = merge(common, {
    mode: "development",
    devtool: "eval-source-map",
    devServer: {
        static: {
            directory: path.join(__dirname, "dist"),
        },
        compress: true,
        port: 5555,
        hot: true,
        // The default hot reload socket would consume /ws before the proxy sees it.
        webSocketServer: { type: "ws", options: { path: "/webpack-hmr" } },
        setupMiddlewares: (middlewares, { compiler }) => [
            { name: "build-id", path: BUILD_ID_ADDRESS, middleware: createBuildIdHandler(compiler) },
            { name: "casino-map", path: MAP_FILE_ADDRESS, middleware: createMapFileHandler(mapFile, checkMapText) },
            ...middlewares,
        ],
        proxy: [
            {
                context: ["/api", "/ws"],
                target: "http://127.0.0.1:3001",
                ws: true,
            },
        ],
    },
});
