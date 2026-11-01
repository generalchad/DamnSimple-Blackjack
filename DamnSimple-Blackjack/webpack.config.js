module.exports = (env, argv) => {
    if (argv && argv.mode === "production") {
        return require("./webpack.prod.js");
    }
    return require("./webpack.dev.js");
};
