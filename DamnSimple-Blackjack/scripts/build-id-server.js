/** Where a development page asks for the newest build. */
const BUILD_ID_ADDRESS = "/build-id";

/** Answers with the id of the newest build, or with nothing while there is none. The page knows its own id. */
function createBuildIdHandler(compiler) {
    let newest = "";
    compiler.hooks.done.tap("build-id", ({ hash }) => {
        newest = hash;
    });
    return (_request, response) => {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Content-Type", "text/plain");
        response.end(newest);
    };
}

module.exports = { BUILD_ID_ADDRESS, createBuildIdHandler };
