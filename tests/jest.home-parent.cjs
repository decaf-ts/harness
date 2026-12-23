// One folder for the harness homes of a run: the setup makes it, the teardown removes it.
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

module.exports = async () => {
  process.env.HARNESS_JEST_HOMES = mkdtempSync(join(tmpdir(), "harness-jest-home-"));
};
module.exports.teardown = async () => {
  rmSync(process.env.HARNESS_JEST_HOMES, { recursive: true, force: true });
};
