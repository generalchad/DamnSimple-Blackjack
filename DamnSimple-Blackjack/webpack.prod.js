const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

module.exports = merge(common, {
    mode: "production",
    devtool: false,
    optimization: {
        splitChunks: {
            // The parts of Babylon that only the games use, kept once however many games share them.
            cacheGroups: { defaultVendors: { name: "game-engine", test: /[\\/]node_modules[\\/]/ } },
        },
    },
    performance: {
        hints: false,
    },
});
