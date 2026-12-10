// `jest-environment-jsdom` is a declared devDependency of the harness, so the
// standalone CI checkout resolves it from the local `node_modules` without any
// sibling-workspace fallback.
let Environment;
let lastError;
try {
  Environment = require("jest-environment-jsdom");
} catch (error) {
  lastError = error;
}

if (!Environment) {
  throw new Error(
    `jest-environment-jsdom could not be resolved; add it to devDependencies: ${lastError?.message ?? "unknown error"}`,
  );
}

module.exports = Environment;
