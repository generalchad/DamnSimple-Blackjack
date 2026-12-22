const path = require("path");
const webpack = require("webpack");
const CopyPlugin = require("copy-webpack-plugin");
const HtmlWebpackPlugin = require("html-webpack-plugin");

const ServiceWorkerPlugin = require("./scripts/service-worker-plugin");

module.exports = {
    entry: "./src/index.ts",
    output: {
        filename: "bundle.js",
        chunkFilename: "[name].[contenthash].js",
        path: path.resolve(__dirname, "dist"),
        publicPath: "",
        clean: true,
    },
    resolve: {
        extensions: [".ts", ".js"],
    },
    module: {
        rules: [
            {
                test: /\.ts$/,
                use: "ts-loader",
                exclude: /node_modules/,
            },
            {
                // Babylon fetches its shaders when first needed. Keep them in the bundle, which works offline.
                test: /[\\/]@babylonjs[\\/]core[\\/]/,
                parser: { dynamicImportMode: "eager" },
            },
            {
                test: /\.(png|jpg|gif|env|glb|stl)$/,
                use: [
                    {
                        loader: "file-loader",
                        options: {
                            name: "[name].[ext]",
                            outputPath: "assets/",
                        },
                    },
                ],
            },
        ],
    },
    plugins: [
        new webpack.DefinePlugin({
            "process.env.DSB_MULTIPLAYER_URL": JSON.stringify(process.env.DSB_MULTIPLAYER_URL ?? ""),
        }),
        new HtmlWebpackPlugin({
            template: "./src/index.html",
        }),
        new CopyPlugin({
            patterns: [
                { from: "./src/assets", to: "assets" },
                { from: "../LICENSE", to: "LICENSE.txt", toType: "file" },
                { from: "../THIRD_PARTY_NOTICES.md", to: "THIRD_PARTY_NOTICES.txt", toType: "file" },
                { from: "./src/manifest.webmanifest", to: "manifest.webmanifest" },
            ],
        }),
        new ServiceWorkerPlugin(path.resolve(__dirname, "src/sw.js")),
    ],
};
