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
    },
});
