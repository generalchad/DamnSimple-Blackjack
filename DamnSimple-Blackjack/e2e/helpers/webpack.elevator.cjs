const production = require("../../webpack.prod.js");

// Only this build opens the unfinished floors and exposes the engine to the browser test.
module.exports = { ...production, entry: ["./e2e/helpers/elevatorFixture.js", production.entry] };
