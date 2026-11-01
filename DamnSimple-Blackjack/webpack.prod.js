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
    mode: "production",
    devtool: false,
    performance: {
        hints: false,
    },
});
