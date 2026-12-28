const { merge } = require("webpack-merge");
const common = require("./webpack.common.js");

module.exports = merge(common, {
    mode: "production",
    devtool: false,
    optimization: {
        splitChunks: {
            cacheGroups: {
                // The parts of Babylon that only the games use, kept once however many games share them. Their priority
                // keeps them out of our own file below, which changes far more often.
                defaultVendors: { name: "game-engine", test: /[\\/]node_modules[\\/]/, priority: 1 },
                // Our own code that two games or more use, such as cards and chips.
                default: { name: "game-shared", minChunks: 2 },
            },
        },
    },
    performance: {
        hints: false,
    },
});
