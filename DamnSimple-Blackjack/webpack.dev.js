const path = require("path");
const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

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
        proxy: [
            {
                context: ["/api", "/ws"],
                target: "http://127.0.0.1:3001",
                ws: true,
            },
        ],
    },
});
