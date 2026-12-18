const path = require("path");
const common = require("./webpack.common.js");

let mergeConfig = (base, override) => Object.assign({}, base, override);
try {
    const { merge } = require("webpack-merge");
    if (typeof merge === "function") {
        mergeConfig = merge;
    }
} catch {
    // Fall back to Object.assign when webpack-merge is not installed.
}

module.exports = mergeConfig(common, {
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
        proxy: [
            {
                context: ["/api", "/ws"],
                target: "http://127.0.0.1:3001",
                ws: true,
            },
        ],
    },
});
