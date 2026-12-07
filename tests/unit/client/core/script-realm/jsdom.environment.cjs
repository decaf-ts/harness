const path = require("node:path");

// The jsdom test environment lives in the sibling for-angular install (the
// harness devDependencies do not pin `jest-environment-jsdom`). Resolve it
// normally when available, then from the sibling workspace layout so the
// standard `npm run test:unit` command works without extra NODE_PATH setup.
const candidates = [
  "jest-environment-jsdom",
  path.resolve(
    __dirname,
    "../../../../../../for-angular/node_modules/jest-environment-jsdom",
  ),
  path.resolve(process.cwd(), "node_modules/jest-environment-jsdom"),
];

let Environment;
let lastError;
for (const candidate of candidates) {
  try {
    Environment = require(candidate);
    break;
  } catch (error) {
    lastError = error;
  }
}

if (!Environment) {
  throw new Error(
    `jest-environment-jsdom could not be resolved: ${lastError?.message ?? "unknown error"}`,
  );
}

module.exports = Environment;
